// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {QuoteMath} from "../src/libraries/QuoteMath.sol";

/// @dev Exposes the library so reverts and values can be checked through calls.
contract QuoteMathHarness {
    function normCdf(int256 x) external pure returns (uint256) {
        return QuoteMath.normCdf(x);
    }

    function fairUp(uint256 spot, uint256 strike, uint256 halfStep, uint256 sigma, uint256 tau)
        external
        pure
        returns (uint256, int256)
    {
        return QuoteMath.fairUp(spot, strike, halfStep, sigma, tau);
    }

    function lagSpread(int256 d, uint256 base, uint256 lag, uint256 tau) external pure returns (uint256) {
        return QuoteMath.lagSpread(d, base, lag, tau);
    }
}

contract QuoteMathTest is Test {
    uint256 internal constant WAD = 1e18;
    /// Zelen & Severo's error bound, with room for fixed-point rounding.
    uint256 internal constant CDF_TOLERANCE = 1e11;
    /// Parity with quote.ts: the grid is written to 9 decimals.
    uint256 internal constant PARITY_TOLERANCE = 2e9;

    QuoteMathHarness internal harness = new QuoteMathHarness();

    /// Φ at known points (standard tables).
    function test_normCdfKnownValues() public view {
        assertApproxEqAbs(harness.normCdf(0), 0.5e18, CDF_TOLERANCE);
        assertApproxEqAbs(harness.normCdf(1e18), 841_344_746_068_542_900, CDF_TOLERANCE);
        assertApproxEqAbs(harness.normCdf(-1e18), 158_655_253_931_457_100, CDF_TOLERANCE);
        assertApproxEqAbs(harness.normCdf(1.96e18), 975_002_104_851_780_000, CDF_TOLERANCE);
        assertApproxEqAbs(harness.normCdf(-3e18), 1_349_898_031_630_094, CDF_TOLERANCE);
        assertEq(harness.normCdf(9e18), WAD);
        assertEq(harness.normCdf(-9e18), 0);
    }

    function testFuzz_normCdfSymmetricAndMonotone(int256 x) public view {
        x = bound(x, -8e18, 8e18);
        // Φ(x) + Φ(−x) = 1 by construction away from 0; at 0 the approximation itself is 5e-10 high.
        if (x != 0) assertApproxEqAbs(harness.normCdf(x) + harness.normCdf(-x), WAD, 2);
        if (x < 8e18) assertLe(harness.normCdf(x), harness.normCdf(x + 1e15));
    }

    /// At the price to beat the fair price is one half; worked examples from research/01 §6.3 (σ = 50%).
    function test_fairUpWorkedExamples() public view {
        uint256 strike = 51_385.76e18;
        (uint256 atStrike,) = harness.fairUp(strike, strike, 0, 0.5e18, 120);
        assertApproxEqAbs(atStrike, 0.5e18, CDF_TOLERANCE);
        (uint256 above120,) = harness.fairUp(strike * 10_005 / 10_000, strike, 0, 0.5e18, 120);
        assertApproxEqAbs(above120, 0.696e18, 0.001e18);
        (uint256 above30,) = harness.fairUp(strike * 10_005 / 10_000, strike, 0, 0.5e18, 30);
        assertApproxEqAbs(above30, 0.847e18, 0.001e18);
        (uint256 below240,) = harness.fairUp(strike * 9_995 / 10_000, strike, 0, 0.5e18, 240);
        assertApproxEqAbs(below240, 0.358e18, 0.001e18);
    }

    /// Up wins ties (D38): at the strike, HBAR's $0.00001 step is worth ≈ 2¢ to Up over 5 minutes at σ 70%;
    /// BTC's $0.0025 step is worth nothing visible.
    function test_tieCorrection() public view {
        (uint256 hbar,) = harness.fairUp(0.0466e18, 0.0466e18, 0.000005e18, 0.7e18, 300);
        assertApproxEqAbs(hbar, 0.5198e18, 0.0005e18);
        (uint256 btc,) = harness.fairUp(51_385.76e18, 51_385.76e18, 0.00125e18, 0.7e18, 300);
        assertApproxEqAbs(btc, 0.5e18, 1e13);
        // Closer to the end the tie weighs more: at 60 s left HBAR's Up is worth ≈ 4.4¢ over one half.
        (uint256 late,) = harness.fairUp(0.0466e18, 0.0466e18, 0.000005e18, 0.7e18, 60);
        assertApproxEqAbs(late, 0.5441e18, 0.001e18);
    }

    /// h(τ) at d = 0 with a 2 s lag: 2.5¢ + 3.3¢ at 300 s, 7.3¢ at 60 s (research/01 §6.3).
    function test_lagSpreadWorkedExamples() public view {
        assertApproxEqAbs(harness.lagSpread(0, 0.025e18, 2, 300), 0.025e18 + 0.0326e18, 0.0005e18);
        assertApproxEqAbs(harness.lagSpread(0, 0.025e18, 2, 60), 0.025e18 + 0.0728e18, 0.0005e18);
    }

    function test_skewPremiumAndDiscount() public pure {
        (uint256 premium, uint256 discount) = QuoteMath.skew(1e6, 0, 2e6, 0.05e18);
        assertEq(premium, 0.025e18);
        assertEq(discount, 0);
        (premium, discount) = QuoteMath.skew(0, 2e6, 2e6, 0.05e18);
        assertEq(premium, 0);
        assertEq(discount, 0.025e18);
        (premium,) = QuoteMath.skew(9e6, 0, 2e6, 0.05e18);
        assertEq(premium, 0.05e18);
    }

    function test_askAndBidClamp() public pure {
        assertEq(QuoteMath.ask(0.99e18, 0.03e18, 0, 0, 0.05e18, 0.95e18), 0.95e18);
        assertEq(QuoteMath.ask(0.001e18, 0.025e18, 0, 0, 0.05e18, 0.95e18), 0.05e18);
        assertEq(QuoteMath.ask(0.5e18, 0.025e18, 0, 0.0125e18, 0.05e18, 0.95e18), 0.5125e18);
        assertEq(QuoteMath.bid(0.02e18, 0.03e18, 0.95e18), 0);
        assertEq(QuoteMath.bid(0.6e18, 0.03e18, 0.95e18), 0.57e18);
    }

    /// The grid packages/core/scripts/quote-grid.ts writes from quote.ts: both copies of the math agree.
    function test_parityWithQuoteTs() public view {
        string memory json = vm.readFile(string.concat(vm.projectRoot(), "/test/fixtures/quote-grid.json"));
        uint256 lag = vm.parseJsonUint(json, ".lagSeconds");
        uint256 base = vm.parseJsonUint(json, ".baseSpread");
        uint256 count = abi.decode(vm.parseJson(json, ".cases[*].tau"), (uint256[])).length;
        assertGt(count, 0);
        for (uint256 i; i < count; ++i) {
            _checkCase(json, string.concat(".cases[", vm.toString(i), "]"), lag, base);
        }
    }

    function _checkCase(string memory json, string memory at, uint256 lag, uint256 base) internal view {
        uint256 tau = vm.parseJsonUint(json, string.concat(at, ".tau"));
        (uint256 fair, int256 d) = harness.fairUp(
            vm.parseJsonUint(json, string.concat(at, ".spot")),
            vm.parseJsonUint(json, string.concat(at, ".strike")),
            vm.parseJsonUint(json, string.concat(at, ".halfStep")),
            vm.parseJsonUint(json, string.concat(at, ".sigma")),
            tau
        );
        assertApproxEqAbs(fair, vm.parseJsonUint(json, string.concat(at, ".fair")), PARITY_TOLERANCE, at);
        assertApproxEqAbs(
            harness.lagSpread(d, base, lag, tau),
            vm.parseJsonUint(json, string.concat(at, ".spread")),
            PARITY_TOLERANCE,
            at
        );
    }
}
