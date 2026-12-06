// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {AgentPolicy} from "../src/AgentPolicy.sol";
import {KakehikiTest} from "./Base.t.sol";

/// @dev An agent's limits for its owner (D42), with the test acting as the book.
contract AgentPolicyTest is KakehikiTest {
    /// @dev Bit i: asset i (BTC, ETH, HBAR). Bit 0: five minutes, bit 1: fifteen.
    uint8 internal constant ALL_ASSETS = 7;
    uint8 internal constant BOTH_CADENCES = 3;
    uint8 internal constant BTC_ONLY = 1;
    uint8 internal constant FIVE_MINUTES_ONLY = 1;

    function _today() internal view returns (uint16) {
        return uint16(vm.getBlockTimestamp() / 1 days);
    }

    function _allow(uint64 perTrade, uint64 perDay, uint8 assets, uint8 cadences, uint16 expiresDay) internal {
        vm.prank(alice);
        policy.set(agent, perTrade, perDay, assets, cadences, expiresDay);
    }

    function _use(uint8 asset, uint256 cadence, uint256 amount) internal {
        vm.prank(address(book));
        policy.use(alice, agent, asset, cadence, amount);
    }

    function test_usesTheDaysBudgetWithinEveryLimit() public {
        _allow(1e6, 1.5e6, ALL_ASSETS, BOTH_CADENCES, 0);
        _use(BTC, 300, 1e6);
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentOverPerDay.selector, 1e6, 0.5e6));
        _use(ETH, 900, 1e6);
        _use(ETH, 900, 0.5e6);
        (,, uint64 spent,,,,) = policy.policies(alice, agent);
        assertEq(spent, 1.5e6);
        // A new UTC day starts a new budget.
        vm.warp(vm.getBlockTimestamp() + 1 days);
        _use(HBAR, 300, 1e6);
    }

    function test_refusesEveryOutOfPolicyCall() public {
        vm.expectRevert(AgentPolicy.AgentNotAllowed.selector);
        _use(BTC, 300, 1e6);
        _allow(1e6, 5e6, BTC_ONLY, FIVE_MINUTES_ONLY, 0);
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentOverPerTrade.selector, 1e6 + 1, 1e6));
        _use(BTC, 300, 1e6 + 1);
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentWrongAsset.selector, ETH));
        _use(ETH, 300, 1e6);
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentWrongCadence.selector, 900));
        _use(BTC, 900, 1e6);
        _allow(1e6, 5e6, ALL_ASSETS, BOTH_CADENCES, _today() - 1);
        vm.expectRevert(AgentPolicy.AgentExpired.selector);
        _use(BTC, 300, 1e6);
        assertFalse(policy.isActive(alice, agent));
    }

    function test_onlyTheOwnerRevokesAndOnlyTheBookSpends() public {
        _allow(1e6, 5e6, ALL_ASSETS, BOTH_CADENCES, _today());
        assertTrue(policy.isActive(alice, agent));
        // Another account revoking touches only its own (empty) policy.
        vm.prank(bob);
        policy.revoke(agent);
        assertTrue(policy.isActive(alice, agent));
        vm.prank(agent);
        vm.expectRevert(AgentPolicy.NotBook.selector);
        policy.use(alice, agent, BTC, 300, 1e6);
        vm.prank(alice);
        policy.revoke(agent);
        assertFalse(policy.isActive(alice, agent));
        vm.expectRevert(AgentPolicy.AgentNotAllowed.selector);
        _use(BTC, 300, 1e6);
    }

    function test_givesBackOnlyTheSameDayAndNeverBelowZero() public {
        _allow(1e6, 2e6, ALL_ASSETS, BOTH_CADENCES, 0);
        _use(BTC, 300, 1e6);
        vm.prank(address(book));
        policy.giveBack(alice, agent, 0.4e6, vm.getBlockTimestamp());
        (,, uint64 spent,,,,) = policy.policies(alice, agent);
        assertEq(spent, 0.6e6);
        vm.prank(address(book));
        policy.giveBack(alice, agent, 5e6, vm.getBlockTimestamp());
        (,, spent,,,,) = policy.policies(alice, agent);
        assertEq(spent, 0);
        uint256 usedAt = vm.getBlockTimestamp();
        _use(BTC, 300, 1e6);
        vm.warp(vm.getBlockTimestamp() + 1 days);
        vm.prank(address(book));
        policy.giveBack(alice, agent, 1e6, usedAt);
        // Yesterday's refund adds nothing to today: today allows exactly the day's limit.
        _use(BTC, 300, 1e6);
        _use(BTC, 300, 1e6);
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentOverPerDay.selector, 1, 0));
        _use(BTC, 300, 1);
    }

    /// @dev A request made just before midnight and refunded just after (its 20 s life crosses the day) must not lower the
    /// new day's spending, or the agent could spend more than its daily limit.
    function test_aRefundAcrossMidnightNeverLowersTheNewDaysSpending() public {
        _allow(1e6, 1e6, ALL_ASSETS, BOTH_CADENCES, 0);
        uint256 midnight = (vm.getBlockTimestamp() / 1 days + 1) * 1 days;
        vm.warp(midnight - 10);
        uint256 lastNight = vm.getBlockTimestamp();
        _use(BTC, 300, 1e6);
        vm.warp(midnight + 5);
        _use(ETH, 300, 1e6);
        // Yesterday's request expires now: its stake goes back to yesterday, which is no longer kept.
        vm.prank(address(book));
        policy.giveBack(alice, agent, 1e6, lastNight);
        (,, uint64 spent,,,,) = policy.policies(alice, agent);
        assertEq(spent, 1e6, "today's spending is untouched");
        vm.expectRevert(abi.encodeWithSelector(AgentPolicy.AgentOverPerDay.selector, 1e6, 0));
        _use(HBAR, 300, 1e6);
    }
}
