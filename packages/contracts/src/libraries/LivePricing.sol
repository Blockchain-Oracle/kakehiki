// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {QuoteMath} from "./QuoteMath.sol";

/// @title LivePricing
/// @notice The live lane's fair price and lag spread, deployed once and linked into `RoundBook`, so the book stays
/// under Hedera's 24,576-byte contract limit (D44). The math is QuoteMath's; only where it runs changes.
library LivePricing {
    /// @param spot18 Oracle price at the fill, 18 decimals.
    /// @param strike18 The round's final opening price, 18 decimals.
    /// @param halfStep Half the feed's price step, 18 decimals (the tie correction, D38).
    /// @param sigma Annualised volatility, WAD.
    /// @param tauSeconds Seconds left in the round.
    /// @param baseSpread The spread at d far from zero, WAD.
    /// @param lagSeconds The oracle lag the spread prices.
    /// @return fairUp Fair price of Up, WAD.
    /// @return spread h(τ) = base + φ(d)·√(L/τ), WAD.
    function fairAndSpread(
        uint256 spot18,
        uint256 strike18,
        uint256 halfStep,
        uint256 sigma,
        uint256 tauSeconds,
        uint256 baseSpread,
        uint256 lagSeconds
    ) public pure returns (uint256 fairUp, uint256 spread) {
        int256 d;
        (fairUp, d) = QuoteMath.fairUp(spot18, strike18, halfStep, sigma, tauSeconds);
        spread = QuoteMath.lagSpread(d, baseSpread, lagSeconds, tauSeconds);
    }
}
