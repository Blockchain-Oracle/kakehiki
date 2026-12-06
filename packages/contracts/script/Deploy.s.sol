// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {HouseVault} from "../src/HouseVault.sol";
import {PriceGate} from "../src/PriceGate.sol";
import {RoundBook} from "../src/RoundBook.sol";
import {IChainlinkFeed} from "../src/interfaces/IChainlinkFeed.sol";
import {ISupraOraclePullV2} from "../src/interfaces/ISupraOraclePullV2.sol";
import {LivePricing} from "../src/libraries/LivePricing.sol";

/// @notice Deploys the market (D33–D45): PriceGate, HouseVault, AgentPolicy and RoundBook, with LivePricing linked by
/// CREATE2 (the same address on both networks), then wires them. Every input comes from config/market.json, which
/// packages/core writes, except σ, which is measured just before a deploy, and the roles.
///
/// Everything in `run()` executes locally before Forge sends a transaction, so the size and wiring checks at the end
/// refuse a bad deploy before it costs anything. Run it through `pnpm deploy:testnet`, which also checks gas against
/// the deployer's balance, confirms every receipt and the vault's USDC association, and only then writes the
/// addresses to packages/core. On Hedera it needs `--skip-simulation`: the relay serves 0x167 as `0xfe`, so Forge's
/// own simulation burns all gas on the vault's association and the relay must estimate instead.
///
/// Environment: the network's operator key (HEDERA_TESTNET_OPERATOR_KEY or HEDERA_MAINNET_OPERATOR_KEY);
/// KAKEHIKI_SIGMA_BPS, three values in asset order (BTC, ETH, HBAR); optional KAKEHIKI_GUARDIAN (default: the owner)
/// and KAKEHIKI_HOUSE (default: none yet; the owner prices until the House agent's account is set).
contract Deploy is Script {
    uint256 internal constant HEDERA_MAINNET = 295;
    uint256 internal constant HEDERA_TESTNET = 296;
    uint256 internal constant ASSETS = 3;
    /// EIP-170 and EIP-3860 limits, which Hedera enforces too.
    uint256 internal constant MAX_RUNTIME = 24_576;
    uint256 internal constant MAX_INITCODE = 49_152;

    struct Inputs {
        uint256 key;
        address owner;
        address guardian;
        address house;
        address usdc;
        address supraPull;
        IChainlinkFeed[3] chainlink;
        uint32[3] pairs;
        uint16[3] sigmaBps;
        uint128[3] halfSteps;
        HouseVault.Caps caps;
    }

    function run() external returns (PriceGate gate, HouseVault vault, AgentPolicy policy, RoundBook book) {
        Inputs memory i = inputs();

        uint32[] memory pairs = new uint32[](ASSETS);
        IChainlinkFeed[] memory feeds = new IChainlinkFeed[](ASSETS);
        for (uint256 a; a < ASSETS; ++a) {
            (pairs[a], feeds[a]) = (i.pairs[a], i.chainlink[a]);
        }

        vm.startBroadcast(i.key);
        gate = new PriceGate(ISupraOraclePullV2(i.supraPull), pairs, feeds);
        vault = new HouseVault(i.usdc, i.owner, i.caps);
        policy = new AgentPolicy(i.owner);
        book = new RoundBook(vault, gate, policy, i.owner, i.pairs, i.sigmaBps, i.halfSteps);
        vault.setBook(address(book));
        policy.setBook(address(book));
        vault.setRoles(i.guardian, i.house);
        if (i.house != address(0)) book.setHouse(i.house);
        vm.stopBroadcast();

        _checkSizes(gate, vault, policy, book);
        _checkWiring(i, gate, vault, policy, book);
        console.log("PriceGate", address(gate));
        console.log("HouseVault", address(vault));
        console.log("AgentPolicy", address(policy));
        console.log("RoundBook", address(book));
        console.log("owner", i.owner);
    }

    function inputs() internal view returns (Inputs memory i) {
        if (block.chainid != HEDERA_TESTNET && block.chainid != HEDERA_MAINNET) revert("Deploy: not a Hedera network");
        string memory json = vm.readFile(string.concat(vm.projectRoot(), "/config/market.json"));
        string memory net = string.concat(".networks.", vm.toString(block.chainid));

        i.key =
            vm.envUint(block.chainid == HEDERA_TESTNET ? "HEDERA_TESTNET_OPERATOR_KEY" : "HEDERA_MAINNET_OPERATOR_KEY");
        i.owner = vm.addr(i.key);
        i.guardian = vm.envOr("KAKEHIKI_GUARDIAN", i.owner);
        i.house = vm.envOr("KAKEHIKI_HOUSE", address(0));
        i.usdc = vm.parseJsonAddress(json, string.concat(net, ".usdc"));
        i.supraPull = vm.parseJsonAddress(json, string.concat(net, ".supraPull"));

        address[] memory chainlink = vm.parseJsonAddressArray(json, string.concat(net, ".chainlink"));
        uint256[] memory pairs = vm.parseJsonUintArray(json, ".deploy.pairs");
        uint256[] memory halfSteps = vm.parseJsonUintArray(json, ".deploy.halfSteps");
        uint256[] memory sigma = vm.envUint("KAKEHIKI_SIGMA_BPS", ",");
        require(
            chainlink.length == ASSETS && pairs.length == ASSETS && halfSteps.length == ASSETS
                && sigma.length == ASSETS,
            "Deploy: one value per asset"
        );
        for (uint256 a; a < ASSETS; ++a) {
            i.chainlink[a] = IChainlinkFeed(chainlink[a]);
            // Bounds are checked by the contracts themselves; these casts only refuse a value too large to be one.
            i.pairs[a] = _u32(pairs[a]);
            i.sigmaBps[a] = _u16(sigma[a]);
            i.halfSteps[a] = _u128(halfSteps[a]);
        }

        i.caps = HouseVault.Caps({
            perTradeBps: _u16(vm.parseJsonUint(json, ".deploy.caps.perTradeBps")),
            perPositionBps: _u16(vm.parseJsonUint(json, ".deploy.caps.perPositionBps")),
            perSideBps: _u16(vm.parseJsonUint(json, ".deploy.caps.perSideBps")),
            openRiskBps: _u16(vm.parseJsonUint(json, ".deploy.caps.openRiskBps")),
            minStake: _u64(vm.parseJsonUint(json, ".deploy.caps.minStake")),
            feeBps: _u16(vm.parseJsonUint(json, ".deploy.caps.feeBps")),
            feePerRoundCap: _u64(vm.parseJsonUint(json, ".deploy.caps.feePerRoundCap"))
        });
    }

    /// @dev Runtime and initcode within the limits, measured on the code this run really built.
    function _checkSizes(PriceGate gate, HouseVault vault, AgentPolicy policy, RoundBook book) internal view {
        _fits("PriceGate", address(gate).code.length, type(PriceGate).creationCode.length);
        _fits("HouseVault", address(vault).code.length, type(HouseVault).creationCode.length);
        _fits("AgentPolicy", address(policy).code.length, type(AgentPolicy).creationCode.length);
        _fits("RoundBook", address(book).code.length, type(RoundBook).creationCode.length);
        _fits("LivePricing", type(LivePricing).runtimeCode.length, type(LivePricing).creationCode.length);
    }

    function _fits(string memory name, uint256 runtime, uint256 initcode) internal pure {
        require(runtime > 0 && runtime <= MAX_RUNTIME, string.concat("Deploy: runtime size of ", name));
        // Constructor arguments add at most a few hundred bytes to the initcode.
        require(initcode + 1_024 <= MAX_INITCODE, string.concat("Deploy: initcode size of ", name));
    }

    /// @dev Each contract points at the others and holds what it was given.
    function _checkWiring(Inputs memory i, PriceGate gate, HouseVault vault, AgentPolicy policy, RoundBook book)
        internal
        view
    {
        require(vault.book() == address(book) && policy.book() == address(book), "Deploy: book not set");
        require(address(book.VAULT()) == address(vault) && address(book.GATE()) == address(gate), "Deploy: book wiring");
        require(address(book.POLICY()) == address(policy) && book.OWNER() == i.owner, "Deploy: book owner");
        require(vault.USDC() == i.usdc && vault.OWNER() == i.owner, "Deploy: vault");
        require(vault.guardian() == i.guardian && vault.house() == i.house && book.house() == i.house, "Deploy: roles");
        for (uint8 a; a < ASSETS; ++a) {
            require(book.pairOf(a) == i.pairs[a] && book.sigmaBps(a) == i.sigmaBps[a], "Deploy: series");
            require(address(gate.chainlink(i.pairs[a])) == address(i.chainlink[a]), "Deploy: Chainlink feed");
        }
    }

    function _u16(uint256 x) internal pure returns (uint16) {
        require(x <= type(uint16).max, "Deploy: value too large");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint16(x);
    }

    function _u32(uint256 x) internal pure returns (uint32) {
        require(x <= type(uint32).max, "Deploy: value too large");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint32(x);
    }

    function _u64(uint256 x) internal pure returns (uint64) {
        require(x <= type(uint64).max, "Deploy: value too large");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint64(x);
    }

    function _u128(uint256 x) internal pure returns (uint128) {
        require(x <= type(uint128).max, "Deploy: value too large");
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint128(x);
    }
}
