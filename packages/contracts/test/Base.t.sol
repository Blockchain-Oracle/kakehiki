// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {HouseVault} from "../src/HouseVault.sol";
import {PriceGate} from "../src/PriceGate.sol";
import {RoundBook} from "../src/RoundBook.sol";
import {IChainlinkFeed} from "../src/interfaces/IChainlinkFeed.sol";
import {
    DoraCommittee,
    DoraCommitteeData,
    DoraFeed,
    DoraProof,
    ISupraOraclePullV2
} from "../src/interfaces/ISupraOraclePullV2.sol";
import {MockChainlink} from "./mocks/MockChainlink.sol";
import {MockHts} from "./mocks/MockHts.sol";
import {MockSupra} from "./mocks/MockSupra.sol";
import {MockUsdc} from "./mocks/MockUsdc.sol";

/// @dev Deploys the four contracts the way the deploy script will, on mocks of Supra, Chainlink, Circle USDC and
/// the HTS system contract, with the S01 caps on a $50 vault. Time starts 100 s before T, a boundary that is a
/// five-minute, fifteen-minute and hour mark at once.
abstract contract KakehikiTest is Test {
    uint256 internal constant WAD = 1e18;
    uint256 internal constant T = 1_800_000_000;
    uint256 internal constant SEED = 50e6;
    uint64 internal constant COMMITTEE = 1;

    uint8 internal constant BTC = 0;
    uint8 internal constant ETH = 1;
    uint8 internal constant HBAR = 2;
    uint32 internal constant PAIR_BTC = 18;
    uint32 internal constant PAIR_ETH = 19;
    uint32 internal constant PAIR_HBAR = 432;

    /// @dev Supra's own decimals: BTC and ETH 8, HBAR 18 (spike.md #1).
    uint256 internal constant P_BTC = 5_138_576_000_000; // $51,385.76
    uint256 internal constant P_ETH = 170_000_000_000; // $1,700.00
    uint256 internal constant P_HBAR = 46_600_000_000_000_000; // $0.0466

    /// @dev Caps from NAV, in base units on a $50 vault: $1 per trade, $2 per position and per side, $5 open risk.
    uint256 internal constant PER_TRADE = 1e6;
    uint256 internal constant PER_POSITION = 2e6;
    uint256 internal constant PER_SIDE = 2e6;
    uint256 internal constant OPEN_RISK_CAP = 5e6;
    uint256 internal constant MIN_STAKE = 300_000;
    uint16 internal constant FEE_BPS = 1_000;
    uint64 internal constant FEE_CAP = 200_000;

    MockUsdc internal usdc;
    MockSupra internal supra;
    MockChainlink internal clBtc;
    MockChainlink internal clEth;
    MockChainlink internal clHbar;
    PriceGate internal gate;
    HouseVault internal vault;
    AgentPolicy internal policy;
    RoundBook internal book;

    address internal owner = makeAddr("owner");
    address internal house = makeAddr("house");
    address internal guardian = makeAddr("guardian");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal agent = makeAddr("agent");

    function setUp() public virtual {
        vm.warp(T - 100);
        // The vault associates itself with USDC through 0x167 in its constructor.
        vm.etch(address(0x167), address(new MockHts()).code);
        usdc = new MockUsdc();
        supra = new MockSupra(COMMITTEE);
        clBtc = new MockChainlink(8);
        clEth = new MockChainlink(8);
        clHbar = new MockChainlink(8);
        _setChainlink(vm.getBlockTimestamp());

        uint32[] memory pairs = new uint32[](3);
        (pairs[0], pairs[1], pairs[2]) = (PAIR_BTC, PAIR_ETH, PAIR_HBAR);
        IChainlinkFeed[] memory feeds = new IChainlinkFeed[](3);
        (feeds[0], feeds[1], feeds[2]) = (clBtc, clEth, clHbar);
        gate = new PriceGate(ISupraOraclePullV2(address(supra)), pairs, feeds);

        vault = new HouseVault(address(usdc), owner, _caps());
        policy = new AgentPolicy(owner);
        book = new RoundBook(
            vault,
            gate,
            policy,
            owner,
            [PAIR_BTC, PAIR_ETH, PAIR_HBAR],
            [uint16(5_000), uint16(6_000), uint16(7_000)],
            [uint128(0.00125e18), uint128(0.00125e18), uint128(0.000005e18)]
        );

        vm.startPrank(owner);
        vault.setBook(address(book));
        policy.setBook(address(book));
        vault.setRoles(guardian, house);
        book.setHouse(house);
        usdc.mint(owner, SEED);
        usdc.approve(address(vault), type(uint256).max);
        vault.deposit(SEED);
        vm.stopPrank();

        address[3] memory traders = [alice, bob, carol];
        for (uint256 i; i < traders.length; ++i) {
            usdc.mint(traders[i], 100e6);
            vm.prank(traders[i]);
            usdc.approve(address(vault), type(uint256).max);
        }
    }

    // ───────────────────────────── setup pieces ─────────────────────────────

    function _caps() internal pure returns (HouseVault.Caps memory) {
        return HouseVault.Caps({
            perTradeBps: 200,
            perPositionBps: 400,
            perSideBps: 400,
            openRiskBps: 1_000,
            minStake: uint64(MIN_STAKE),
            feeBps: FEE_BPS,
            feePerRoundCap: FEE_CAP
        });
    }

    /// @dev Chainlink at the base prices (8 decimals), answered at `updatedAt`.
    function _setChainlink(uint256 updatedAt) internal {
        clBtc.set(int256(P_BTC), updatedAt);
        clEth.set(int256(P_ETH), updatedAt);
        clHbar.set(int256(P_HBAR / 1e10), updatedAt);
    }

    // ───────────────────────────── proofs ─────────────────────────────

    function _pair(uint8 asset) internal pure returns (uint32) {
        return asset == BTC ? PAIR_BTC : asset == ETH ? PAIR_ETH : PAIR_HBAR;
    }

    function _base(uint8 asset) internal pure returns (uint256) {
        return asset == BTC ? P_BTC : asset == ETH ? P_ETH : P_HBAR;
    }

    function _decimals(uint32 pair) internal pure returns (uint16) {
        return pair == PAIR_HBAR ? 18 : 8;
    }

    function _feed(uint32 pair, uint256 price, uint256 ms) internal pure returns (DoraFeed memory) {
        return DoraFeed(pair, uint128(price), uint64(ms), _decimals(pair), 1);
    }

    function _proofFrom(uint64 committeeId, DoraFeed[] memory feeds) internal pure returns (bytes memory) {
        DoraProof memory proof;
        proof.committees = new DoraCommittee[](1);
        proof.committees[0] = DoraCommittee(
            committeeId,
            keccak256(abi.encode(feeds)),
            [uint256(1), uint256(2)],
            DoraCommitteeData(feeds, new bytes32[](0), new bool[](0))
        );
        return abi.encode(proof);
    }

    function _proof(DoraFeed[] memory feeds) internal pure returns (bytes memory) {
        return _proofFrom(COMMITTEE, feeds);
    }

    function _proof(DoraFeed memory feed) internal pure returns (bytes memory) {
        DoraFeed[] memory feeds = new DoraFeed[](1);
        feeds[0] = feed;
        return _proof(feeds);
    }

    function _proof(DoraFeed memory a, DoraFeed memory b) internal pure returns (bytes memory) {
        DoraFeed[] memory feeds = new DoraFeed[](2);
        (feeds[0], feeds[1]) = (a, b);
        return _proof(feeds);
    }

    // ───────────────────────────── the keeper's moves ─────────────────────────────

    /// @dev Records `price` for `asset` at `boundary`, observed 0.5 s after it, from the current time.
    function _record(uint8 asset, uint256 boundary, uint256 price) internal {
        gate.recordPrice(boundary, _proof(_feed(_pair(asset), price, boundary * 1000 + 500)));
    }

    /// @dev Moves to 1 s after `boundary`, records every asset's base price, and waits until the prices are final.
    function _recordAllFinal(uint256 boundary) internal {
        vm.warp(boundary + 1);
        DoraFeed[] memory feeds = new DoraFeed[](3);
        for (uint8 a; a < 3; ++a) {
            feeds[a] = _feed(_pair(a), _base(a), boundary * 1000 + 500);
        }
        gate.recordPrice(boundary, _proof(feeds));
        vm.warp(boundary + 31);
    }

    /// @dev The live lane of every series starting at `startTs` is open once this returns.
    function _openLive(uint256 startTs) internal {
        _recordAllFinal(startTs);
    }

    // ───────────────────────────── traders ─────────────────────────────

    function _nextStart(uint256 cadence) internal view returns (uint256) {
        return (vm.getBlockTimestamp() / cadence + 1) * cadence;
    }

    function _enter(address who, uint8 asset, uint256 cadence, bool up, uint256 stake) internal returns (uint64) {
        uint256 startTs = _nextStart(cadence);
        vm.prank(who);
        return book.enter(asset, cadence, startTs, up, stake, 0);
    }

    function _request(address who, uint8 asset, uint256 cadence, uint256 startTs, bool up, uint256 stake, uint256 maxP)
        internal
        returns (uint64)
    {
        vm.prank(who);
        return book.requestEnter(asset, cadence, startTs, up, stake, maxP);
    }

    /// @dev Fills request `id` with `asset` at `price`, observed 1.2 s after the request's second.
    function _fill(uint64 id, uint8 asset, uint256 price) internal {
        RoundBook.EntryRequest memory q = book.requests(id);
        book.fill(id, _proof(_feed(_pair(asset), price, (uint256(q.createdAt) + 1) * 1000 + 200)));
    }

    function _roundIdx(uint8 asset, uint256 cadence, uint256 startTs) internal view returns (uint32) {
        return book.roundIndex(book.roundId(asset, cadence, startTs));
    }

    // ───────────────────────────── checks ─────────────────────────────

    /// @dev The vault's invariant and its cash bookkeeping against the token's own balance.
    function _assertSolvent() internal view {
        assertGe(vault.cash(), vault.reserved() + vault.owed() + vault.escrowed(), "cash covers what is locked");
        assertEq(usdc.balanceOf(address(vault)), vault.cash(), "cash matches the token balance");
    }
}
