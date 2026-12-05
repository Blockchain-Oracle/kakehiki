// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IChainlinkFeed} from "./interfaces/IChainlinkFeed.sol";
import {DoraFeed, DoraProof, ISupraOraclePullV2} from "./interfaces/ISupraOraclePullV2.sol";

/// @title PriceGate
/// @notice The only way a price enters Kakehiki: a Supra DORA proof, verified by Supra's pull contract, then read
/// from the proof's own feeds (D24). It keeps one canonical price per pair per five-minute boundary T:
/// - the observation with the earliest timestamp in [T, T + 5 s] (milliseconds, as Supra stamps them);
/// - a stored price is replaced only by an earlier one, and only until it is final, 30 s after first recorded;
/// - submissions close at T + 9 min 30 s, so every recorded price is final by T + 10 min (D36).
/// A boundary price must also sit within ±15% of Chainlink when Chainlink is under a day old (it rejects a forged
/// or broken feed, not a move); fills are checked against a 25 bps band when Chainlink is under 10 min old (D43).
/// Anyone may submit. There is no owner and no manual price.
contract PriceGate {
    /// @notice Boundaries sit on the five-minute grid; fifteen-minute boundaries are on it too, so one price serves both.
    uint256 public constant GRID_S = 300;
    uint256 public constant WINDOW_MS = 5_000;
    uint256 public constant SUBMIT_UNTIL_S = 570;
    uint256 public constant FINAL_AFTER_S = 30;
    /// @notice A needed price still missing this long after its boundary can never be recorded: the round voids.
    uint256 public constant LOST_AFTER_S = 600;
    uint256 public constant SETTLEMENT_BAND_BPS = 1_500;
    uint256 public constant SETTLEMENT_BAND_MAX_AGE_S = 1 days;
    /// @notice A fill is refused when a Chainlink answer under 10 minutes old is more than 5% away. Chainlink updates
    /// only on a 0.5% move and trails Supra in fast markets (spike.md #19: over 4.4 h, Supra was more than 25 bps from a
    /// fresh Chainlink in 38-45% of seconds and the closer of the two to Coinbase in 84-93% of the wide gaps), so this
    /// band catches a broken feed, not a move (D49).
    uint256 public constant QUOTE_BAND_BPS = 500;
    uint256 public constant QUOTE_BAND_MAX_AGE_S = 10 minutes;
    uint256 internal constant BPS = 10_000;
    uint256 internal constant MAX_DECIMALS = 18;
    /// @dev Larger answers are treated as broken rather than risk an overflow when scaled to 18 decimals.
    int256 internal constant MAX_ANSWER = int256(uint256(type(uint128).max));

    /// @notice One stored boundary price (one storage slot).
    struct Boundary {
        uint128 price;
        uint64 observedMs;
        uint16 decimals;
        uint40 firstRecordedAt;
    }

    ISupraOraclePullV2 public immutable SUPRA;
    /// @notice The pairs this gate knows, each with the Chainlink USD feed its bands read.
    mapping(uint32 pair => IChainlinkFeed feed) public chainlink;
    mapping(uint32 pair => mapping(uint256 boundaryTs => Boundary)) internal _boundaries;

    event PriceRecorded(
        uint32 indexed pair,
        uint256 indexed boundaryTs,
        uint256 price,
        uint256 decimals,
        uint256 observedMs,
        bool replaced,
        bool bandChecked
    );
    event PriceOutOfBand(uint32 indexed pair, uint256 indexed boundaryTs, uint256 price, uint256 deviationBps);

    error NotABoundary(uint256 boundaryTs);
    error SubmissionsClosed(uint256 boundaryTs);
    error NothingRecorded();
    error DuplicatePair(uint32 pair);
    error BadFeed(uint32 pair);
    error PairMissing(uint32 pair);
    error LengthMismatch();

    /// @param supra Supra's pull contract on this network.
    /// @param pairs Supra pair indexes (BTC 18, ETH 19, HBAR 432).
    /// @param feeds Chainlink USD feed for each pair, same order.
    constructor(ISupraOraclePullV2 supra, uint32[] memory pairs, IChainlinkFeed[] memory feeds) {
        if (pairs.length != feeds.length) revert LengthMismatch();
        SUPRA = supra;
        for (uint256 i; i < pairs.length; ++i) {
            chainlink[pairs[i]] = feeds[i];
        }
    }

    /// @notice Records, per known pair, the proof's observation for boundary `boundaryTs` if it is the earliest so far.
    /// @return recorded How many pairs were stored or replaced; reverts with `NothingRecorded` when none were.
    function recordPrice(uint256 boundaryTs, bytes calldata proof) external returns (uint256 recorded) {
        if (boundaryTs % GRID_S != 0) revert NotABoundary(boundaryTs);
        if (block.timestamp > boundaryTs + SUBMIT_UNTIL_S) revert SubmissionsClosed(boundaryTs);
        DoraFeed[] memory feeds = _verified(proof);
        uint256 fromMs = boundaryTs * 1000;
        for (uint256 i; i < feeds.length; ++i) {
            if (_record(boundaryTs, fromMs, feeds[i])) ++recorded;
        }
        if (recorded == 0) revert NothingRecorded();
    }

    /// @notice Verifies a proof and returns its observation for `pair`, for a fill. `diverged` is true when a fresh
    /// Chainlink answer (under 10 min) is more than 5% away: a fill must not open or close a position on that price.
    function observe(bytes calldata proof, uint32 pair)
        external
        returns (uint256 price, uint256 decimals, uint256 observedMs, bool diverged)
    {
        IChainlinkFeed feed = chainlink[pair];
        if (address(feed) == address(0)) revert PairMissing(pair);
        DoraFeed[] memory feeds = _verified(proof);
        for (uint256 i; i < feeds.length; ++i) {
            if (feeds[i].pair != pair) continue;
            (bool fresh, uint256 deviation) = _deviation(feed, feeds[i].price, feeds[i].decimals, QUOTE_BAND_MAX_AGE_S);
            return (feeds[i].price, feeds[i].decimals, feeds[i].timestamp, fresh && deviation > QUOTE_BAND_BPS);
        }
        revert PairMissing(pair);
    }

    /// @notice The stored price for `pair` at `boundaryTs`, and whether it can still change.
    function priceAt(uint32 pair, uint256 boundaryTs)
        external
        view
        returns (uint256 price, uint256 decimals, uint256 observedMs, bool recorded, bool isFinal)
    {
        Boundary memory b = _boundaries[pair][boundaryTs];
        recorded = b.firstRecordedAt != 0;
        return (b.price, b.decimals, b.observedMs, recorded, recorded && _isFinal(b));
    }

    /// @notice True once a price missing at `boundaryTs` can never be recorded.
    function isLost(uint32 pair, uint256 boundaryTs) external view returns (bool) {
        return _boundaries[pair][boundaryTs].firstRecordedAt == 0 && block.timestamp >= boundaryTs + LOST_AFTER_S;
    }

    function _record(uint256 boundaryTs, uint256 fromMs, DoraFeed memory feed) internal returns (bool) {
        IChainlinkFeed cl = chainlink[feed.pair];
        if (address(cl) == address(0)) return false;
        if (feed.timestamp < fromMs || feed.timestamp > fromMs + WINDOW_MS) return false;
        Boundary storage stored = _boundaries[feed.pair][boundaryTs];
        bool replacing = stored.firstRecordedAt != 0;
        if (replacing && (feed.timestamp >= stored.observedMs || _isFinal(stored))) return false;
        (bool fresh, uint256 deviation) = _deviation(cl, feed.price, feed.decimals, SETTLEMENT_BAND_MAX_AGE_S);
        if (fresh && deviation > SETTLEMENT_BAND_BPS) {
            emit PriceOutOfBand(feed.pair, boundaryTs, feed.price, deviation);
            return false;
        }
        stored.price = feed.price;
        stored.observedMs = feed.timestamp;
        stored.decimals = feed.decimals;
        // forge-lint: disable-next-line(unsafe-typecast)
        if (!replacing) stored.firstRecordedAt = uint40(block.timestamp); // seconds fit 40 bits for 34,000 years
        emit PriceRecorded(feed.pair, boundaryTs, feed.price, feed.decimals, feed.timestamp, replacing, fresh);
        return true;
    }

    /// @dev Supra verifies every feed; we then read the proof's own values (Supra returns its newest stored value
    /// instead of an older proof's). A pair twice in one proof would make "the" observation ambiguous: refused.
    function _verified(bytes calldata proof) internal returns (DoraFeed[] memory feeds) {
        // The return value is Supra's stored newest price, deliberately unused (D24).
        // forge-lint: disable-next-line(unused-return)
        SUPRA.verifyOracleProofV2(proof);
        DoraProof memory bundle = abi.decode(proof, (DoraProof));
        uint256 count = 0;
        for (uint256 c; c < bundle.committees.length; ++c) {
            count += bundle.committees[c].data.feeds.length;
        }
        feeds = new DoraFeed[](count);
        uint256 n = 0;
        for (uint256 c; c < bundle.committees.length; ++c) {
            DoraFeed[] memory committeeFeeds = bundle.committees[c].data.feeds;
            for (uint256 f; f < committeeFeeds.length; ++f) {
                DoraFeed memory feed = committeeFeeds[f];
                if (feed.price == 0 || feed.decimals > MAX_DECIMALS) revert BadFeed(feed.pair);
                for (uint256 k; k < n; ++k) {
                    if (feeds[k].pair == feed.pair) revert DuplicatePair(feed.pair);
                }
                feeds[n++] = feed;
            }
        }
    }

    /// @dev Distance in bps between a Supra price and Chainlink, when Chainlink answered within `maxAge`. A feed
    /// that reverts, answers ≤ 0 or is older counts as not fresh: the band is skipped and the event says so.
    function _deviation(IChainlinkFeed feed, uint256 price, uint256 decimals, uint256 maxAge)
        internal
        view
        returns (bool fresh, uint256 deviationBps)
    {
        uint256 reference_ = _chainlinkPrice(feed, maxAge);
        if (reference_ != 0) {
            uint256 supra = price * 10 ** (MAX_DECIMALS - decimals);
            uint256 gap = supra > reference_ ? supra - reference_ : reference_ - supra;
            fresh = true;
            deviationBps = gap * BPS / reference_;
        }
    }

    /// @dev Chainlink's answer at 18 decimals when it answered within `maxAge`, else 0. Both reads sit in their own
    /// try, so a broken or repointed feed can never stop a price from being recorded.
    function _chainlinkPrice(IChainlinkFeed feed, uint256 maxAge) internal view returns (uint256) {
        try feed.latestRoundData() returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80) {
            if (answer <= 0 || answer > MAX_ANSWER || updatedAt > block.timestamp) return 0;
            if (block.timestamp - updatedAt > maxAge) return 0;
            try feed.decimals() returns (uint8 clDecimals) {
                if (clDecimals > MAX_DECIMALS) return 0;
                // casting to 'uint256' is safe because `answer` is in (0, MAX_ANSWER] (checked above).
                // forge-lint: disable-next-line(unsafe-typecast)
                return uint256(answer) * 10 ** (MAX_DECIMALS - clDecimals);
            } catch {
                return 0;
            }
        } catch {
            return 0;
        }
    }

    function _isFinal(Boundary memory b) internal view returns (bool) {
        return block.timestamp >= uint256(b.firstRecordedAt) + FINAL_AFTER_S;
    }
}
