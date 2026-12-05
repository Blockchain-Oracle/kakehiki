// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {HouseVault} from "../src/HouseVault.sol";
import {KakehikiTest} from "./Base.t.sol";

/// @dev The app's copy of the market rules (packages/core/src/market.ts) is the contracts' own, through
/// config/market.json, which packages/core/scripts/contracts-config.ts writes; and the tests run on the caps and half
/// steps the deploy script sets from that same file.
contract ConstantsTest is KakehikiTest {
    string internal json;

    function setUp() public override {
        super.setUp();
        json = vm.readFile(string.concat(vm.projectRoot(), "/config/market.json"));
    }

    function _is(string memory key, uint256 value) internal view {
        assertEq(vm.parseJsonUint(json, key), value, key);
    }

    function test_theBookRulesMatch() public view {
        _is(".book.NEXT_CLOSE_BEFORE_S", book.NEXT_CLOSE_BEFORE_S());
        _is(".book.LIVE_CLOSE_BEFORE_S", book.LIVE_CLOSE_BEFORE_S());
        _is(".book.FILL_FROM_S", book.FILL_FROM_S());
        _is(".book.FILL_UNTIL_S", book.FILL_UNTIL_S());
        _is(".book.REQUEST_TTL_S", book.REQUEST_TTL_S());
        _is(".book.FLOOR_PRICE", book.FLOOR_PRICE());
        _is(".book.CEILING_PRICE", book.CEILING_PRICE());
        _is(".book.BASE_SPREAD", book.BASE_SPREAD());
        _is(".book.MAX_SPREAD", book.MAX_SPREAD());
        _is(".book.BASE_SKEW", book.BASE_SKEW());
        _is(".book.MAX_SKEW", book.MAX_SKEW());
        _is(".book.LAG_S", book.LAG_S());
        _is(".book.MIN_SIGMA_BPS", book.MIN_SIGMA_BPS());
        _is(".book.MAX_SIGMA_BPS", book.MAX_SIGMA_BPS());
        _is(".book.MAX_TILT", book.MAX_TILT());
        _is(".book.MAX_HALF_STEP_BPS", book.MAX_HALF_STEP_BPS());
        _is(".book.VOID_AFTER_S", book.VOID_AFTER_S());
    }

    function test_thePriceRulesMatch() public view {
        _is(".gate.GRID_S", gate.GRID_S());
        _is(".gate.WINDOW_MS", gate.WINDOW_MS());
        _is(".gate.SUBMIT_UNTIL_S", gate.SUBMIT_UNTIL_S());
        _is(".gate.FINAL_AFTER_S", gate.FINAL_AFTER_S());
        _is(".gate.LOST_AFTER_S", gate.LOST_AFTER_S());
        _is(".gate.SETTLEMENT_BAND_BPS", gate.SETTLEMENT_BAND_BPS());
        _is(".gate.SETTLEMENT_BAND_MAX_AGE_S", gate.SETTLEMENT_BAND_MAX_AGE_S());
        _is(".gate.QUOTE_BAND_BPS", gate.QUOTE_BAND_BPS());
        _is(".gate.QUOTE_BAND_MAX_AGE_S", gate.QUOTE_BAND_MAX_AGE_S());
    }

    function test_theVaultBoundsAndBreakersMatch() public view {
        _is(".vault.MAX_PER_TRADE_BPS", vault.MAX_PER_TRADE_BPS());
        _is(".vault.MAX_PER_POSITION_BPS", vault.MAX_PER_POSITION_BPS());
        _is(".vault.MAX_PER_SIDE_BPS", vault.MAX_PER_SIDE_BPS());
        _is(".vault.MAX_OPEN_RISK_BPS", vault.MAX_OPEN_RISK_BPS());
        _is(".vault.MIN_MIN_STAKE", vault.MIN_MIN_STAKE());
        _is(".vault.MAX_MIN_STAKE", vault.MAX_MIN_STAKE());
        _is(".vault.MAX_FEE_BPS", vault.MAX_FEE_BPS());
        _is(".vault.MAX_FEE_PER_ROUND", vault.MAX_FEE_PER_ROUND());
        _is(".vault.DRAWDOWN_24H_BPS", vault.DRAWDOWN_24H_BPS());
        _is(".vault.FLOOR_OF_PRINCIPAL_BPS", vault.FLOOR_OF_PRINCIPAL_BPS());
    }

    function test_theTestsRunOnWhatTheDeploySets() public view {
        HouseVault.Caps memory c = _caps();
        _is(".deploy.caps.perTradeBps", c.perTradeBps);
        _is(".deploy.caps.perPositionBps", c.perPositionBps);
        _is(".deploy.caps.perSideBps", c.perSideBps);
        _is(".deploy.caps.openRiskBps", c.openRiskBps);
        _is(".deploy.caps.minStake", c.minStake);
        _is(".deploy.caps.feeBps", c.feeBps);
        _is(".deploy.caps.feePerRoundCap", c.feePerRoundCap);
        for (uint8 a; a < 3; ++a) {
            string memory at = string.concat("[", vm.toString(a), "]");
            _is(string.concat(".deploy.pairs", at), book.pairOf(a));
            _is(string.concat(".deploy.halfSteps", at), book.halfStep(a));
        }
    }
}
