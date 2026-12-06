// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {ISaucerRouter} from "../../src/libraries/SwapDesk.sol";
import {MockUsdc} from "./MockUsdc.sol";

/// @dev A SaucerSwap V2 pool's slot0 at a set price, for tests.
contract MockSaucerPool {
    uint160 public sqrtPriceX96;

    function setSqrtPrice(uint160 value) external {
        sqrtPriceX96 = value;
    }

    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool) {
        return (sqrtPriceX96, 0, 0, 1, 1, 0, true);
    }
}

/// @dev The router calls our contracts make, filling at a set price (dollars per HBAR, E8) less `cutBps`. Buys pull
/// USDC from the caller and keep the WHBAR for `unwrapWHBAR`, which pays HBAR from the router's own balance; sells
/// take HBAR as value and mint USDC to the recipient. `multicall` delegatecalls itself, like Uniswap's.
contract MockSaucerRouter {
    MockUsdc public immutable usdc;
    address public immutable whbar;
    uint256 public priceE8;
    uint256 public cutBps;
    uint256 internal pendingWhbar;

    constructor(MockUsdc usdc_, address whbar_) {
        usdc = usdc_;
        whbar = whbar_;
    }

    receive() external payable {}

    function setPrice(uint256 priceE8_, uint256 cutBps_) external {
        priceE8 = priceE8_;
        cutBps = cutBps_;
    }

    function multicall(bytes[] calldata data) external payable returns (bytes[] memory results) {
        results = new bytes[](data.length);
        for (uint256 i = 0; i < data.length; i++) {
            (bool ok, bytes memory result) = address(this).delegatecall(data[i]);
            if (!ok) {
                assembly {
                    revert(add(result, 32), mload(result))
                }
            }
            results[i] = result;
        }
    }

    function exactInputSingle(ISaucerRouter.ExactInputSingleParams calldata p) external payable returns (uint256 out) {
        if (p.tokenIn == address(usdc)) {
            require(usdc.transferFrom(msg.sender, address(this), p.amountIn), "pull");
            out = FPM.fullMulDiv(p.amountIn, 1e10, priceE8) * (10_000 - cutBps) / 10_000;
            require(out >= p.amountOutMinimum, "Too little received");
            require(p.recipient == address(this), "recipient");
            pendingWhbar += out;
        } else {
            require(p.tokenIn == whbar && msg.value >= p.amountIn, "value");
            out = FPM.fullMulDiv(p.amountIn, priceE8, 1e10) * (10_000 - cutBps) / 10_000;
            require(out >= p.amountOutMinimum, "Too little received");
            usdc.mint(p.recipient, out);
        }
    }

    function unwrapWHBAR(uint256 amountMinimum, address recipient) external payable {
        uint256 amount = pendingWhbar;
        require(amount >= amountMinimum, "Insufficient WHBAR");
        pendingWhbar = 0;
        (bool sent,) = payable(recipient).call{value: amount}("");
        require(sent, "send");
    }

    function refundETH() external payable {}
}

/// @dev The Hedera Schedule Service at 0x16b for tests: every second has capacity and every call books.
contract MockScheduleService {
    int64 internal constant SUCCESS = 22;
    uint256 public booked;
    mapping(address schedule => bool) public deleted;
    address public lastTo;
    uint256 public lastExpiry;
    bytes public lastCall;

    function scheduleCall(address to, uint256 expirySecond, uint256, uint64, bytes memory callData)
        external
        returns (int64, address)
    {
        booked++;
        lastTo = to;
        lastExpiry = expirySecond;
        lastCall = callData;
        return (SUCCESS, address(uint160(0x5c4ed000 + booked)));
    }

    function deleteSchedule(address schedule) external returns (int64) {
        deleted[schedule] = true;
        return SUCCESS;
    }

    function hasScheduleCapacity(uint256, uint256) external pure returns (bool) {
        return true;
    }
}
