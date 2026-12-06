// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {Id, IMorpho, Market, MarketParams} from "morpho-blue/interfaces/IMorpho.sol";
import {MarketParamsLib} from "morpho-blue/libraries/MarketParamsLib.sol";
import {MorphoBalancesLib} from "morpho-blue/libraries/periphery/MorphoBalancesLib.sol";
import {MorphoLib} from "morpho-blue/libraries/periphery/MorphoLib.sol";
import {MorphoGuardian} from "../src/MorphoGuardian.sol";
import {MockHts} from "./mocks/MockHts.sol";
import {MockUsdc} from "./mocks/MockUsdc.sol";

/// @dev Morpho's oracle, settable: the value of one collateral unit in loan units, scaled by 1e36.
contract MockMorphoOracle {
    uint256 public price;

    function set(uint256 p) external {
        price = p;
    }
}

/// @dev A zero-interest rate model, so health moves only with the price.
contract ZeroIrm {
    function borrowRate(MarketParams memory, Market memory) external pure returns (uint256) {
        return 0;
    }

    function borrowRateView(MarketParams memory, Market memory) external pure returns (uint256) {
        return 0;
    }
}

/// @dev The guardian on Morpho Blue v1.0.0 itself (deployed from its artifact), with mock USDC and WHBAR (both
/// 6-decimal mocks here: the oracle's scale is what matters) and an oracle the test moves. HBAR starts at $0.05.
contract MorphoGuardianTest is Test {
    using MarketParamsLib for MarketParams;
    using MorphoLib for IMorpho;
    using MorphoBalancesLib for IMorpho;

    uint256 internal constant LLTV = 0.77e18;
    uint256 internal constant PRICE = 0.05e36; // $0.05 per collateral unit, both tokens 6 decimals

    IMorpho internal morpho;
    MockUsdc internal usdc;
    MockUsdc internal whbar;
    MockMorphoOracle internal oracle;
    MarketParams internal params;
    MorphoGuardian internal guardian;

    address internal lender = makeAddr("lender");
    address internal owner = makeAddr("owner");
    address internal agent = makeAddr("agent");
    address internal stranger = makeAddr("stranger");

    function setUp() public {
        vm.etch(address(0x167), address(new MockHts()).code);
        morpho = IMorpho(deployCode("Morpho.sol:Morpho", abi.encode(address(this))));
        usdc = new MockUsdc();
        whbar = new MockUsdc();
        oracle = new MockMorphoOracle();
        oracle.set(PRICE);
        address irm = address(new ZeroIrm());
        morpho.enableIrm(irm);
        morpho.enableLltv(LLTV);
        params = MarketParams({
            loanToken: address(usdc), collateralToken: address(whbar), oracle: address(oracle), irm: irm, lltv: LLTV
        });
        morpho.createMarket(params);
        guardian = new MorphoGuardian(morpho, params);
        guardian.prepare(type(uint64).max);

        usdc.mint(lender, 1_000e6);
        vm.startPrank(lender);
        usdc.approve(address(morpho), type(uint256).max);
        morpho.supply(params, 1_000e6, 0, lender, "");
        vm.stopPrank();

        // The owner supplies 1,000 HBAR ($50) and borrows $25: health = 50 × 0.77 / 25 = 1.54.
        whbar.mint(owner, 2_000e6);
        usdc.mint(owner, 100e6);
        vm.startPrank(owner);
        whbar.approve(address(morpho), type(uint256).max);
        morpho.supplyCollateral(params, 1_000e6, owner, "");
        morpho.borrow(params, 25e6, 0, owner, owner);
        usdc.approve(address(guardian), 10e6);
        whbar.approve(address(guardian), 1_000e6);
        guardian.guard(agent, 5e6, 10e6, 12_500, 15_000, 0);
        vm.stopPrank();
    }

    function _health() internal view returns (uint256 h) {
        (h,,,) = guardian.health(owner);
    }

    function test_healthMatchesMorpho() public view {
        assertEq(_health(), 15_400);
    }

    function test_refusesWhileHealthy() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(MorphoGuardian.HealthyEnough.selector, 15_400, 12_500));
        guardian.repayFor(owner, 5e6, 1);
    }

    function test_onlyTheAgent() public {
        oracle.set(PRICE * 80 / 100);
        vm.prank(stranger);
        vm.expectRevert(MorphoGuardian.NotAgent.selector);
        guardian.repayFor(owner, 5e6, 1);
    }

    function test_repaysToTheTargetAndNoMore() public {
        // HBAR −20%: health 1.232, under the 1.25 trigger. Reaching 1.50 needs 25 − 40 × 0.77 / 1.5 = $4.4667.
        oracle.set(PRICE * 80 / 100);
        assertEq(_health(), 12_320);
        vm.prank(agent);
        uint256 repaid = guardian.repayFor(owner, 5e6, 7);
        assertEq(repaid, 4_466_667);
        assertEq(usdc.balanceOf(owner), 125e6 - repaid); // 100 of its own plus the 25 it borrowed
        assertApproxEqAbs(_health(), 15_000, 1);
        MorphoGuardian.Guard memory g = guardian.guardOf(owner);
        assertEq(g.budgetLeftUsd, 10e6 - repaid);
        assertEq(g.spentUsd, repaid);
        assertEq(g.actions, 1);
        assertEq(usdc.balanceOf(address(guardian)), 0);
    }

    function test_perActionCapLeavesItShort() public {
        // HBAR −35%: health 1.001. The target needs $8.31; one action may spend $5.
        oracle.set(PRICE * 65 / 100);
        vm.prank(agent);
        uint256 repaid = guardian.repayFor(owner, 100e6, 8);
        assertEq(repaid, 5e6);
        assertLt(_health(), 15_000);
        assertGt(_health(), 12_500);
    }

    function test_budgetRunsOut() public {
        oracle.set(PRICE * 60 / 100);
        vm.startPrank(agent);
        guardian.repayFor(owner, 100e6, 1);
        oracle.set(PRICE * 45 / 100);
        uint256 second = guardian.repayFor(owner, 100e6, 2);
        assertEq(second, 5e6);
        oracle.set(PRICE * 30 / 100);
        vm.expectRevert(MorphoGuardian.NothingToDo.selector);
        guardian.repayFor(owner, 100e6, 3);
        vm.stopPrank();
    }

    function test_topsUpCollateralToTheTarget() public {
        oracle.set(PRICE * 80 / 100);
        vm.prank(agent);
        uint256 added = guardian.topUpFor(owner, 1_000e6, 9);
        // Collateral for 1.50 at $0.04: 25 × 1.5 ÷ (0.04 × 0.77) = 1,217.53 HBAR, so ≈ 217.53 more ($8.70), capped at $5.
        assertEq(added, 125e6);
        assertEq(morpho.collateral(params.id(), owner), 1_125e6);
        assertEq(guardian.guardOf(owner).spentUsd, 5e6);
    }

    function test_guardEnds() public {
        vm.prank(owner);
        guardian.guard(agent, 5e6, 10e6, 12_500, 15_000, block.timestamp + 1 hours);
        skip(2 hours);
        oracle.set(PRICE * 80 / 100);
        vm.prank(agent);
        vm.expectRevert(MorphoGuardian.GuardEnded.selector);
        guardian.repayFor(owner, 5e6, 1);
    }

    function test_revokeStopsTheAgent() public {
        vm.prank(owner);
        guardian.revoke();
        oracle.set(PRICE * 80 / 100);
        vm.prank(agent);
        vm.expectRevert(MorphoGuardian.NotAgent.selector);
        guardian.repayFor(owner, 5e6, 1);
    }

    function test_badTermsRefused() public {
        vm.startPrank(owner);
        vm.expectRevert(MorphoGuardian.BadGuard.selector);
        guardian.guard(agent, 5e6, 10e6, 9_000, 15_000, 0); // trigger under 1.0
        vm.expectRevert(MorphoGuardian.BadGuard.selector);
        guardian.guard(agent, 5e6, 10e6, 15_000, 15_000, 0); // target not above trigger
        vm.expectRevert(MorphoGuardian.BadGuard.selector);
        guardian.guard(agent, 5e6, 4e6, 12_500, 15_000, 0); // budget under one action
        vm.stopPrank();
    }

    function test_unguardedPositionIsLiquidatedByAnyone() public {
        // Morpho's own rule, guard or not: under 1.0 a third account repays and seizes collateral at the incentive.
        vm.prank(owner);
        guardian.revoke();
        oracle.set(PRICE * 60 / 100);
        assertLt(_health(), 10_000);
        usdc.mint(stranger, 50e6);
        vm.startPrank(stranger);
        usdc.approve(address(morpho), type(uint256).max);
        (uint256 seized, uint256 repaidAssets) = morpho.liquidate(params, owner, 200e6, 0, "");
        vm.stopPrank();
        assertEq(seized, 200e6);
        assertGt(repaidAssets, 0);
        assertEq(whbar.balanceOf(stranger), 200e6);
    }
}
