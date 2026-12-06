// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {DcaScheduler} from "../src/DcaScheduler.sol";
import {OrderVault} from "../src/OrderVault.sol";
import {IChainlinkFeed} from "../src/interfaces/IChainlinkFeed.sol";
import {ISaucerPool, ISaucerRouter, SwapDesk} from "../src/libraries/SwapDesk.sol";
import {MockChainlink} from "./mocks/MockChainlink.sol";
import {MockHts} from "./mocks/MockHts.sol";
import {MockSaucerPool, MockSaucerRouter, MockScheduleService} from "./mocks/MockSaucer.sol";
import {MockUsdc} from "./mocks/MockUsdc.sol";

/// @dev Smart DCA and the order vault on mocks of SaucerSwap, Chainlink, USDC, HTS and the Schedule Service. HBAR is
/// $0.05 on every source unless a test moves one.
contract SwapJobsTest is Test {
    uint256 internal constant T = 1_800_000_000;
    uint256 internal constant PRICE = 5_000_000; // $0.05, E8
    address internal constant WHBAR = address(0x3AD2); // below any deployed mock: WHBAR is token0, as on testnet
    uint256 internal constant GAS_PRICE = 100; // tinybars per gas reserved
    uint256 internal constant BACKSTOP_GAS = 3_000_000;

    MockUsdc internal usdc;
    MockChainlink internal feed;
    MockSaucerPool internal pool;
    MockSaucerRouter internal router;
    MockScheduleService internal hss;
    DcaScheduler internal dca;
    OrderVault internal vault;

    address internal owner = makeAddr("owner");
    address internal agent = makeAddr("agent");
    address internal keeper = makeAddr("keeper");

    function setUp() public {
        vm.warp(T);
        vm.etch(address(0x167), address(new MockHts()).code);
        vm.etch(address(0x16b), address(new MockScheduleService()).code);
        hss = MockScheduleService(address(0x16b));
        usdc = new MockUsdc();
        feed = new MockChainlink(8);
        feed.set(int256(PRICE), T);
        pool = new MockSaucerPool();
        _poolAt(PRICE);
        router = new MockSaucerRouter(usdc, WHBAR);
        router.setPrice(PRICE, 30);
        vm.deal(address(router), 1_000_000e8);
        SwapDesk.Venue memory venue = SwapDesk.Venue({
            router: ISaucerRouter(address(router)),
            pool: ISaucerPool(address(pool)),
            usdc: address(usdc),
            whbar: WHBAR,
            poolFee: 1500,
            feed: IChainlinkFeed(address(feed)),
            maxAge: 3600,
            maxGapBps: 200,
            maxSlippageBps: 100
        });
        dca = new DcaScheduler(venue, GAS_PRICE);
        dca.prepare(type(uint64).max);
        vault = new OrderVault(venue, 6_000_000, GAS_PRICE, 900);
        vault.prepare(type(uint64).max);
        usdc.mint(owner, 1_000e6);
        vm.deal(owner, 10_000e8);
    }

    function _poolAt(uint256 priceE8) internal {
        // WHBAR is token0: the raw price is USDC base units per tinybar = priceE8 / 1e10.
        pool.setSqrtPrice(uint160(FPM.sqrt(FPM.fullMulDiv(priceE8, 1 << 192, 1e10))));
    }

    // ── Prices ─────────────────────────────────────────────────────────────────────────────────────────────

    function test_pool_price_reads_both_orientations() public {
        assertApproxEqRel(dca.poolPriceE8(), PRICE, 1e12);
        // With USDC as token0 (mainnet), the raw price is tinybars per USDC base unit: 1e10 / priceE8.
        MockSaucerPool flipped = new MockSaucerPool();
        flipped.setSqrtPrice(uint160(FPM.sqrt(FPM.fullMulDiv(1e10, 1 << 192, PRICE))));
        SwapDesk.Venue memory venue = SwapDesk.Venue({
            router: ISaucerRouter(address(router)),
            pool: ISaucerPool(address(flipped)),
            usdc: address(usdc),
            whbar: address(type(uint160).max),
            poolFee: 1500,
            feed: IChainlinkFeed(address(feed)),
            maxAge: 3600,
            maxGapBps: 200,
            maxSlippageBps: 100
        });
        DcaScheduler other = new DcaScheduler(venue, GAS_PRICE);
        assertFalse(other.WHBAR_IS_TOKEN0());
        assertApproxEqRel(other.poolPriceE8(), PRICE, 1e12);
    }

    // ── Smart DCA ──────────────────────────────────────────────────────────────────────────────────────────

    function _open() internal returns (uint256 planId) {
        vm.startPrank(owner);
        usdc.approve(address(dca), 100e6);
        planId = dca.open{value: 10 * BACKSTOP_GAS * GAS_PRICE}(
            agent, 5e6, 5_000, 20_000, 1 days, T + 60, 100e6, BACKSTOP_GAS
        );
        vm.stopPrank();
    }

    function test_dca_agent_buys_within_bounds_and_owner_gets_hbar() public {
        uint256 planId = _open();
        assertEq(hss.lastExpiry(), T + 60 + dca.GRACE());
        vm.warp(T + 60);
        uint256 before = owner.balance;
        vm.prank(agent);
        uint256 out = dca.buy(planId, 6.2e6, 0, 42);
        // $6.20 at $0.05 is 124 HBAR, less the mock pool's 0.3% cut.
        assertEq(out, 124e8 * 9970 / 10_000);
        assertEq(owner.balance - before, out);
        DcaScheduler.Plan memory p = dca.plans(planId);
        assertEq(p.budgetLeft, 100e6 - 6.2e6);
        assertEq(p.nextDue, T + 60 + 1 days);
        assertEq(p.buys, 1);
    }

    function test_dca_refuses_size_outside_bounds_early_or_by_others() public {
        uint256 planId = _open();
        vm.warp(T + 60);
        vm.startPrank(agent);
        vm.expectRevert(abi.encodeWithSelector(DcaScheduler.SizeOutOfBounds.selector, 2e6, 2.5e6, 10e6));
        dca.buy(planId, 2e6, 0, 1);
        vm.expectRevert(abi.encodeWithSelector(DcaScheduler.SizeOutOfBounds.selector, 11e6, 2.5e6, 10e6));
        dca.buy(planId, 11e6, 0, 1);
        dca.buy(planId, 5e6, 0, 1);
        vm.expectRevert(abi.encodeWithSelector(DcaScheduler.NotDue.selector, T + 60 + 1 days));
        dca.buy(planId, 5e6, 0, 2);
        vm.stopPrank();
        vm.warp(T + 60 + 1 days);
        vm.expectRevert(DcaScheduler.NotAgent.selector);
        dca.buy(planId, 5e6, 0, 3);
    }

    function test_dca_update_keeps_the_four_times_ceiling() public {
        uint256 planId = _open();
        vm.startPrank(owner);
        // 50,000 bps fits a uint16, so only the bound stops a 5x multiplier the plan's open would refuse.
        vm.expectRevert(DcaScheduler.BadPlan.selector);
        dca.update(planId, agent, 5e6, 5_000, 50_000, 100e6);
        dca.update(planId, agent, 5e6, 5_000, 40_000, 100e6);
        vm.stopPrank();
        assertEq(dca.plans(planId).maxMulBps, 40_000);
    }

    function test_dca_floor_and_gap_guard() public {
        uint256 planId = _open();
        vm.warp(T + 60);
        // The pool pays 3% under the oracle: below the 1% floor, so nothing is spent.
        router.setPrice(PRICE, 300);
        vm.prank(agent);
        vm.expectRevert(bytes("Too little received"));
        dca.buy(planId, 5e6, 0, 1);
        // The pool's price 5% off Chainlink's: held for safety.
        router.setPrice(PRICE, 30);
        _poolAt(PRICE * 105 / 100);
        vm.prank(agent);
        vm.expectRevert();
        dca.buy(planId, 5e6, 0, 1);
        assertEq(usdc.balanceOf(owner), 1_000e6);
    }

    function test_dca_skip_then_backstop_does_not_buy() public {
        uint256 planId = _open();
        vm.warp(T + 60);
        vm.prank(agent);
        dca.skip(planId, "above 7-day average", 7);
        vm.warp(T + 60 + dca.GRACE());
        uint256 before = usdc.balanceOf(owner);
        vm.prank(address(dca));
        dca.backstop{gas: BACKSTOP_GAS}(planId);
        assertEq(usdc.balanceOf(owner), before);
        assertEq(hss.lastExpiry(), T + 60 + 1 days + dca.GRACE());
    }

    function test_dca_backstop_buys_base_when_agent_missed() public {
        uint256 planId = _open();
        vm.warp(T + 60 + dca.GRACE());
        uint256 deposit = dca.plans(planId).gasDeposit;
        vm.prank(address(dca));
        dca.backstop{gas: BACKSTOP_GAS}(planId);
        DcaScheduler.Plan memory p = dca.plans(planId);
        assertEq(p.buys, 1);
        assertEq(p.spent, 5e6);
        assertEq(p.nextDue, T + 60 + 1 days);
        // The run's unused reservation came back; the next run's was taken.
        assertLt(p.gasDeposit, deposit);
        assertGt(p.gasDeposit, deposit - 2 * BACKSTOP_GAS * GAS_PRICE);
    }

    function test_dca_backstop_stops_when_allowance_revoked() public {
        uint256 planId = _open();
        vm.prank(owner);
        usdc.approve(address(dca), 0);
        vm.warp(T + 60 + dca.GRACE());
        vm.prank(address(dca));
        dca.backstop{gas: BACKSTOP_GAS}(planId);
        assertFalse(dca.plans(planId).active);
    }

    function test_dca_owner_stop_refunds_deposit_and_deletes_backstop() public {
        uint256 planId = _open();
        address schedule = dca.plans(planId).nextSchedule;
        uint256 before = owner.balance;
        vm.prank(owner);
        dca.stop(planId);
        assertTrue(hss.deleted(schedule));
        assertEq(owner.balance - before, 10 * BACKSTOP_GAS * GAS_PRICE);
        vm.prank(agent);
        vm.expectRevert(DcaScheduler.PlanNotActive.selector);
        dca.buy(planId, 5e6, 0, 1);
    }

    // ── Orders ─────────────────────────────────────────────────────────────────────────────────────────────

    function test_order_buy_fills_at_or_below_its_price() public {
        vm.startPrank(owner);
        usdc.approve(address(vault), 50e6);
        uint256 id = vault.placeBuy(owner, 4_800_000, 10e6, 0, 0);
        vm.stopPrank();
        assertEq(usdc.balanceOf(address(vault)), 10e6);
        // At $0.05 the pool is above the $0.048 limit.
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(OrderVault.NotAtPrice.selector, vault.poolPriceE8(), 4_800_000));
        vault.fill(id, type(uint256).max);
        // HBAR falls to $0.0475 everywhere: partial fill, then the rest.
        feed.set(4_750_000, T);
        _poolAt(4_750_000);
        router.setPrice(4_750_000, 30);
        uint256 before = owner.balance;
        vm.prank(keeper);
        vault.fill(id, 4e6);
        OrderVault.Order memory o = vault.orders(id);
        assertEq(o.filledIn, 4e6);
        assertEq(uint8(o.status), uint8(OrderVault.Status.Open));
        vm.prank(keeper);
        vault.fill(id, type(uint256).max);
        o = vault.orders(id);
        assertEq(uint8(o.status), uint8(OrderVault.Status.Filled));
        // At least the order's price: $10 at $0.048 is 208.33 HBAR.
        assertGe(owner.balance - before, FPM.fullMulDiv(10e6, 1e10, 4_800_000) - 2);
        assertEq(vault.openOrders().length, 0);
    }

    function test_order_agent_places_moves_and_owner_cancels() public {
        vm.startPrank(owner);
        usdc.approve(address(vault), 50e6);
        vault.grant(agent, 20e6, 0);
        vault.depositHbar{value: 300e8}();
        vm.stopPrank();
        vm.startPrank(agent);
        vm.expectRevert(abi.encodeWithSelector(OrderVault.OverAgentSize.selector, 25e6, 20e6));
        vault.placeBuy(owner, 4_600_000, 25e6, 0, 1);
        uint256 sell = vault.placeSell(owner, 5_500_000, 200e8, 0, 2);
        assertEq(vault.hbarCredit(owner), 100e8);
        uint256 moved = vault.move(sell, 5_400_000, 0, 3);
        vm.stopPrank();
        assertEq(uint8(vault.orders(sell).status), uint8(OrderVault.Status.Cancelled));
        assertEq(vault.orders(moved).limitE8, 5_400_000);
        assertEq(vault.orders(moved).amountIn, 200e8);
        uint256 before = owner.balance;
        vm.prank(owner);
        vault.cancel(moved, 0);
        assertEq(owner.balance - before, 200e8);
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(OrderVault.NotAllowed.selector);
        vault.placeBuy(owner, 4_600_000, 1e6, 0, 0);
    }

    function test_order_sell_fills_and_agent_cancel_returns_to_credit() public {
        vm.startPrank(owner);
        vault.grant(agent, 20e6, 0);
        vault.depositHbar{value: 300e8}();
        vm.stopPrank();
        vm.prank(agent);
        uint256 a = vault.placeSell(owner, 4_950_000, 100e8, 0, 1);
        vm.prank(agent);
        uint256 b = vault.placeSell(owner, 6_000_000, 100e8, 0, 2);
        vm.prank(keeper);
        vault.fill(a, type(uint256).max);
        // 100 HBAR at $0.05, less the cut: never under the order's $0.0495.
        assertGe(usdc.balanceOf(owner), 1_000e6 + 4.95e6);
        vm.prank(agent);
        vault.cancel(b, 3);
        assertEq(vault.hbarCredit(owner), 200e8);
    }

    function test_order_expired_cancel_by_anyone_and_sweep_fills() public {
        vm.startPrank(owner);
        usdc.approve(address(vault), 50e6);
        uint256 a = vault.placeBuy(owner, 5_100_000, 5e6, T + 3600, 0);
        uint256 b = vault.placeBuy(owner, 4_000_000, 5e6, T + 60, 0);
        vm.stopPrank();
        vault.fundSweep{value: 10 * 6_000_000 * GAS_PRICE}();
        assertEq(hss.lastExpiry(), T + 900);
        vm.warp(T + 900);
        vm.prank(address(vault));
        vault.sweep{gas: 6_000_000}();
        assertEq(uint8(vault.orders(a).status), uint8(OrderVault.Status.Filled));
        assertEq(uint8(vault.orders(b).status), uint8(OrderVault.Status.Open));
        vm.prank(keeper);
        vault.cancel(b, 0);
        assertEq(uint8(vault.orders(b).status), uint8(OrderVault.Status.Cancelled));
        assertEq(usdc.balanceOf(owner), 1_000e6 - 5e6);
    }
}
