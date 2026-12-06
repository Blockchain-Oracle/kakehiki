// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {SafeCastLib} from "solady/utils/SafeCastLib.sol";

/// @title QuoteMath
/// @notice The house's prices for Up and Down, in WAD (1e18 = $1 per share; a share pays $1 if its side wins).
/// The same formulas live in packages/core/src/quote.ts; test/QuoteMath.t.sol checks they agree on a grid.
/// Mechanism: context/10-build/research/01-market-mechanism.md §6.2–6.3.
/// - Live lane fair price of Up: Φ(ln(S/(K − h)) / (σ·√τ)), τ in years (a cash-or-nothing digital option, no
///   drift). Up wins ties and the oracle moves in steps, so the strike is lowered by half a step `h`: the
///   continuity correction that prices the tie (PLAN D38).
/// - Lag spread: h(τ) = base + φ(d)·√(L/τ), the edge a trader gains by knowing the price L seconds before the oracle.
/// - Skew: up to `maxSkew` on the side the house is already exposed to, and half the other side's skew as a
///   discount on an empty side (Speed Markets' rule, research/01 §1.1).
library QuoteMath {
    using SafeCastLib for uint256;
    using SafeCastLib for int256;

    uint256 internal constant WAD = 1e18;
    uint256 internal constant SECONDS_PER_YEAR = 31_536_000;

    /// Beyond |x| = 8 the normal CDF is 0 or 1 to 15 decimals.
    int256 internal constant CDF_CUTOFF = 8e18;
    uint256 internal constant CDF_CUTOFF_ABS = 8e18;
    /// 1/√(2π).
    uint256 internal constant INV_SQRT_2PI = 398_942_280_401_432_678;
    /// Zelen & Severo (Abramowitz & Stegun 26.2.17), |error| < 7.5e-8.
    uint256 internal constant ZS_P = 231_641_900_000_000_000;
    int256 internal constant ZS_B1 = 319_381_530_000_000_000;
    int256 internal constant ZS_B2 = -356_563_782_000_000_000;
    int256 internal constant ZS_B3 = 1_781_477_937_000_000_000;
    int256 internal constant ZS_B4 = -1_821_255_978_000_000_000;
    int256 internal constant ZS_B5 = 1_330_274_429_000_000_000;

    /// @notice Standard normal density φ(x), WAD.
    function normPdf(int256 x) internal pure returns (uint256) {
        uint256 ax = _abs(x);
        if (ax >= CDF_CUTOFF_ABS) return 0;
        // exp(-x²/2): x² / 2 fits easily below the cutoff.
        int256 exponent = -(FPM.mulWad(ax, ax) / 2).toInt256();
        return FPM.mulWad(FPM.expWad(exponent).toUint256(), INV_SQRT_2PI);
    }

    /// @notice Standard normal CDF Φ(x), WAD in [0, 1e18].
    function normCdf(int256 x) internal pure returns (uint256) {
        if (x >= CDF_CUTOFF) return WAD;
        if (x <= -CDF_CUTOFF) return 0;
        uint256 ax = _abs(x);
        int256 t = FPM.divWad(WAD, WAD + FPM.mulWad(ZS_P, ax)).toInt256();
        int256 poly = ZS_B5;
        poly = ZS_B4 + FPM.sMulWad(poly, t);
        poly = ZS_B3 + FPM.sMulWad(poly, t);
        poly = ZS_B2 + FPM.sMulWad(poly, t);
        poly = ZS_B1 + FPM.sMulWad(poly, t);
        poly = FPM.sMulWad(poly, t);
        // Upper tail 1 − Φ(|x|) = φ(|x|) · poly, which lies in [0, 0.5].
        int256 tail = FPM.sMulWad(normPdf(ax.toInt256()).toInt256(), poly);
        uint256 upperTail = tail <= 0 ? 0 : FPM.min(tail.toUint256(), WAD / 2);
        return x >= 0 ? WAD - upperTail : upperTail;
    }

    /// @notice d = ln(S/(K − h)) / (σ·√τ), the standardised distance of the spot from the price to beat.
    /// @param spot Latest oracle price, in the feed's own units.
    /// @param strike The round's opening price (price to beat), same units.
    /// @param halfStep Half the feed's smallest price step, same units; must be below `strike`.
    /// @param sigma Annualised volatility, WAD (0.5e18 = 50%).
    /// @param tauSeconds Seconds left until the round's end; must be > 0.
    function distance(uint256 spot, uint256 strike, uint256 halfStep, uint256 sigma, uint256 tauSeconds)
        internal
        pure
        returns (int256)
    {
        int256 logMoneyness = FPM.lnWad(FPM.divWad(spot, strike - halfStep).toInt256());
        uint256 sqrtTau = FPM.sqrt(tauSeconds * WAD * WAD / SECONDS_PER_YEAR);
        uint256 volTime = FPM.mulWad(sigma, sqrtTau);
        return FPM.sDivWad(logMoneyness, volTime.toInt256());
    }

    /// @notice Fair price of Up at a moment in a live round (ties included), and the distance d it came from.
    function fairUp(uint256 spot, uint256 strike, uint256 halfStep, uint256 sigma, uint256 tauSeconds)
        internal
        pure
        returns (uint256 fair, int256 d)
    {
        d = distance(spot, strike, halfStep, sigma, tauSeconds);
        fair = normCdf(d);
    }

    /// @notice h(τ) = base + φ(d)·√(L/τ): the live lane's spread for an oracle lag of `lagSeconds`.
    function lagSpread(int256 d, uint256 baseSpread, uint256 lagSeconds, uint256 tauSeconds)
        internal
        pure
        returns (uint256)
    {
        uint256 sqrtRatio = FPM.sqrt(lagSeconds * WAD * WAD / tauSeconds);
        return baseSpread + FPM.mulWad(normPdf(d), sqrtRatio);
    }

    /// @notice Skew premium for a side and the discount it earns when it is the empty side.
    /// @param exposure What the house loses if this side wins (payouts owed to it minus every stake in the round), ≥ 0.
    /// @param otherExposure The same for the other side.
    /// @param cap The per-side-per-round cap the exposures are measured against.
    /// @param maxSkew The premium at a full side, WAD.
    /// @return premium Added to this side's price.
    /// @return discount Taken off this side's price (non-zero only when this side carries no exposure).
    function skew(uint256 exposure, uint256 otherExposure, uint256 cap, uint256 maxSkew)
        internal
        pure
        returns (uint256 premium, uint256 discount)
    {
        if (cap == 0) return (maxSkew, 0);
        premium = (exposure >= cap ? cap : exposure) * maxSkew / cap;
        if (premium == 0) {
            uint256 otherPremium = (otherExposure >= cap ? cap : otherExposure) * maxSkew / cap;
            discount = otherPremium / 2;
        }
    }

    /// @notice A side's ask, clamped to [floor, ceiling].
    function ask(uint256 fair, uint256 spread, uint256 premium, uint256 discount, uint256 floor, uint256 ceiling)
        internal
        pure
        returns (uint256 price)
    {
        price = fair + spread + premium;
        price = price > discount ? price - discount : 0;
        if (price < floor) price = floor;
        if (price > ceiling) price = ceiling;
    }

    /// @notice What the house pays per share to buy a position back: fair minus the spread, never below zero.
    function bid(uint256 fair, uint256 spread, uint256 ceiling) internal pure returns (uint256 price) {
        price = fair > spread ? fair - spread : 0;
        if (price > ceiling) price = ceiling;
    }

    function _abs(int256 x) private pure returns (uint256) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return x < 0 ? uint256(-x) : uint256(x);
    }
}
