// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {IChainlinkFeed} from "../interfaces/IChainlinkFeed.sol";
import {Hts} from "./Hts.sol";

/// @notice SaucerSwap V2's router (Uniswap V3 periphery's SwapRouter with WHBAR in WETH9's place): the calls our
/// contracts make, re-typed from SaucerSwap's v2-periphery source. `unwrapWHBAR` pays HBAR out; `refundETH` returns
/// HBAR the router didn't use.
interface ISaucerRouter {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 deadline;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
    function multicall(bytes[] calldata data) external payable returns (bytes[] memory results);
    function unwrapWHBAR(uint256 amountMinimum, address recipient) external payable;
    function refundETH() external payable;
}

/// @notice The part of a SaucerSwap V2 pool we read: its current price.
interface ISaucerPool {
    function slot0()
        external
        view
        returns (
            uint160 sqrtPriceX96,
            int24 tick,
            uint16 observationIndex,
            uint16 observationCardinality,
            uint16 observationCardinalityNext,
            uint8 feeProtocol,
            bool unlocked
        );
}

interface IUsdcFacade {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @title SwapDesk
/// @notice What the DCA scheduler and the order vault share: swaps between HBAR and USDC on the network's
/// SaucerSwap V2 WHBAR/USDC pool, a floor under every swap from Chainlink's HBAR/USD price, and a refusal to swap
/// while the pool's price is more than `MAX_GAP_BPS` away from that price (`pool-oracle-gap`).
/// @dev Prices are dollars per HBAR with 8 decimals ("E8"). HBAR amounts are tinybars (8 decimals) and so are
/// `msg.value` and balances inside Hedera's EVM; USDC amounts are base units (6 decimals).
abstract contract SwapDesk {
    uint256 internal constant BPS = 10_000;
    uint256 internal constant E8 = 1e8;
    /// @notice tinybars × price(E8) / this = USDC base units; USDC × this / price(E8) = tinybars.
    uint256 internal constant HBAR_USDC_SCALE = 1e10;

    ISaucerRouter public immutable ROUTER;
    ISaucerPool public immutable POOL;
    address public immutable USDC;
    address public immutable WHBAR;
    uint24 public immutable POOL_FEE;
    bool public immutable WHBAR_IS_TOKEN0;
    IChainlinkFeed public immutable FEED;
    uint256 internal immutable FEED_SCALE;
    /// @notice Oldest acceptable Chainlink answer, in seconds.
    uint256 public immutable MAX_AGE;
    /// @notice Largest gap between the pool's price and Chainlink's at which a swap may run.
    uint256 public immutable MAX_GAP_BPS;
    /// @notice A swap's floor under Chainlink's price: no swap gets less than the oracle says, less this.
    uint256 public immutable MAX_SLIPPAGE_BPS;
    /// @notice Deploys, and alone sets the router's USDC allowance once (`prepare`).
    address public immutable ADMIN;

    error BadPrice(int256 answer);
    error StalePrice(uint256 updatedAt);
    error PoolOracleGap(uint256 poolE8, uint256 oracleE8, uint256 gapBps);
    error PullFailed();
    error PayFailed();
    error NotAdmin();
    error AssociationFailed(int64 code);

    struct Venue {
        ISaucerRouter router;
        ISaucerPool pool;
        address usdc;
        address whbar;
        uint24 poolFee;
        IChainlinkFeed feed;
        uint256 maxAge;
        uint256 maxGapBps;
        uint256 maxSlippageBps;
    }

    constructor(Venue memory v) {
        ROUTER = v.router;
        POOL = v.pool;
        USDC = v.usdc;
        WHBAR = v.whbar;
        POOL_FEE = v.poolFee;
        WHBAR_IS_TOKEN0 = uint160(v.whbar) < uint160(v.usdc);
        FEED = v.feed;
        FEED_SCALE = 10 ** v.feed.decimals();
        MAX_AGE = v.maxAge;
        MAX_GAP_BPS = v.maxGapBps;
        MAX_SLIPPAGE_BPS = v.maxSlippageBps;
        ADMIN = msg.sender;
        // Contracts associate themselves at creation rather than rely on automatic association (spike.md #4).
        int64 code = Hts.associate(address(this), v.usdc);
        if (code != Hts.SUCCESS && code != 194) revert AssociationFailed(code);
    }

    /// @notice Lets the router take this contract's USDC for swaps. One standing allowance: the contract holds USDC
    /// only between a pull and its swap, or in escrow it swaps through the router alone. An HTS approve from a
    /// contract costs about 0.7M gas, so it is set once, after deploy, at most the token's maximum supply.
    function prepare(uint256 allowance) external {
        if (msg.sender != ADMIN) revert NotAdmin();
        if (!IUsdcFacade(USDC).approve(address(ROUTER), allowance)) revert PayFailed();
    }

    /// @notice Chainlink's HBAR/USD price, E8; reverts when it is non-positive or older than MAX_AGE.
    function oraclePriceE8() public view returns (uint256) {
        // forge-lint: disable-next-line(unused-return)
        (, int256 answer,, uint256 updatedAt,) = FEED.latestRoundData();
        if (answer <= 0) revert BadPrice(answer);
        if (block.timestamp > updatedAt + MAX_AGE) revert StalePrice(updatedAt);
        // casting to 'uint256' is safe because `answer` is positive (checked above).
        // forge-lint: disable-next-line(unsafe-typecast)
        return FPM.fullMulDiv(uint256(answer), E8, FEED_SCALE);
    }

    /// @notice The pool's current HBAR price, E8, from its √price.
    function poolPriceE8() public view returns (uint256) {
        // forge-lint: disable-next-line(unused-return)
        (uint160 sqrtPriceX96,,,,,,) = POOL.slot0();
        // raw price × 2^96: token1 base units per token0 base unit.
        uint256 rawX96 = FPM.fullMulDiv(sqrtPriceX96, sqrtPriceX96, 1 << 96);
        if (rawX96 == 0) return 0;
        // USDC per tinybar × 1e10 = dollars per HBAR, E8; with USDC as token0 the raw price is its inverse.
        return WHBAR_IS_TOKEN0
            ? FPM.fullMulDiv(rawX96, HBAR_USDC_SCALE, 1 << 96)
            : FPM.fullMulDiv(HBAR_USDC_SCALE, 1 << 96, rawX96);
    }

    /// @notice Both prices and the gap between them, in basis points of the oracle's.
    function prices() public view returns (uint256 poolE8, uint256 oracleE8, uint256 gapBps) {
        oracleE8 = oraclePriceE8();
        poolE8 = poolPriceE8();
        uint256 diff = poolE8 > oracleE8 ? poolE8 - oracleE8 : oracleE8 - poolE8;
        gapBps = diff * BPS / oracleE8;
    }

    /// @dev Chainlink's price, after checking the pool is within MAX_GAP_BPS of it.
    function _guardedPrice() internal view returns (uint256 oracleE8) {
        uint256 poolE8;
        uint256 gapBps;
        (poolE8, oracleE8, gapBps) = prices();
        if (gapBps > MAX_GAP_BPS) revert PoolOracleGap(poolE8, oracleE8, gapBps);
    }

    function _tinybarsFor(uint256 usdc, uint256 priceE8) internal pure returns (uint256) {
        return FPM.fullMulDiv(usdc, HBAR_USDC_SCALE, priceE8);
    }

    function _usdcFor(uint256 tinybars, uint256 priceE8) internal pure returns (uint256) {
        return FPM.fullMulDiv(tinybars, priceE8, HBAR_USDC_SCALE);
    }

    function _less(uint256 amount, uint256 bps) internal pure returns (uint256) {
        return amount * (BPS - bps) / BPS;
    }

    /// @dev Swaps `usdcIn` this contract holds for HBAR paid to `to`; reverts below `minTinybars`.
    function _swapUsdcForHbar(uint256 usdcIn, uint256 minTinybars, address to) internal returns (uint256 out) {
        bytes[] memory calls = new bytes[](2);
        calls[0] = abi.encodeCall(
            ISaucerRouter.exactInputSingle,
            (ISaucerRouter.ExactInputSingleParams({
                    tokenIn: USDC,
                    tokenOut: WHBAR,
                    fee: POOL_FEE,
                    // The router keeps the WHBAR and unwraps it to `to` as HBAR in the next call.
                    recipient: address(ROUTER),
                    deadline: block.timestamp,
                    amountIn: usdcIn,
                    amountOutMinimum: minTinybars,
                    sqrtPriceLimitX96: 0
                }))
        );
        calls[1] = abi.encodeCall(ISaucerRouter.unwrapWHBAR, (minTinybars, to));
        bytes[] memory results = ROUTER.multicall(calls);
        out = abi.decode(results[0], (uint256));
    }

    /// @dev Swaps `tinybarsIn` of this contract's HBAR for USDC paid to `to`; reverts below `minUsdc`.
    function _swapHbarForUsdc(uint256 tinybarsIn, uint256 minUsdc, address to) internal returns (uint256 out) {
        bytes[] memory calls = new bytes[](2);
        calls[0] = abi.encodeCall(
            ISaucerRouter.exactInputSingle,
            (ISaucerRouter.ExactInputSingleParams({
                    tokenIn: WHBAR,
                    tokenOut: USDC,
                    fee: POOL_FEE,
                    recipient: to,
                    deadline: block.timestamp,
                    amountIn: tinybarsIn,
                    amountOutMinimum: minUsdc,
                    sqrtPriceLimitX96: 0
                }))
        );
        calls[1] = abi.encodeCall(ISaucerRouter.refundETH, ());
        bytes[] memory results = ROUTER.multicall{value: tinybarsIn}(calls);
        out = abi.decode(results[0], (uint256));
    }

    function _pullUsdc(address from, uint256 amount) internal {
        // The HTS facade reverts without data when the allowance or the balance is short.
        // `from` is always the plan's or order's owner, after the caller was checked to be that owner or the agent
        // they granted; the owner's own allowance to this contract is the authority.
        // forge-lint: disable-next-line(arbitrary-send-erc20)
        try IUsdcFacade(USDC).transferFrom(from, address(this), amount) returns (bool pulled) {
            if (!pulled) revert PullFailed();
        } catch {
            revert PullFailed();
        }
    }

    function _payUsdc(address to, uint256 amount) internal {
        if (amount == 0) return;
        if (!IUsdcFacade(USDC).transfer(to, amount)) revert PayFailed();
    }

    function _payHbar(address to, uint256 amount) internal {
        if (amount == 0) return;
        // `to` is always the plan's or order's owner (or the depositor withdrawing their own gas reserve).
        // forge-lint: disable-next-line(arbitrary-send-eth)
        (bool sent,) = payable(to).call{value: amount}("");
        if (!sent) revert PayFailed();
    }
}
