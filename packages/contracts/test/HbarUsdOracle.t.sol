// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {HbarUsdOracle, IChainlinkFeed} from "../src/HbarUsdOracle.sol";

contract FeedStub is IChainlinkFeed {
    uint8 public immutable decimals;
    int256 internal answer;
    uint256 internal updatedAt;

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }

    function set(int256 answer_, uint256 updatedAt_) external {
        answer = answer_;
        updatedAt = updatedAt_;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

contract HbarUsdOracleTest is Test {
    uint8 internal constant WHBAR_DECIMALS = 8;
    uint8 internal constant USDC_DECIMALS = 6;
    uint8 internal constant FEED_DECIMALS = 8;
    uint256 internal constant MAX_AGE = 90_000;
    /// Morpho's ORACLE_PRICE_SCALE and a 77% LLTV, as in Morpho's `_isHealthy`.
    uint256 internal constant ORACLE_PRICE_SCALE = 1e36;
    uint256 internal constant LLTV = 0.77e18;
    /// HBAR at $0.04633432 (Chainlink testnet, 4 Dec 2026).
    int256 internal constant HBAR_USD = 4_633_432;

    FeedStub internal feed;
    HbarUsdOracle internal oracle;

    function setUp() public {
        vm.warp(1_800_000_000);
        feed = new FeedStub(FEED_DECIMALS);
        feed.set(HBAR_USD, block.timestamp);
        oracle = new HbarUsdOracle(feed, WHBAR_DECIMALS, USDC_DECIMALS, MAX_AGE);
    }

    function test_scaleFollowsDecimals() public view {
        assertEq(oracle.SCALE(), 1e26); // 10^(36 + 6 - 8 - 8)
        assertEq(oracle.price(), uint256(HBAR_USD) * 1e26);
    }

    /// 1,000 WHBAR at $0.04633432 is $46.33432; at 77% LLTV Morpho lets it borrow $35.677426 (rounded down).
    function test_collateralValueAndMaxBorrowInUsdcUnits() public view {
        uint256 collateral = 1_000 * 10 ** WHBAR_DECIMALS;
        uint256 value = collateral * oracle.price() / ORACLE_PRICE_SCALE;
        assertEq(value, 46_334_320); // USDC has 6 decimals
        assertEq(value * LLTV / 1e18, 35_677_426);
    }

    function test_revertsPastMaxAge() public {
        feed.set(HBAR_USD, block.timestamp - MAX_AGE - 1);
        vm.expectRevert(
            abi.encodeWithSelector(HbarUsdOracle.StalePrice.selector, block.timestamp - MAX_AGE - 1, MAX_AGE)
        );
        oracle.price();
    }

    function test_acceptsExactlyMaxAge() public {
        feed.set(HBAR_USD, block.timestamp - MAX_AGE);
        assertEq(oracle.price(), uint256(HBAR_USD) * 1e26);
    }

    function test_revertsOnNonPositiveAnswer() public {
        feed.set(0, block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(HbarUsdOracle.BadPrice.selector, int256(0)));
        oracle.price();
    }

    function test_rejectsFractionalScale() public {
        FeedStub wide = new FeedStub(40);
        vm.expectRevert(); // 36 + 6 - 8 - 40 underflows
        new HbarUsdOracle(wide, WHBAR_DECIMALS, USDC_DECIMALS, MAX_AGE);
    }
}
