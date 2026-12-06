// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {HouseVault} from "../src/HouseVault.sol";
import {RoundBook} from "../src/RoundBook.sol";
import {LivePricing} from "../src/libraries/LivePricing.sol";
import {QuoteMath} from "../src/libraries/QuoteMath.sol";
import {KakehikiTest} from "./Base.t.sol";

/// @dev Both lanes, sell-backs, settlement, payouts, voids, the sweep and agents, against context/acceptance/S01.md.
/// Prices the book quotes are recomputed here from the library, so the wiring (τ, strike, decimals, σ, the half
/// step) is checked, not only the math.
contract RoundBookTest is KakehikiTest {
    uint256 internal constant BTC_HALF_STEP = 0.00125e18;
    uint256 internal constant HBAR_HALF_STEP = 0.000005e18;

    // ───────────────────────────── helpers ─────────────────────────────

    function _status(uint64 id) internal view returns (RoundBook.PositionStatus) {
        return book.positions(id).status;
    }

    function _ids(uint64 a) internal pure returns (uint64[] memory ids) {
        ids = new uint64[](1);
        ids[0] = a;
    }

    function _ids(uint64 a, uint64 b) internal pure returns (uint64[] memory ids) {
        ids = new uint64[](2);
        (ids[0], ids[1]) = (a, b);
    }

    function _fillSell(uint64 id, uint8 asset, uint256 price) internal {
        RoundBook.SellRequest memory s = book.sells(id);
        book.fillSellBack(id, _proof(_feed(_pair(asset), price, (uint256(s.createdAt) + 1) * 1000 + 200)));
    }

    function _allowAgent(uint64 perDay) internal {
        vm.prank(alice);
        policy.set(agent, 1e6, perDay, 7, 3, 0); // every asset, both cadences
    }

    // ───────────────────────────── next lane ─────────────────────────────

    function test_next_entersAtFairPlusTheSpread() public {
        assertEq(book.quoteNext(BTC, 300, true), 0.525e18);
        assertEq(book.quoteNext(BTC, 300, false), 0.525e18);
        uint64 id = _enter(alice, BTC, 300, true, 1e6);
        RoundBook.Position memory p = book.positions(id);
        assertEq(p.owner, alice);
        assertEq(p.stake, 1e6);
        assertEq(p.payout, 1_904_761, "1 / 0.525, rounded down (D45)");
        assertTrue(p.up);
        assertEq(usdc.balanceOf(alice), 99e6);
        assertEq(vault.nav(), SEED, "an entry moves no NAV");
        assertEq(vault.reserved(), 1_904_761);
        assertEq(vault.openRisk(), 904_761);
        _assertSolvent();
    }

    function test_next_closesTenSecondsBeforeTheStart() public {
        vm.warp(T - 10);
        _enter(alice, BTC, 300, true, 1e6);
        vm.warp(T - 9);
        vm.prank(alice);
        vm.expectRevert(RoundBook.RoundNextClosed.selector);
        book.enter(BTC, 300, T, true, 1e6, 0);
        vm.prank(alice);
        vm.expectRevert(RoundBook.RoundNotNext.selector);
        book.enter(BTC, 300, T + 300, true, 1e6, 0);
    }

    function test_next_refusesBadStakesSeriesAndAMovedPrice() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(RoundBook.BelowMin.selector, MIN_STAKE));
        book.enter(BTC, 300, T, true, MIN_STAKE - 1, 0);
        vm.expectRevert(abi.encodeWithSelector(RoundBook.OverPerTrade.selector, PER_TRADE));
        book.enter(BTC, 300, T, true, PER_TRADE + 1, 0);
        vm.expectRevert(abi.encodeWithSelector(RoundBook.PriceMoved.selector, 1_904_761, 1_904_762));
        book.enter(BTC, 300, T, true, 1e6, 1_904_762);
        vm.expectRevert(RoundBook.BadSeries.selector);
        book.enter(3, 300, T, true, 1e6, 0);
        vm.expectRevert(RoundBook.BadSeries.selector);
        book.enter(BTC, 600, T, true, 1e6, 0);
        vm.stopPrank();
        assertEq(book.roundCount(), 0, "a refused entry leaves nothing behind");
    }

    function test_next_skewChargesTheSideThatCostsTheHouse() public {
        _enter(alice, BTC, 300, true, 1e6);
        // Up now costs the house $0.904761 of its $2 side cap: that share of the 5¢ maximum, and half of it off Down.
        assertEq(book.quoteNext(BTC, 300, true), 0.525e18 + 22_619_025e9);
        assertEq(book.quoteNext(BTC, 300, false), 0.525e18 - 11_309_512_500_000_000);
    }

    function test_next_sideCapRefusesTheCrowdedSideOnly() public {
        _enter(alice, BTC, 300, true, 1e6);
        _enter(bob, BTC, 300, true, 1e6);
        RoundBook.Round memory r = book.rounds(_roundIdx(BTC, 300, T));
        uint256 room = PER_SIDE + r.stakesIn - r.payUp + 1e6;
        assertGt(1e6 * WAD / book.quoteNext(BTC, 300, true), room);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(RoundBook.HouseSideFull.selector, room));
        book.enter(BTC, 300, T, true, 1e6, 0);
        _enter(carol, BTC, 300, false, 1e6);
        _assertSolvent();
    }

    function test_next_openRiskCapHoldsAcrossRounds() public {
        // A one-sided round with two $1 entries carries about $1.73 of open risk; the cap is $5.
        for (uint8 a; a < 2; ++a) {
            _enter(alice, a, 300, true, 1e6);
            _enter(bob, a, 300, true, 1e6);
        }
        _enter(alice, HBAR, 300, true, 1e6);
        vm.prank(bob);
        vm.expectPartialRevert(HouseVault.HouseAtLimit.selector);
        book.enter(HBAR, 300, T, true, 1e6, 0);
        // The other side lowers the risk, so it stays open: a balanced round's worst case is its own cash.
        _enter(carol, HBAR, 300, false, 1e6);
        RoundBook.Round memory r = book.rounds(_roundIdx(HBAR, 300, T));
        assertEq(r.openStake, 2e6);
        _assertSolvent();
    }

    function test_pausedMarketsTakeNoNewRiskButStillPay() public {
        uint64 id = _enter(alice, BTC, 300, true, 1e6);
        vm.prank(guardian);
        vault.setPaused(0, true, true);
        vm.prank(bob);
        vm.expectRevert(HouseVault.MarketsPaused.selector);
        book.enter(ETH, 300, T, true, 1e6, 0);
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        book.payRound(_roundIdx(BTC, 300, T), 10);
        assertEq(uint8(_status(id)), uint8(RoundBook.PositionStatus.Paid));
    }

    // ───────────────────────────── live lane ─────────────────────────────

    function test_live_opensOnlyOnceTheOpeningPriceIsFinal() public {
        vm.warp(T + 1);
        vm.prank(alice);
        vm.expectRevert(RoundBook.RoundLiveNotOpen.selector);
        book.requestEnter(BTC, 300, T, true, 1e6, 0.6e18);
        _record(BTC, T, P_BTC);
        vm.warp(T + 30);
        vm.prank(alice);
        vm.expectRevert(RoundBook.RoundLiveNotOpen.selector);
        book.requestEnter(BTC, 300, T, true, 1e6, 0.6e18);
        vm.warp(T + 31);
        _request(alice, BTC, 300, T, true, 1e6, 0.6e18);
    }

    function test_live_closesSixtySecondsBeforeTheEnd() public {
        _openLive(T);
        vm.warp(T + 240);
        _request(alice, BTC, 300, T, true, 0.5e6, 0.95e18);
        vm.warp(T + 241);
        vm.prank(bob);
        vm.expectRevert(RoundBook.RoundLiveClosed.selector);
        book.requestEnter(BTC, 300, T, true, 0.5e6, 0.95e18);
        // The fifteen-minute round that started at the same boundary is still open.
        _request(bob, BTC, 900, T, true, 0.5e6, 0.95e18);
    }

    function test_live_refusesALimitOutsideTheClampOrOverThePositionCap() public {
        _openLive(T);
        vm.startPrank(alice);
        vm.expectRevert(RoundBook.BadLimit.selector);
        book.requestEnter(BTC, 300, T, true, 1e6, 0.05e18 - 1);
        vm.expectRevert(RoundBook.BadLimit.selector);
        book.requestEnter(BTC, 300, T, true, 1e6, 0.95e18 + 1);
        // At 45¢ a $1 stake would pay $2.22, over the $2 position cap.
        vm.expectRevert(abi.encodeWithSelector(RoundBook.OverPerPosition.selector, PER_POSITION));
        book.requestEnter(BTC, 300, T, true, 1e6, 0.45e18);
        vm.stopPrank();
    }

    function test_live_requestEscrowsTheStakeAndReservesItsLargestPayout() public {
        _openLive(T);
        uint64 id = _request(alice, BTC, 300, T, true, 1e6, 0.6e18);
        RoundBook.EntryRequest memory q = book.requests(id);
        assertEq(q.maxPayout, PER_POSITION, "min(stake / 5c, per position, side room, total room)");
        assertEq(q.maxPriceMicro, 600_000);
        assertEq(q.sigmaBps, 5_000);
        assertEq(vault.escrowed(), 1e6);
        assertEq(vault.reserved(), PER_POSITION);
        assertEq(vault.nav(), SEED, "escrow is not the house's money");
        _assertSolvent();
    }

    function test_live_fillsOnlyWithAnObservationOneToThreeSecondsAfterTheRequest() public {
        _openLive(T);
        uint64 id = _request(alice, BTC, 300, T, true, 1e6, 0.6e18);
        uint256 t = vm.getBlockTimestamp();
        vm.expectRevert(abi.encodeWithSelector(RoundBook.ObservationOutOfWindow.selector, t * 1000 + 999));
        book.fill(id, _proof(_feed(PAIR_BTC, P_BTC, t * 1000 + 999)));
        vm.expectRevert(abi.encodeWithSelector(RoundBook.ObservationOutOfWindow.selector, (t + 3) * 1000));
        book.fill(id, _proof(_feed(PAIR_BTC, P_BTC, (t + 3) * 1000)));
        vm.warp(t + 2);
        // The trader alone fills their own request.
        vm.prank(alice);
        book.fill(id, _proof(_feed(PAIR_BTC, P_BTC, (t + 1) * 1000)));
        assertEq(uint8(book.requests(id).status), uint8(RoundBook.RequestStatus.Filled));
    }

    function test_live_fillPricesFairWithTheTieCorrectionPlusTheLagSpread() public {
        _openLive(T);
        uint64 id = _request(alice, HBAR, 300, T, true, 1e6, 0.65e18);
        uint256 t = vm.getBlockTimestamp();
        book.fill(id, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));

        (uint256 fair, uint256 spread) =
            LivePricing.fairAndSpread(P_HBAR, P_HBAR, HBAR_HALF_STEP, 0.7e18, T + 300 - (t + 1), 0.025e18, 2);
        assertGt(fair, 0.515e18, "HBAR's coarse step: a tie is worth about 2c to Up");
        uint256 price = QuoteMath.ask(fair, spread, 0, 0, 0.05e18, 0.95e18);
        RoundBook.Position memory p = book.positions(1);
        assertEq(p.payout, 1e6 * WAD / price);
        assertEq(p.stake, FPM.mulWadUp(p.payout, price));
        assertEq(usdc.balanceOf(alice), 100e6 - p.stake, "the unused stake came back in the fill");
        assertEq(vault.escrowed(), 0);
        _assertSolvent();
    }

    function test_live_aCheapFillIsPartlyFilledAndTheRestReturnedAtOnce() public {
        _openLive(T);
        uint256 spot = P_BTC * 1005 / 1000;
        clBtc.set(int256(spot), vm.getBlockTimestamp());
        uint64 id = _request(alice, BTC, 300, T, false, 1e6, 0.95e18);
        _fill(id, BTC, spot);
        RoundBook.Position memory p = book.positions(1);
        assertEq(p.payout, PER_POSITION, "capped at what the request reserved");
        assertEq(p.stake, 100_000, "two dollars of payout at the 5c floor");
        assertEq(usdc.balanceOf(alice), 100e6 - 100_000);
        assertEq(vault.escrowed(), 0);
        _assertSolvent();
    }

    function test_live_aSideAllButDecidedIsRefusedNotSoldUnderItsValueAtTheCeiling() public {
        _openLive(T);
        uint256 spot = P_BTC * 1005 / 1000;
        clBtc.set(int256(spot), vm.getBlockTimestamp());
        // Up is all but certain: fair + spread is over 95c, so the ceiling would sell it under its value.
        uint64 id = _request(alice, BTC, 300, T, true, 1e6, 0.95e18);
        vm.expectEmit(true, false, false, false, address(book));
        emit RoundBook.NotFilled(id, false, 3, 0.95e18, 0);
        _fill(id, BTC, spot);
        assertEq(uint8(book.requests(id).status), uint8(RoundBook.RequestStatus.NotFilled));
        assertEq(usdc.balanceOf(alice), 100e6, "the stake came back in full");
        assertEq(book.positionCount(), 0);
        assertEq(vault.escrowed(), 0);
        _assertSolvent();
    }

    function test_live_aPriceAboveTheLimitIsRefundedByTheFill() public {
        _openLive(T);
        uint64 id = _request(alice, BTC, 300, T, true, 0.5e6, 0.3e18);
        _fill(id, BTC, P_BTC);
        assertEq(uint8(book.requests(id).status), uint8(RoundBook.RequestStatus.NotFilled));
        assertEq(usdc.balanceOf(alice), 100e6);
        assertEq(vault.escrowed(), 0);
        assertEq(vault.reserved(), 0);
        assertEq(book.positionCount(), 0);
        _assertSolvent();
    }

    function test_live_aFillOnADivergedOracleIsRefunded() public {
        _openLive(T);
        uint64 id = _request(alice, BTC, 300, T, true, 1e6, 0.95e18);
        // Supra 6% under a fresh Chainlink: the Up price is at the floor, so only the band refuses it.
        vm.expectEmit(address(book));
        emit RoundBook.NotFilled(id, false, 1, 0.05e18, (T + 32) * 1000 + 200);
        _fill(id, BTC, P_BTC * 94 / 100);
        assertEq(usdc.balanceOf(alice), 100e6);
    }

    function test_live_anUnfilledRequestExpiresAfterTwentySecondsInFull() public {
        _openLive(T);
        uint64 id = _request(alice, BTC, 300, T, true, 1e6, 0.6e18);
        uint256 t = vm.getBlockTimestamp();
        vm.warp(t + 20);
        vm.expectRevert(RoundBook.RequestStillLive.selector);
        book.expire(id);
        vm.warp(t + 21);
        vm.expectRevert(RoundBook.RequestExpiredAlready.selector);
        book.fill(id, _proof(_feed(PAIR_BTC, P_BTC, (t + 1) * 1000)));
        vm.prank(bob);
        book.expire(id);
        assertEq(usdc.balanceOf(alice), 100e6);
        assertEq(vault.escrowed(), 0);
        assertEq(vault.reserved(), 0);
        vm.expectRevert(RoundBook.NotPending.selector);
        book.expire(id);
        _assertSolvent();
    }

    function test_live_aRequestLeftPendingPastTheRoundsEndStillRefunds() public {
        _openLive(T);
        vm.warp(T + 240);
        uint64 id = _request(alice, BTC, 300, T, true, 1e6, 0.6e18);
        _recordAllFinal(T + 300);
        book.settle(_roundIdx(BTC, 300, T));
        book.expire(id);
        assertEq(usdc.balanceOf(alice), 100e6);
        assertEq(vault.escrowed(), 0);
        assertEq(vault.reserved(), 0);
        _assertSolvent();
    }

    // ───────────────────────────── sell back ─────────────────────────────

    function test_sellBack_paysFairMinusTheSpread() public {
        _openLive(T);
        _fill(_request(alice, BTC, 300, T, true, 1e6, 0.6e18), BTC, P_BTC);
        RoundBook.Position memory p = book.positions(1);
        vm.warp(vm.getBlockTimestamp() + 5);
        vm.prank(alice);
        uint64 id = book.requestSellBack(1, 0);
        uint256 t = vm.getBlockTimestamp();
        uint256 before = usdc.balanceOf(alice);
        book.fillSellBack(id, _proof(_feed(PAIR_BTC, P_BTC, (t + 1) * 1000)));

        uint256 strike = P_BTC * 1e10;
        (uint256 fair, uint256 spread) =
            LivePricing.fairAndSpread(strike, strike, BTC_HALF_STEP, 0.5e18, T + 300 - (t + 1), 0.025e18, 2);
        uint256 proceeds = FPM.mulWad(p.payout, QuoteMath.bid(fair, spread, 0.95e18));
        assertEq(usdc.balanceOf(alice), before + proceeds);
        assertLt(proceeds, p.stake, "a round trip costs two spreads");
        assertEq(uint8(_status(1)), uint8(RoundBook.PositionStatus.Sold));
        assertEq(vault.reserved(), 0);
        _assertSolvent();
    }

    function test_sellBack_isNeverRefusedByACapOrAPause() public {
        _openLive(T);
        _fill(_request(alice, BTC, 300, T, true, 1e6, 0.6e18), BTC, P_BTC);
        _fill(_request(bob, BTC, 300, T, false, 1e6, 0.6e18), BTC, P_BTC);
        // No room left for any new risk, and markets paused.
        HouseVault.Caps memory c = _caps();
        (c.perSideBps, c.openRiskBps) = (0, 0);
        vm.prank(owner);
        vault.setCaps(c);
        vm.prank(guardian);
        vault.setPaused(0, true, true);
        vm.prank(house);
        vault.setHouseHold(true);
        // The price falls 5 bps: Up is the losing side, and it sells back.
        uint256 spot = P_BTC * 9_995 / 10_000;
        clBtc.set(int256(spot), vm.getBlockTimestamp());
        vm.warp(vm.getBlockTimestamp() + 3);
        uint256 before = usdc.balanceOf(alice);
        vm.prank(alice);
        uint64 id = book.requestSellBack(1, 0);
        _fillSell(id, BTC, spot);
        assertEq(uint8(_status(1)), uint8(RoundBook.PositionStatus.Sold));
        assertGt(usdc.balanceOf(alice), before);
        _assertSolvent();
    }

    function test_sellBack_belowTheMinimumIsNotFilledAndOtherwiseExpires() public {
        _openLive(T);
        _fill(_request(alice, BTC, 300, T, true, 1e6, 0.6e18), BTC, P_BTC);
        vm.prank(bob);
        vm.expectRevert(RoundBook.NotPositionOwner.selector);
        book.requestSellBack(1, 0);
        vm.prank(alice);
        uint64 id = book.requestSellBack(1, 10e6);
        _fillSell(id, BTC, P_BTC);
        assertEq(uint8(book.sells(id).status), uint8(RoundBook.RequestStatus.NotFilled));
        assertEq(uint8(_status(1)), uint8(RoundBook.PositionStatus.Open));
        vm.prank(alice);
        uint64 again = book.requestSellBack(1, 0);
        vm.warp(vm.getBlockTimestamp() + 21);
        book.expireSellBack(again);
        assertEq(uint8(book.sells(again).status), uint8(RoundBook.RequestStatus.Expired));
        assertEq(uint8(_status(1)), uint8(RoundBook.PositionStatus.Open));
    }

    // ───────────────────────────── settle and pay ─────────────────────────────

    function test_settle_upWinsATieAndTheHouseEarnsItsFeeFromSurplusOnly() public {
        uint64 up = _enter(alice, BTC, 300, true, 1e6);
        _enter(bob, BTC, 300, false, 1e6);
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        uint32 idx = _roundIdx(BTC, 300, T);
        book.settle(idx);
        assertTrue(book.rounds(idx).upWon, "end = start: Up wins");
        uint256 surplus = 2e6 - book.positions(up).payout;
        uint256 fee = surplus * FEE_BPS / 10_000;
        assertEq(usdc.balanceOf(house), fee);
        assertTrue(book.payRound(idx, 10));
        assertEq(usdc.balanceOf(alice), 99e6 + book.positions(up).payout);
        assertEq(usdc.balanceOf(bob), 99e6);
        assertEq(vault.owed(), 0);
        assertEq(vault.reserved(), 0);
        assertEq(vault.nav(), SEED + surplus - fee);
        _assertSolvent();
    }

    function test_settle_noFeeOnARoundTheHouseLost() public {
        uint64 up = _enter(alice, BTC, 300, true, 1e6);
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        book.settle(_roundIdx(BTC, 300, T));
        assertEq(usdc.balanceOf(house), 0);
        assertEq(vault.nav(), SEED + 1e6 - book.positions(up).payout);
    }

    function test_settle_waitsForBothPricesToBeFinalAndHappensOnce() public {
        _enter(alice, BTC, 300, true, 1e6);
        uint32 idx = _roundIdx(BTC, 300, T);
        _recordAllFinal(T);
        vm.warp(T + 301);
        _record(BTC, T + 300, P_BTC);
        vm.warp(T + 330);
        vm.expectRevert(RoundBook.RoundNotOver.selector);
        book.settle(idx);
        vm.warp(T + 331);
        book.settle(idx);
        vm.expectRevert(RoundBook.RoundClosed.selector);
        book.settle(idx);
        vm.expectRevert(RoundBook.RoundClosed.selector);
        book.voidRound(idx);
    }

    function test_payRound_walksACursorAndNeverPaysTwice() public {
        uint64 a = _enter(alice, BTC, 300, true, 0.5e6);
        uint64 b = _enter(bob, BTC, 300, true, 0.5e6);
        uint64 c = _enter(carol, BTC, 300, true, 0.5e6);
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        uint32 idx = _roundIdx(BTC, 300, T);
        // Newest first: carol, then bob; alice waits for the next call.
        assertFalse(book.payRound(idx, 2));
        assertEq(uint8(_status(c)), uint8(RoundBook.PositionStatus.Paid));
        assertEq(uint8(_status(b)), uint8(RoundBook.PositionStatus.Paid));
        assertEq(uint8(_status(a)), uint8(RoundBook.PositionStatus.Open));
        assertTrue(book.payRound(idx, 2));
        assertEq(usdc.balanceOf(alice), 99.5e6 + book.positions(a).payout);
        // Collecting after the cursor, and the cursor again, pay nothing more.
        uint256 cash = vault.cash();
        uint64[] memory all = new uint64[](3);
        (all[0], all[1], all[2]) = (a, b, c);
        book.collect(all);
        assertTrue(book.payRound(idx, 2));
        assertEq(vault.cash(), cash);
        assertEq(vault.owed(), 0);
        _assertSolvent();
    }

    function test_collect_finishesTheRoundPaysWinnersAndSkipsLosers() public {
        uint64 up = _enter(alice, BTC, 300, true, 1e6);
        uint64 down = _enter(bob, BTC, 300, false, 1e6);
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        // Anyone may push it, even the loser.
        vm.prank(bob);
        book.collect(_ids(up, down));
        assertEq(uint8(book.rounds(_roundIdx(BTC, 300, T)).status), uint8(RoundBook.RoundStatus.Settled));
        assertEq(uint8(_status(up)), uint8(RoundBook.PositionStatus.Paid));
        assertEq(uint8(_status(down)), uint8(RoundBook.PositionStatus.Open), "a loser is left as it was");
        assertEq(usdc.balanceOf(bob), 99e6);
    }

    function test_aWinnerWhoCannotBePaidClaimsToAnAddressTheyName() public {
        uint64 id = _enter(alice, BTC, 300, true, 1e6);
        uint256 payout = book.positions(id).payout;
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        usdc.setFrozen(alice, true);
        uint32 idx = _roundIdx(BTC, 300, T);
        vm.expectEmit(address(book));
        emit RoundBook.PositionPaid(id, alice, payout, false, 165);
        book.payRound(idx, 10);
        assertEq(uint8(_status(id)), uint8(RoundBook.PositionStatus.Claimable));
        assertEq(vault.claimable(alice), payout);
        _assertSolvent();
        book.payRound(idx, 10);
        book.collect(_ids(id));
        assertEq(vault.claimable(alice), payout, "never counted twice");
        address fresh = makeAddr("fresh");
        vm.prank(alice);
        vault.claim(fresh);
        assertEq(usdc.balanceOf(fresh), payout);
        assertEq(vault.owed(), 0);
        _assertSolvent();
    }

    // ───────────────────────────── voids ─────────────────────────────

    function test_void_aBalancedBookRefundsEveryStakeEvenWithNoFreeCapitalLeft() public {
        _enter(alice, BTC, 300, true, 1e6);
        _enter(bob, BTC, 300, false, 1e6);
        uint32 idx = _roundIdx(BTC, 300, T);
        // A void refunds $2, more than either side pays: the reservation already covers it, so the owner can take
        // every free dollar and the void still goes through (D33).
        assertEq(vault.reserved(), 2e6);
        vm.startPrank(owner);
        vault.withdraw(owner, vault.free());
        vm.stopPrank();
        vm.warp(T + 599);
        vm.expectRevert(RoundBook.RoundNotOver.selector);
        book.voidRound(idx);
        vm.warp(T + 600);
        book.voidRound(idx);
        assertTrue(book.payRound(idx, 10));
        assertEq(usdc.balanceOf(alice), 100e6);
        assertEq(usdc.balanceOf(bob), 100e6);
        assertEq(vault.owed(), 0);
        vm.expectRevert(RoundBook.RoundClosed.selector);
        book.settle(idx);
        _assertSolvent();
    }

    function test_void_aTraderAloneGetsTheirStakeBackWithTheKeeperStopped() public {
        uint64 id = _enter(alice, ETH, 900, true, 1e6);
        _recordAllFinal(T);
        // The keeper stops: nobody records the closing price.
        vm.warp(T + 900 + 599);
        vm.prank(alice);
        vm.expectRevert(RoundBook.RoundNotOver.selector);
        book.collect(_ids(id));
        vm.warp(T + 900 + 600);
        vm.prank(alice);
        book.collect(_ids(id));
        assertEq(uint8(book.rounds(_roundIdx(ETH, 900, T)).status), uint8(RoundBook.RoundStatus.Voided));
        assertEq(uint8(_status(id)), uint8(RoundBook.PositionStatus.Refunded));
        assertEq(usdc.balanceOf(alice), 100e6);
        _assertSolvent();
    }

    function test_aTraderAloneRecordsFillsAndCollectsAWin() public {
        vm.warp(T + 1);
        vm.startPrank(alice);
        gate.recordPrice(T, _proof(_feed(PAIR_HBAR, P_HBAR, T * 1000 + 700)));
        vm.warp(T + 31);
        uint64 req = book.requestEnter(HBAR, 300, T, true, 1e6, 0.65e18);
        book.fill(req, _proof(_feed(PAIR_HBAR, P_HBAR, (T + 32) * 1000)));
        vm.warp(T + 301);
        gate.recordPrice(T + 300, _proof(_feed(PAIR_HBAR, P_HBAR + 1e13, (T + 300) * 1000 + 100)));
        vm.warp(T + 331);
        book.collect(_ids(1));
        vm.stopPrank();
        RoundBook.Position memory p = book.positions(1);
        assertEq(uint8(p.status), uint8(RoundBook.PositionStatus.Paid));
        assertEq(usdc.balanceOf(alice), 100e6 - p.stake + p.payout);
        _assertSolvent();
    }

    // ───────────────────────────── the sweep and shared boundaries ─────────────────────────────

    function test_sweep_finishesAndPaysEveryRoundInItsHourEvenOneAtATime() public {
        uint64 a = _enter(alice, BTC, 300, true, 1e6);
        uint64 b = _enter(bob, ETH, 300, false, 1e6);
        uint64 c = _enter(carol, HBAR, 900, true, 1e6);
        uint256 hour = (T + 900 + 600) / 3600;
        assertEq(book.bucket(hour).length, 3);
        // Every opening price; BTC's and HBAR's closing prices; ETH's is lost.
        _recordAllFinal(T);
        vm.warp(T + 301);
        _record(BTC, T + 300, P_BTC);
        vm.warp(T + 400);
        assertFalse(book.sweep(hour, 10), "ETH can't finish yet");
        assertEq(book.bucketCursor(hour), 1);
        vm.warp(T + 901);
        _record(HBAR, T + 900, P_HBAR);
        vm.warp((hour + 1) * 3600);
        uint256 calls;
        while (!book.sweep(hour, 1)) {
            ++calls;
            assertLt(calls, 10, "a budget of one always makes progress");
        }
        assertEq(uint8(_status(a)), uint8(RoundBook.PositionStatus.Paid));
        assertEq(uint8(_status(b)), uint8(RoundBook.PositionStatus.Refunded));
        assertEq(uint8(_status(c)), uint8(RoundBook.PositionStatus.Paid));
        assertEq(vault.owed(), 0);
        assertEq(vault.reserved(), 0);
        _assertSolvent();
    }

    function test_oneProofServesTheFiveAndFifteenMinuteRoundsThatMeet() public {
        uint64 five = _enter(alice, BTC, 300, true, 1e6);
        uint64 fifteen = _enter(bob, BTC, 900, true, 1e6);
        _recordAllFinal(T);
        // T + 300 closes the first five-minute round and opens the next one.
        vm.warp(T + 301);
        _record(BTC, T + 300, P_BTC);
        vm.warp(T + 400);
        uint64 late = _enter(carol, BTC, 300, false, 1e6);
        assertEq(book.positions(late).round, _roundIdx(BTC, 300, T + 600));
        vm.warp(T + 601);
        _record(BTC, T + 600, P_BTC);
        // One price at T + 900 closes both the fifteen-minute round and the five-minute round [T+600, T+900].
        vm.warp(T + 901);
        _record(BTC, T + 900, P_BTC - 1e8);
        vm.warp(T + 931);
        uint64[] memory all = new uint64[](3);
        (all[0], all[1], all[2]) = (five, fifteen, late);
        book.collect(all);
        assertEq(uint8(_status(five)), uint8(RoundBook.PositionStatus.Paid), "a tie at T + 300 is Up's");
        assertEq(uint8(_status(fifteen)), uint8(RoundBook.PositionStatus.Open), "BTC fell a dollar over 15 min");
        assertEq(uint8(_status(late)), uint8(RoundBook.PositionStatus.Paid));
        _assertSolvent();
    }

    // ───────────────────────────── agents ─────────────────────────────

    function test_agent_entersForItsOwnerWithinItsDayCapAcrossRounds() public {
        _allowAgent(1.5e6);
        vm.prank(agent);
        uint64 id = book.enterFor(alice, BTC, 300, T, true, 1e6, 0);
        assertEq(book.positions(id).owner, alice);
        assertEq(usdc.balanceOf(alice), 99e6, "through the owner's allowance to the vault");
        assertEq(usdc.balanceOf(agent), 0);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentOverPerDay.selector, 1e6, 0.5e6));
        book.enterFor(alice, ETH, 900, T, true, 1e6, 0);
        vm.prank(bob);
        vm.expectRevert(AgentPolicy.AgentNotAllowed.selector);
        book.enterFor(alice, BTC, 300, T, true, 1e6, 0);
    }

    function test_agent_aRevokeBetweenRequestAndFillStillHonoursTheEscrow() public {
        _allowAgent(5e6);
        _openLive(T);
        vm.prank(agent);
        uint64 id = book.requestEnterFor(alice, BTC, 300, T, true, 1e6, 0.6e18);
        vm.prank(alice);
        policy.revoke(agent);
        _fill(id, BTC, P_BTC);
        assertEq(book.positions(1).owner, alice);
        vm.prank(agent);
        vm.expectRevert(AgentPolicy.AgentNotAllowed.selector);
        book.requestEnterFor(alice, BTC, 300, T, true, 1e6, 0.6e18);
        vm.prank(agent);
        vm.expectRevert(RoundBook.NotPositionOwner.selector);
        book.requestSellBack(1, 0);
    }

    function test_agent_aRevokeAfterTheFillChangesNothingAndAnExpiryRefundsTheOwner() public {
        _allowAgent(5e6);
        _openLive(T);
        vm.startPrank(agent);
        uint64 filled = book.requestEnterFor(alice, BTC, 300, T, true, 1e6, 0.6e18);
        uint64 left = book.requestEnterFor(alice, ETH, 300, T, true, 1e6, 0.6e18);
        vm.stopPrank();
        _fill(filled, BTC, P_BTC);
        vm.prank(alice);
        policy.revoke(agent);
        uint256 before = usdc.balanceOf(alice);
        vm.warp(vm.getBlockTimestamp() + 21);
        book.expire(left);
        assertEq(usdc.balanceOf(alice), before + 1e6);
        assertEq(uint8(_status(1)), uint8(RoundBook.PositionStatus.Open));
    }

    function test_agent_theBudgetComesBackForWhatARequestDidNotUse() public {
        _allowAgent(1e6);
        _openLive(T);
        uint256 spot = P_BTC * 1005 / 1000;
        clBtc.set(int256(spot), vm.getBlockTimestamp());
        vm.prank(agent);
        uint64 id = book.requestEnterFor(alice, BTC, 300, T, false, 1e6, 0.95e18);
        _fill(id, BTC, spot);
        (,, uint64 spent,,,,) = policy.policies(alice, agent);
        assertEq(spent, 100_000, "only the filled part counts");
    }

    function test_houseWidensTheSpreadPerAssetInsideItsBounds() public {
        assertEq(book.houseSpread(HBAR), 0.025e18, "starts at the base");
        vm.startPrank(house);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setSpread(HBAR, 0.025e18 - 1);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setSpread(HBAR, 0.1e18 + 1);
        vm.expectRevert(RoundBook.BadSeries.selector);
        book.setSpread(3, 0.05e18);
        book.setSpread(HBAR, 0.05e18);
        vm.stopPrank();
        assertEq(book.quoteNext(HBAR, 300, true), 0.55e18);
        assertEq(book.quoteNext(HBAR, 300, false), 0.55e18);
        assertEq(book.quoteNext(BTC, 300, true), 0.525e18, "only that asset");
        vm.prank(alice);
        vm.expectRevert(RoundBook.NotHouse.selector);
        book.setSpread(BTC, 0.05e18);
    }

    function test_live_fillPricesWithTheHousesSpread() public {
        vm.prank(house);
        book.setSpread(HBAR, 0.06e18);
        _openLive(T);
        uint64 id = _request(alice, HBAR, 300, T, true, 1e6, 0.95e18);
        uint256 t = vm.getBlockTimestamp();
        book.fill(id, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        (uint256 fair, uint256 spread) =
            LivePricing.fairAndSpread(P_HBAR, P_HBAR, HBAR_HALF_STEP, 0.7e18, T + 300 - (t + 1), 0.06e18, 2);
        assertEq(book.positions(1).payout, 1e6 * WAD / QuoteMath.ask(fair, spread, 0, 0, 0.05e18, 0.95e18));
        _assertSolvent();
    }

    function test_live_aSpreadChangeAfterARequestLeavesItsFillAlone() public {
        _openLive(T);
        uint64 id = _request(alice, HBAR, 300, T, true, 1e6, 0.95e18);
        uint256 t = vm.getBlockTimestamp();
        vm.prank(house);
        book.setSpread(HBAR, 0.1e18);
        book.fill(id, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        (uint256 fair, uint256 spread) =
            LivePricing.fairAndSpread(P_HBAR, P_HBAR, HBAR_HALF_STEP, 0.7e18, T + 300 - (t + 1), 0.025e18, 2);
        RoundBook.Position memory p = book.positions(1);
        assertEq(p.payout, 1e6 * WAD / QuoteMath.ask(fair, spread, 0, 0, 0.05e18, 0.95e18), "priced at 2.5%");

        // A sell-back asked for at 10% keeps 10% after the House narrows it again.
        vm.warp(vm.getBlockTimestamp() + 5);
        vm.prank(alice);
        uint64 sell = book.requestSellBack(1, 0);
        t = vm.getBlockTimestamp();
        vm.prank(house);
        book.setSpread(HBAR, 0.025e18);
        uint256 before = usdc.balanceOf(alice);
        book.fillSellBack(sell, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        (fair, spread) = LivePricing.fairAndSpread(P_HBAR, P_HBAR, HBAR_HALF_STEP, 0.7e18, T + 300 - (t + 1), 0.1e18, 2);
        assertEq(usdc.balanceOf(alice), before + FPM.mulWad(p.payout, QuoteMath.bid(fair, spread, 0.95e18)));
        _assertSolvent();
    }

    function test_houseSteepensTheSkewPerAssetInsideItsBounds() public {
        assertEq(book.houseSkew(BTC), 0.05e18, "starts at the base");
        vm.startPrank(house);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setSkew(BTC, 0.05e18 - 1e12);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setSkew(BTC, 0.1e18 + 1e12);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setSkew(BTC, 0.06e18 + 1); // not a whole millionth: a request couldn't keep it exactly
        vm.expectRevert(RoundBook.BadSeries.selector);
        book.setSkew(3, 0.06e18);
        book.setSkew(BTC, 0.1e18);
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(RoundBook.NotHouse.selector);
        book.setSkew(ETH, 0.1e18);

        // The same $1 Up entry as test_next_skewChargesTheSideThatCostsTheHouse, at twice the ceiling: twice the
        // premium on Up and twice the discount on Down; ETH keeps the base.
        _enter(alice, BTC, 300, true, 1e6);
        _enter(alice, ETH, 300, true, 1e6);
        assertEq(book.quoteNext(BTC, 300, true), 0.525e18 + 2 * 22_619_025e9);
        assertEq(book.quoteNext(BTC, 300, false), 0.525e18 - 2 * 11_309_512_500_000_000);
        assertEq(book.quoteNext(ETH, 300, true), 0.525e18 + 22_619_025e9, "only that asset");
        _assertSolvent();
    }

    function test_live_aSkewChangeAfterARequestLeavesItsFillAlone() public {
        _openLive(T);
        // A first Up fill leaves the round exposed on Up, and a smaller second Up request (its stake is cash in the
        // round too) leaves it exposed still: so that request pays a skew premium.
        uint64 first = _request(alice, HBAR, 300, T, true, 1e6, 0.95e18);
        uint256 t = vm.getBlockTimestamp();
        book.fill(first, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        vm.warp(t + 3);
        uint256 snap = vm.snapshotState();

        uint64 id = _request(bob, HBAR, 300, T, true, MIN_STAKE, 0.95e18);
        t = vm.getBlockTimestamp();
        book.fill(id, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        uint256 atBase = book.positions(2).payout;

        vm.revertToState(snap);
        id = _request(bob, HBAR, 300, T, true, MIN_STAKE, 0.95e18);
        vm.prank(house);
        book.setSkew(HBAR, 0.1e18);
        book.fill(id, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        assertEq(book.positions(2).payout, atBase, "the request keeps the ceiling it landed with");

        vm.revertToState(snap);
        vm.prank(house);
        book.setSkew(HBAR, 0.1e18);
        id = _request(bob, HBAR, 300, T, true, MIN_STAKE, 0.95e18);
        book.fill(id, _proof(_feed(PAIR_HBAR, P_HBAR, (t + 1) * 1000)));
        assertLt(book.positions(2).payout, atBase, "a request after the change pays the steeper skew");
        _assertSolvent();
    }

    function test_aHouseHoldTakesNoNewRiskButStillPays() public {
        uint64 id = _enter(alice, BTC, 300, true, 1e6);
        vm.prank(house);
        vault.setHouseHold(true);
        vm.prank(bob);
        vm.expectRevert(HouseVault.HouseHolding.selector);
        book.enter(ETH, 300, T, true, 1e6, 0);
        _recordAllFinal(T);
        _recordAllFinal(T + 300);
        book.payRound(_roundIdx(BTC, 300, T), 10);
        assertEq(uint8(_status(id)), uint8(RoundBook.PositionStatus.Paid));
    }

    function test_houseSettingsStayInsideTheirBounds() public {
        vm.startPrank(house);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setSigma(BTC, 2_999);
        vm.expectRevert(RoundBook.OutOfBounds.selector);
        book.setTilt(HBAR, 300, 0.03e18 + 1);
        book.setTilt(HBAR, 300, 0.02e18);
        vm.stopPrank();
        assertEq(book.quoteNext(HBAR, 300, true), 0.545e18);
        assertEq(book.quoteNext(HBAR, 300, false), 0.505e18);
        vm.prank(alice);
        vm.expectRevert(RoundBook.NotHouse.selector);
        book.setSigma(BTC, 5_000);
        vm.prank(house);
        vm.expectRevert(RoundBook.NotOwner.selector);
        book.setHouse(alice);
    }
}
