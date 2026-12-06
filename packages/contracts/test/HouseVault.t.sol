// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {HouseVault} from "../src/HouseVault.sol";
import {KakehikiTest} from "./Base.t.sol";

/// @dev The vault on its own, with the test acting as the book where a case needs a raw change (D33, D41).
contract HouseVaultTest is KakehikiTest {
    uint8 internal constant NO_NEW_RISK = type(uint8).max;

    function _delta(int256 reserved_, int256 atStake_, int256 openRisk_, int256 escrowed_, uint256 owedAdded)
        internal
        pure
        returns (HouseVault.Delta memory)
    {
        return HouseVault.Delta(reserved_, atStake_, openRisk_, escrowed_, owedAdded);
    }

    function test_capsComeFromNav() public view {
        (uint256 perTrade, uint256 perPosition, uint256 perSide, uint256 openRiskCap, uint256 minStake) = vault.limits();
        assertEq(perTrade, PER_TRADE);
        assertEq(perPosition, PER_POSITION);
        assertEq(perSide, PER_SIDE);
        assertEq(openRiskCap, OPEN_RISK_CAP);
        assertEq(minStake, MIN_STAKE);
        assertEq(vault.openRiskRoom(), OPEN_RISK_CAP);
        assertEq(vault.nav(), SEED);
        assertEq(vault.free(), SEED);
    }

    function test_capsStayInsideTheHardBounds() public {
        HouseVault.Caps memory c = _caps();
        c.perTradeBps = 501;
        vm.prank(owner);
        vm.expectRevert(HouseVault.OutOfBounds.selector);
        vault.setCaps(c);
        c = _caps();
        c.minStake = 99_999;
        vm.prank(owner);
        vm.expectRevert(HouseVault.OutOfBounds.selector);
        vault.setCaps(c);
        c = _caps();
        c.feePerRoundCap = 500_001;
        vm.prank(owner);
        vm.expectRevert(HouseVault.OutOfBounds.selector);
        vault.setCaps(c);
        vm.expectRevert(HouseVault.NotOwner.selector);
        vault.setCaps(_caps());
    }

    function test_onlyTheBookMovesMoney() public {
        vm.startPrank(alice);
        vm.expectRevert(HouseVault.NotBook.selector);
        vault.pull(alice, 1);
        vm.expectRevert(HouseVault.NotBook.selector);
        vault.commit(_delta(0, 0, 0, 0, 0), NO_NEW_RISK);
        vm.expectRevert(HouseVault.NotBook.selector);
        vault.pay(alice, 1, false, 0);
        vm.expectRevert(HouseVault.NotBook.selector);
        vault.payHouseFee(1);
        vm.stopPrank();
        vm.prank(owner);
        vm.expectRevert(HouseVault.BookAlreadySet.selector);
        vault.setBook(alice);
    }

    function test_withdrawTakesOnlyFreeCapital() public {
        vm.prank(address(book));
        vault.commit(_delta(30e6, 0, 0, 0, 0), NO_NEW_RISK);
        assertEq(vault.free(), 20e6);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(HouseVault.OverFree.selector, 20e6 + 1, 20e6));
        vault.withdraw(owner, 20e6 + 1);
        vm.prank(owner);
        vault.withdraw(owner, 20e6);
        assertEq(usdc.balanceOf(owner), 20e6);
        assertEq(vault.principal(), 30e6);
        _assertSolvent();
    }

    function test_noChangeMayLeaveTheVaultInsolvent() public {
        vm.prank(address(book));
        vm.expectRevert(abi.encodeWithSelector(HouseVault.Insolvent.selector, SEED, SEED + 1));
        vault.commit(_delta(int256(SEED) + 1, 0, 0, 0, 0), NO_NEW_RISK);
    }

    function test_drawdownBreakerStopsNewRiskOnly() public {
        vm.startPrank(address(book));
        // A first new-risk change sets today's anchor at the full NAV.
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
        // NAV falls 20% and a bit: new risk stops.
        vault.commit(_delta(0, 10e6 + 1, 0, 0, 0), NO_NEW_RISK);
        vm.expectRevert(abi.encodeWithSelector(HouseVault.HouseDown.selector, 40e6 - 1, 40e6));
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
        // Changes that add no risk, and payments, still go through.
        vault.commit(_delta(0, -1, 0, 0, 0), NO_NEW_RISK);
        assertEq(vault.pay(alice, 1e6, false, 1), int64(22));
        vm.stopPrank();
    }

    function test_principalFloorHoldsAcrossDays() public {
        vm.startPrank(address(book));
        vault.commit(_delta(0, 9e6, 0, 0, 0), BTC);
        // The next day the anchor rolls to the lower NAV, but 70% of principal still binds.
        vm.warp(vm.getBlockTimestamp() + 1 days);
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
        vault.commit(_delta(0, 6e6 + 1, 0, 0, 0), NO_NEW_RISK);
        vm.expectRevert(abi.encodeWithSelector(HouseVault.HouseDown.selector, 35e6 - 1, 35e6));
        vault.commit(_delta(0, 0, 0, 0, 0), ETH);
        vm.stopPrank();
    }

    function test_openRiskCap() public {
        vm.prank(address(book));
        vm.expectRevert(abi.encodeWithSelector(HouseVault.HouseAtLimit.selector, OPEN_RISK_CAP + 1, OPEN_RISK_CAP));
        vault.commit(_delta(0, 0, int256(OPEN_RISK_CAP) + 1, 0, 0), HBAR);
    }

    function test_pauseIsPerAssetOrGlobalAndGuardianOnly() public {
        vm.prank(alice);
        vm.expectRevert(HouseVault.NotGuardian.selector);
        vault.setPaused(BTC, false, true);
        vm.prank(guardian);
        vault.setPaused(BTC, false, true);
        vm.startPrank(address(book));
        vm.expectRevert(HouseVault.MarketsPaused.selector);
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
        vault.commit(_delta(0, 0, 0, 0, 0), ETH);
        vm.stopPrank();
        vm.prank(owner);
        vault.setPaused(0, true, true);
        vm.prank(address(book));
        vm.expectRevert(HouseVault.MarketsPaused.selector);
        vault.commit(_delta(0, 0, 0, 0, 0), ETH);
    }

    function test_houseHoldStopsNewRiskApartFromTheGuardiansPause() public {
        vm.prank(alice);
        vm.expectRevert(HouseVault.NotHouse.selector);
        vault.setHouseHold(true);
        vm.prank(house);
        vm.expectRevert(HouseVault.NotGuardian.selector);
        vault.setPaused(0, true, false);
        vm.prank(house);
        vault.setHouseHold(true);
        vm.prank(address(book));
        vm.expectRevert(HouseVault.HouseHolding.selector);
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
        // Each stop is its own: the House lifting its hold leaves the guardian's pause in place.
        vm.prank(guardian);
        vault.setPaused(0, true, true);
        vm.prank(house);
        vault.setHouseHold(false);
        vm.prank(address(book));
        vm.expectRevert(HouseVault.MarketsPaused.selector);
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
        vm.prank(guardian);
        vault.setPaused(0, true, false);
        // The owner can clear a hold a House left behind.
        vm.prank(house);
        vault.setHouseHold(true);
        vm.prank(owner);
        vault.setHouseHold(false);
        vm.prank(address(book));
        vault.commit(_delta(0, 0, 0, 0, 0), BTC);
    }

    function test_aFailedPaymentBecomesClaimableWithItsCode() public {
        usdc.setUnassociated(alice, true);
        vm.prank(address(book));
        vm.expectEmit(address(vault));
        emit HouseVault.Claimable(alice, 1e6, 3, 184);
        int64 code = vault.pay(alice, 1e6, false, 3);
        assertEq(code, int64(184));
        assertEq(vault.claimable(alice), 1e6);
        assertEq(vault.owed(), 1e6, "free money paid late is owed");
        assertEq(vault.cash(), SEED);
        _assertSolvent();

        // Someone else has nothing to claim; a claim that fails keeps the balance; a named address gets it.
        vm.prank(bob);
        vm.expectRevert(HouseVault.NothingToClaim.selector);
        vault.claim(bob);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(HouseVault.ClaimFailed.selector, int64(184)));
        vault.claim(alice);
        assertEq(vault.claimable(alice), 1e6);
        vm.prank(alice);
        vault.claim(carol);
        assertEq(usdc.balanceOf(carol), 100e6 + 1e6);
        assertEq(vault.claimable(alice), 0);
        assertEq(vault.owed(), 0);
        _assertSolvent();
    }

    function test_houseFeeIsAShareOfSurplusCappedPerRoundAndByFreeCapital() public {
        vm.startPrank(address(book));
        assertEq(vault.payHouseFee(1e6), 100_000);
        assertEq(vault.payHouseFee(5e6), FEE_CAP);
        assertEq(vault.payHouseFee(0), 0);
        vault.commit(_delta(int256(vault.cash()) - 50_000, 0, 0, 0, 0), NO_NEW_RISK);
        assertEq(vault.payHouseFee(5e6), 50_000, "never more than free capital");
        vm.stopPrank();
        assertEq(usdc.balanceOf(house), 100_000 + FEE_CAP + 50_000);
        _assertSolvent();
    }

    function test_noHouseNoFee() public {
        vm.prank(owner);
        vault.setRoles(guardian, address(0));
        vm.prank(address(book));
        assertEq(vault.payHouseFee(1e6), 0);
    }
}
