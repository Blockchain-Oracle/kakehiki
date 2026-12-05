// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {PriceGate} from "../src/PriceGate.sol";
import {DoraCommittee, DoraCommitteeData, DoraFeed, DoraProof} from "../src/interfaces/ISupraOraclePullV2.sol";
import {KakehikiTest} from "./Base.t.sol";

/// @dev The canonical price rule (D36) and the adversarial proof cases in context/acceptance/S01.md.
contract PriceGateTest is KakehikiTest {
    uint256 internal constant MS = T * 1000;

    function setUp() public override {
        super.setUp();
        vm.warp(T + 1);
    }

    function _btcAt(uint256 ms) internal pure returns (bytes memory) {
        return _proof(_feed(PAIR_BTC, P_BTC, ms));
    }

    function _stored(uint32 pair, uint256 boundary) internal view returns (uint256 price, uint256 ms, bool fin) {
        bool recorded;
        (price,, ms, recorded, fin) = gate.priceAt(pair, boundary);
        assertTrue(recorded, "recorded");
    }

    // ───────────────────────────── the window ─────────────────────────────

    function test_keepsTheEarliestObservationInTheWindow() public {
        gate.recordPrice(T, _btcAt(MS + 2_000));
        // A later observation never replaces an earlier one.
        vm.expectRevert(PriceGate.NothingRecorded.selector);
        gate.recordPrice(T, _btcAt(MS + 3_000));
        // An earlier one does, until the price is final.
        vm.warp(T + 20);
        vm.expectEmit(address(gate));
        emit PriceGate.PriceRecorded(PAIR_BTC, T, P_BTC, 8, MS + 1_000, true, true);
        gate.recordPrice(T, _btcAt(MS + 1_000));
        (, uint256 ms, bool fin) = _stored(PAIR_BTC, T);
        assertEq(ms, MS + 1_000);
        assertFalse(fin);
        // Final 30 s after it was first recorded (T + 1), not after the replacement.
        vm.warp(T + 31);
        (,, fin) = _stored(PAIR_BTC, T);
        assertTrue(fin);
        vm.expectRevert(PriceGate.NothingRecorded.selector);
        gate.recordPrice(T, _btcAt(MS));
    }

    function test_windowIsTToTPlusFiveSecondsInclusive() public {
        vm.expectRevert(PriceGate.NothingRecorded.selector);
        gate.recordPrice(T, _btcAt(MS - 1));
        vm.expectRevert(PriceGate.NothingRecorded.selector);
        gate.recordPrice(T, _btcAt(MS + 5_001));
        gate.recordPrice(T, _btcAt(MS + 5_000));
        gate.recordPrice(T, _btcAt(MS));
        (, uint256 ms,) = _stored(PAIR_BTC, T);
        assertEq(ms, MS);
    }

    function test_refusesAReplayedProofForAnotherBoundary() public {
        gate.recordPrice(T, _btcAt(MS + 500));
        vm.warp(T + 301);
        vm.expectRevert(PriceGate.NothingRecorded.selector);
        gate.recordPrice(T + 300, _btcAt(MS + 500));
    }

    function test_onlyGridBoundaries() public {
        vm.expectRevert(abi.encodeWithSelector(PriceGate.NotABoundary.selector, T + 1));
        gate.recordPrice(T + 1, _btcAt(MS + 1_500));
    }

    function test_submissionsCloseAtNineMinutesThirty() public {
        vm.warp(T + 571);
        vm.expectRevert(abi.encodeWithSelector(PriceGate.SubmissionsClosed.selector, T));
        gate.recordPrice(T, _btcAt(MS + 500));
        vm.warp(T + 570);
        gate.recordPrice(T, _btcAt(MS + 500));
    }

    function test_aMissingPriceIsLostTenMinutesAfterItsBoundary() public {
        vm.warp(T + 599);
        assertFalse(gate.isLost(PAIR_BTC, T));
        vm.warp(T + 600);
        assertTrue(gate.isLost(PAIR_BTC, T));
        assertFalse(gate.isLost(PAIR_ETH, T + 300), "not yet");
    }

    function test_aRecordedPriceIsNeverLostAndIsFinalByTPlusTenMinutes() public {
        vm.warp(T + 570);
        gate.recordPrice(T, _btcAt(MS + 500));
        vm.warp(T + 600);
        assertFalse(gate.isLost(PAIR_BTC, T));
        (,, bool fin) = _stored(PAIR_BTC, T);
        assertTrue(fin);
    }

    // ───────────────────────────── malformed proofs ─────────────────────────────

    function test_refusesAProofFromAnotherNetworksCommittee() public {
        DoraFeed[] memory feeds = new DoraFeed[](1);
        feeds[0] = _feed(PAIR_BTC, P_BTC, MS + 500);
        bytes memory foreign = _proofFrom(COMMITTEE + 1, feeds);
        vm.expectRevert("unknown committee");
        gate.recordPrice(T, foreign);
    }

    function test_refusesADuplicatePairInOneProof() public {
        bytes memory proof = _proof(_feed(PAIR_BTC, P_BTC, MS + 500), _feed(PAIR_BTC, P_BTC + 1, MS + 100));
        vm.expectRevert(abi.encodeWithSelector(PriceGate.DuplicatePair.selector, PAIR_BTC));
        gate.recordPrice(T, proof);
    }

    function test_refusesADuplicatePairAcrossCommittees() public {
        DoraFeed[] memory one = new DoraFeed[](1);
        one[0] = _feed(PAIR_BTC, P_BTC, MS + 500);
        DoraFeed[] memory two = new DoraFeed[](1);
        two[0] = _feed(PAIR_BTC, P_BTC, MS + 100);
        DoraProof memory proof;
        proof.committees = new DoraCommittee[](2);
        proof.committees[0] = DoraCommittee(
            COMMITTEE, bytes32(0), [uint256(1), uint256(2)], DoraCommitteeData(one, new bytes32[](0), new bool[](0))
        );
        proof.committees[1] = DoraCommittee(
            COMMITTEE, bytes32(0), [uint256(1), uint256(2)], DoraCommitteeData(two, new bytes32[](0), new bool[](0))
        );
        vm.expectRevert(abi.encodeWithSelector(PriceGate.DuplicatePair.selector, PAIR_BTC));
        gate.recordPrice(T, abi.encode(proof));
    }

    function test_refusesZeroPriceAndTooManyDecimals() public {
        vm.expectRevert(abi.encodeWithSelector(PriceGate.BadFeed.selector, PAIR_BTC));
        gate.recordPrice(T, _proof(_feed(PAIR_BTC, 0, MS + 500)));
        DoraFeed memory f = _feed(PAIR_BTC, P_BTC, MS + 500);
        f.decimals = 19;
        vm.expectRevert(abi.encodeWithSelector(PriceGate.BadFeed.selector, PAIR_BTC));
        gate.recordPrice(T, _proof(f));
    }

    function test_ignoresUnknownPairs() public {
        vm.expectRevert(PriceGate.NothingRecorded.selector);
        gate.recordPrice(T, _proof(_feed(999, 1e8, MS + 500)));
        assertEq(gate.recordPrice(T, _proof(_feed(999, 1e8, MS + 500), _feed(PAIR_BTC, P_BTC, MS + 500))), 1);
    }

    function test_eachPairKeepsItsOwnFirstObservationAcrossProofs() public {
        gate.recordPrice(T, _btcAt(MS + 1_000));
        // ETH's first observation arrives in a later proof that also carries a later BTC one.
        uint256 n =
            gate.recordPrice(T, _proof(_feed(PAIR_ETH, P_ETH, MS + 500), _feed(PAIR_BTC, P_BTC + 9, MS + 2_000)));
        assertEq(n, 1);
        (uint256 btc, uint256 btcMs,) = _stored(PAIR_BTC, T);
        (uint256 eth,,) = _stored(PAIR_ETH, T);
        assertEq(btc, P_BTC);
        assertEq(btcMs, MS + 1_000);
        assertEq(eth, P_ETH);
    }

    // ───────────────────────────── the Chainlink bands ─────────────────────────────

    function test_settlementBandRefusesAFeedFifteenPercentOff() public {
        uint256 off = P_BTC * 116 / 100;
        bytes memory proof = _proof(_feed(PAIR_BTC, off, MS + 500), _feed(PAIR_ETH, P_ETH, MS + 500));
        vm.expectEmit(address(gate));
        emit PriceGate.PriceOutOfBand(PAIR_BTC, T, off, 1_600);
        assertEq(gate.recordPrice(T, proof), 1);
        (,,, bool recorded,) = gate.priceAt(PAIR_BTC, T);
        assertFalse(recorded);
        // A real move inside the band is kept.
        gate.recordPrice(T, _proof(_feed(PAIR_BTC, P_BTC * 114 / 100, MS + 900)));
    }

    function test_settlementBandIsSkippedWhenChainlinkIsADayOld() public {
        clBtc.set(int256(P_BTC), vm.getBlockTimestamp() - 1 days - 1);
        vm.expectEmit(address(gate));
        emit PriceGate.PriceRecorded(PAIR_BTC, T, P_BTC * 2, 8, MS + 500, false, false);
        gate.recordPrice(T, _proof(_feed(PAIR_BTC, P_BTC * 2, MS + 500)));
    }

    function test_aBrokenChainlinkNeverBlocksAPrice() public {
        clBtc.setBroken(true);
        clEth.setDecimalsBroken(true);
        clHbar.set(-1, vm.getBlockTimestamp());
        DoraFeed[] memory feeds = new DoraFeed[](3);
        feeds[0] = _feed(PAIR_BTC, P_BTC, MS + 500);
        feeds[1] = _feed(PAIR_ETH, P_ETH, MS + 500);
        feeds[2] = _feed(PAIR_HBAR, P_HBAR, MS + 500);
        assertEq(gate.recordPrice(T, _proof(feeds)), 3);
    }

    function test_quoteBandFlagsAFillFivePercentAway() public {
        vm.warp(T + 200);
        (,,, bool diverged) = gate.observe(_btcAt(MS + 200_000), PAIR_BTC);
        assertFalse(diverged);
        (,,, diverged) = gate.observe(_proof(_feed(PAIR_BTC, P_BTC * 10_501 / 10_000, MS)), PAIR_BTC);
        assertTrue(diverged);
        (,,, diverged) = gate.observe(_proof(_feed(PAIR_BTC, P_BTC * 9_499 / 10_000, MS)), PAIR_BTC);
        assertTrue(diverged);
        // A Chainlink that trails a fast market by its own 0.5% trigger, or a few times that, is not a broken feed.
        (,,, diverged) = gate.observe(_proof(_feed(PAIR_BTC, P_BTC * 10_499 / 10_000, MS)), PAIR_BTC);
        assertFalse(diverged);
        (,,, diverged) = gate.observe(_proof(_feed(PAIR_BTC, P_BTC * 10_035 / 10_000, MS)), PAIR_BTC);
        assertFalse(diverged);
        // Off once Chainlink is more than 10 minutes old.
        vm.warp(T - 100 + 10 minutes + 1);
        (,,, diverged) = gate.observe(_proof(_feed(PAIR_BTC, P_BTC * 2, MS)), PAIR_BTC);
        assertFalse(diverged);
    }

    function test_observeRefusesAProofWithoutThePair() public {
        vm.expectRevert(abi.encodeWithSelector(PriceGate.PairMissing.selector, PAIR_ETH));
        gate.observe(_btcAt(MS), PAIR_ETH);
    }
}
