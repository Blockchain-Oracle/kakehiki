// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IChainlinkFeed} from "../../src/interfaces/IChainlinkFeed.sol";

/// @dev A Chainlink USD feed for tests, with switches for the failures `PriceGate` must survive.
contract MockChainlink is IChainlinkFeed {
    uint8 internal _decimals;
    int256 public answer;
    uint256 public updatedAt;
    bool public broken;
    bool public decimalsBroken;

    constructor(uint8 decimals_) {
        _decimals = decimals_;
    }

    function set(int256 answer_, uint256 updatedAt_) external {
        answer = answer_;
        updatedAt = updatedAt_;
    }

    function setBroken(bool value) external {
        broken = value;
    }

    function setDecimalsBroken(bool value) external {
        decimalsBroken = value;
    }

    function decimals() external view returns (uint8) {
        require(!decimalsBroken);
        return _decimals;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        require(!broken);
        return (1, answer, updatedAt, updatedAt, 1);
    }
}
