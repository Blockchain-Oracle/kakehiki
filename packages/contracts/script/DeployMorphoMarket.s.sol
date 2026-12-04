// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {Id, IMorpho, MarketParams} from "morpho-blue/interfaces/IMorpho.sol";
import {MarketParamsLib} from "morpho-blue/libraries/MarketParamsLib.sol";
import {HbarUsdOracle, IChainlinkFeed} from "../src/HbarUsdOracle.sol";

/// @notice Deploys the borrow market (PLAN §2): Morpho Blue unchanged, its AdaptiveCurveIrm, our
/// HbarUsdOracle, and one market (collateral WHBAR, loan Circle USDC, LLTV 77%). The deployer owns Morpho.
/// Contracts deployed through the EVM get unlimited automatic token associations on Hedera (HIP-904), so
/// Morpho receives USDC and WHBAR without an associate step.
/// Run from packages/contracts:
///   forge script script/DeployMorphoMarket.s.sol --rpc-url hedera_testnet --broadcast
contract DeployMorphoMarket is Script {
    using MarketParamsLib for MarketParams;

    uint256 internal constant HEDERA_MAINNET = 295;
    uint256 internal constant HEDERA_TESTNET = 296;
    uint8 internal constant WHBAR_DECIMALS = 8;
    uint8 internal constant USDC_DECIMALS = 6;
    /// Chainlink HBAR/USD heartbeat on Hedera (86,400 s, research/02 §1a) plus one hour of grace.
    uint256 internal constant ORACLE_MAX_AGE = 86_400 + 3_600;
    /// Liquidation loan-to-value of the market (PLAN §2: LLTV 77%).
    uint256 internal constant LLTV = 0.77e18;

    struct Network {
        string keyVar;
        address usdc;
        address whbar;
        address hbarUsdFeed;
    }

    /// Token ids and feeds from packages/core/src/networks.ts, as long-zero EVM addresses.
    function network() internal view returns (Network memory) {
        if (block.chainid == HEDERA_TESTNET) {
            return Network({
                keyVar: "HEDERA_TESTNET_OPERATOR_KEY",
                usdc: 0x0000000000000000000000000000000000068cDa, // 0.0.429274
                whbar: 0x0000000000000000000000000000000000003aD2, // 0.0.15058
                hbarUsdFeed: 0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a
            });
        }
        if (block.chainid == HEDERA_MAINNET) {
            return Network({
                keyVar: "HEDERA_MAINNET_OPERATOR_KEY",
                usdc: 0x000000000000000000000000000000000006f89a, // 0.0.456858
                whbar: 0x0000000000000000000000000000000000163B5a, // 0.0.1456986
                hbarUsdFeed: 0xAF685FB45C12b92b5054ccb9313e135525F9b5d5
            });
        }
        revert("DeployMorphoMarket: not a Hedera network");
    }

    function run() external returns (address morpho, address irm, HbarUsdOracle oracle, Id id) {
        Network memory net = network();
        uint256 key = vm.envUint(net.keyVar);
        address owner = vm.addr(key);

        vm.startBroadcast(key);
        morpho = vm.deployCode("Morpho.sol:Morpho", abi.encode(owner));
        irm = vm.deployCode("AdaptiveCurveIrm.sol:AdaptiveCurveIrm", abi.encode(morpho));
        oracle = new HbarUsdOracle(IChainlinkFeed(net.hbarUsdFeed), WHBAR_DECIMALS, USDC_DECIMALS, ORACLE_MAX_AGE);
        IMorpho(morpho).enableIrm(irm);
        IMorpho(morpho).enableLltv(LLTV);
        MarketParams memory params = MarketParams({
            loanToken: net.usdc, collateralToken: net.whbar, oracle: address(oracle), irm: irm, lltv: LLTV
        });
        IMorpho(morpho).createMarket(params);
        vm.stopBroadcast();

        id = params.id();
        console.log("Morpho", morpho);
        console.log("AdaptiveCurveIrm", irm);
        console.log("HbarUsdOracle", address(oracle));
        console.log("owner", owner);
        console.log("market id");
        console.logBytes32(Id.unwrap(id));
        console.log("oracle price (1e36 scale)", oracle.price());
    }
}
