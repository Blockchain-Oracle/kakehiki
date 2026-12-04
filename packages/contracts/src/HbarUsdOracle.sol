// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IOracle} from "morpho-blue/interfaces/IOracle.sol";

/// @notice The part of Chainlink's AggregatorV3Interface this oracle reads.
interface IChainlinkFeed {
    function decimals() external view returns (uint8);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/// @title HbarUsdOracle
/// @notice Morpho Blue oracle for the borrow market: WHBAR collateral, a USD stablecoin loan (Circle
/// USDC), priced by Chainlink's HBAR/USD feed on Hedera. Morpho reads `price()` as the value of one whole
/// collateral token in loan-token units, scaled by 1e36 (IOracle).
/// @dev Morpho's own Chainlink oracles never revert on age, because a reverting oracle also blocks
/// liquidations. This one reverts only once the price is older than `maxAge`, which the deployer sets
/// to the feed's heartbeat plus a grace period: past that the feed is broken, and liquidating or
/// borrowing at its last price would be wrong.
contract HbarUsdOracle is IOracle {
    /// @notice Morpho's price precision (IOracle: "scaled by 1e36").
    uint256 internal constant ORACLE_PRICE_DECIMALS = 36;

    IChainlinkFeed public immutable FEED;
    /// @notice Multiplies the feed's answer into Morpho's scale for the two tokens' decimals.
    uint256 public immutable SCALE;
    /// @notice Oldest acceptable `updatedAt`, in seconds before the current block.
    uint256 public immutable MAX_AGE;

    error BadPrice(int256 answer);
    error StalePrice(uint256 updatedAt, uint256 maxAge);

    /// @param feed Chainlink HBAR/USD proxy on this network.
    /// @param collateralDecimals Decimals of the collateral token (WHBAR: 8).
    /// @param loanDecimals Decimals of the loan token (USDC: 6).
    /// @param maxAge Feed heartbeat plus grace, in seconds.
    constructor(IChainlinkFeed feed, uint8 collateralDecimals, uint8 loanDecimals, uint256 maxAge) {
        FEED = feed;
        // Reverts (checked arithmetic) for a decimals mix that would need a fractional scale.
        SCALE = 10 ** (ORACLE_PRICE_DECIMALS + loanDecimals - collateralDecimals - feed.decimals());
        MAX_AGE = maxAge;
    }

    /// @inheritdoc IOracle
    function price() external view returns (uint256) {
        // Round ids and startedAt are not needed: only the answer and its age matter here.
        // forge-lint: disable-next-line(unused-return)
        (, int256 answer,, uint256 updatedAt,) = FEED.latestRoundData();
        if (answer <= 0) revert BadPrice(answer);
        // Hedera's consensus timestamp; the window is a day, far beyond any skew.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp - updatedAt > MAX_AGE) revert StalePrice(updatedAt, MAX_AGE);
        // casting to 'uint256' is safe because `answer` is positive (checked above).
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint256(answer) * SCALE;
    }
}
