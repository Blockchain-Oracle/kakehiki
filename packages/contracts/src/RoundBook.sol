// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {SafeCastLib} from "solady/utils/SafeCastLib.sol";
import {AgentPolicy} from "./AgentPolicy.sol";
import {HouseVault} from "./HouseVault.sol";
import {PriceGate} from "./PriceGate.sol";
import {Hts} from "./libraries/Hts.sol";
import {LivePricing} from "./libraries/LivePricing.sol";
import {QuoteMath} from "./libraries/QuoteMath.sol";

/// @title RoundBook
/// @notice Up/Down rounds on BTC, ETH and HBAR, five and fifteen minutes long, against the house vault.
/// A round is virtual: its id is keccak(asset, cadence, start) and it gets storage only when first used.
/// - Next lane: `enter` buys into the next round until 10 s before it starts, at fair + 2.5¢ + skew (D38).
/// - Live lane (commit, then price): from the moment the opening price is final until 60 s before the end,
///   `requestEnter` escrows the stake and reserves its largest possible payout (D34); anyone fills it with the
///   oracle price 1–3 s after the request (D37); anyone expires it after 20 s for a full refund.
/// - Sell back: the same two steps, at fair minus the spread; an exit is never refused by a cap (D35).
/// - Settle: Up wins on end ≥ start. Winners are paid from a cursor or by `collect`, by anyone; a payment that
///   fails becomes claimable in the vault (D31, D41). A round whose price can never be final voids and refunds.
/// - `sweep(hour, budget)` finishes every round whose void deadline fell in that hour: the scheduled backstop (D40).
/// Nobody can set a price or a result. The House sets σ, the half step and the next-lane tilt within hard bounds.
contract RoundBook {
    using SafeCastLib for uint256;
    using SafeCastLib for int256;

    uint256 internal constant WAD = 1e18;
    uint256 public constant NEXT_CLOSE_BEFORE_S = 10;
    uint256 public constant LIVE_CLOSE_BEFORE_S = 60;
    /// @notice A fill's observation lies in [(t + 1) s, (t + 3) s) after the request's consensus second t.
    uint256 public constant FILL_FROM_S = 1;
    uint256 public constant FILL_UNTIL_S = 3;
    uint256 public constant REQUEST_TTL_S = 20;
    uint256 public constant FLOOR_PRICE = 0.05e18;
    uint256 public constant CEILING_PRICE = 0.95e18;
    /// @notice Each asset's spread starts here and the House can't set it lower.
    uint256 public constant BASE_SPREAD = 0.025e18;
    /// @notice The widest spread the House can set, per share.
    uint256 public constant MAX_SPREAD = 0.1e18;
    /// @notice Each asset's skew ceiling starts here and the House can't set it lower.
    uint256 public constant BASE_SKEW = 0.05e18;
    /// @notice The steepest skew ceiling the House can set: the premium on a side at its full exposure cap, per share.
    uint256 public constant MAX_SKEW = 0.1e18;
    uint256 public constant LAG_S = 2;
    uint256 public constant MIN_SIGMA_BPS = 3_000;
    uint256 public constant MAX_SIGMA_BPS = 30_000;
    uint256 public constant MAX_TILT = 0.03e18;
    uint256 public constant MAX_HALF_STEP_BPS = 5;
    /// @notice Same as `PriceGate.LOST_AFTER_S`: a round's void deadline is its end plus this (D36, D40).
    uint256 public constant VOID_AFTER_S = 600;
    uint8 public constant ASSETS = 3;
    uint8 internal constant NOT_NEW_RISK = type(uint8).max;

    enum RoundStatus {
        None,
        Open,
        Settled,
        Voided
    }

    enum PositionStatus {
        None,
        Open,
        Paid,
        Claimable,
        Refunded,
        Sold
    }

    enum RequestStatus {
        None,
        Pending,
        Filled,
        NotFilled,
        Expired
    }

    /// @notice Four storage slots, the last written once.
    struct Round {
        uint96 payUp;
        uint96 payDown;
        uint64 head;
        uint96 pendUp;
        uint96 pendDown;
        uint64 cursor;
        uint96 stakesIn;
        uint96 paidOut;
        uint32 count;
        RoundStatus status;
        bool upWon;
        uint96 openStake;
        uint8 asset;
        uint16 cadence;
        uint40 startTs;
    }

    /// @notice Two storage slots.
    struct Position {
        address owner;
        uint96 stake;
        uint96 payout;
        uint64 next;
        uint32 round;
        PositionStatus status;
        bool up;
    }

    /// @notice Two storage slots, three when an agent made it.
    struct EntryRequest {
        address owner;
        uint40 createdAt;
        uint32 round;
        uint96 stake;
        uint96 maxPayout;
        uint32 maxPriceMicro;
        uint16 sigmaBps;
        RequestStatus status;
        bool up;
        address agent;
        /// @notice The House's spread when the request landed: the fill prices with it, as it does with `sigmaBps`.
        uint64 spread;
        /// @notice The House's skew ceiling when the request landed, in millionths of a share (WAD / 1e12): a change
        /// after it never reprices it, so the House can't steepen against an order it sees waiting.
        uint32 skewMicro;
    }

    /// @notice One storage slot.
    struct SellRequest {
        uint64 position;
        uint64 minProceeds;
        uint40 createdAt;
        uint16 sigmaBps;
        RequestStatus status;
        uint64 spread;
    }

    struct Risk {
        uint256 reserved;
        int256 netCash;
        uint256 open;
    }

    /// @notice One call into either lane, kept together so the entry paths stay readable.
    struct Call {
        address owner;
        address agent;
        uint8 asset;
        uint256 cadence;
        uint256 startTs;
        bool up;
        uint256 stake;
        /// @notice Next lane: the least payout accepted. Live lane: the most price per share accepted (WAD).
        uint256 limit;
    }

    /// @notice The oracle's view at a fill: fair Up, the lag spread, the observation's millisecond, the band.
    struct Mark {
        uint256 fairUp;
        uint256 spread;
        uint256 observedMs;
        bool diverged;
    }

    struct Limits {
        uint256 perTrade;
        uint256 perPosition;
        uint256 perSide;
        uint256 minStake;
    }

    HouseVault public immutable VAULT;
    PriceGate public immutable GATE;
    AgentPolicy public immutable POLICY;
    address public immutable OWNER;
    uint32 internal immutable PAIR_0;
    uint32 internal immutable PAIR_1;
    uint32 internal immutable PAIR_2;

    address public house;
    mapping(uint8 asset => uint16) public sigmaBps;
    /// @notice Half the feed's smallest price step, in dollars scaled to 18 decimals (HBAR: 0.000005e18).
    mapping(uint8 asset => uint128) public halfStep;
    /// @notice What a tie is worth to Up before the round starts, per series (quote.ts `tieTilt`).
    mapping(uint8 asset => mapping(uint16 cadence => uint64)) public tilt;
    /// @notice Added to the fair price to buy and taken off to sell, on both lanes; the House widens it as its own
    /// balance falls (A9), within [BASE_SPREAD, MAX_SPREAD].
    mapping(uint8 asset => uint64) public houseSpread;
    /// @notice The skew ceiling per asset: what a side pays on top when its win would cost the House its whole side
    /// cap (a share of it below that); the House steepens it as its balance falls (A9), within [BASE_SKEW, MAX_SKEW].
    mapping(uint8 asset => uint64) public houseSkew;

    mapping(bytes32 id => uint32) public roundIndex;
    mapping(uint32 index => Round) internal _rounds;
    uint32 public roundCount;
    mapping(uint64 id => Position) internal _positions;
    uint64 public positionCount;
    mapping(uint64 id => EntryRequest) internal _requests;
    uint64 public requestCount;
    mapping(uint64 id => SellRequest) internal _sells;
    uint64 public sellCount;
    mapping(uint256 hour => uint32[]) internal _buckets;
    mapping(uint256 hour => uint256) public bucketCursor;

    event HouseSet(address house);
    event SigmaSet(uint8 indexed asset, uint256 sigmaBps);
    event HalfStepSet(uint8 indexed asset, uint256 halfStep);
    event TiltSet(uint8 indexed asset, uint256 indexed cadence, uint256 tilt);
    event SpreadSet(uint8 indexed asset, uint256 spread);
    event SkewSet(uint8 indexed asset, uint256 skew);
    event RoundOpened(uint32 indexed round, bytes32 indexed id, uint8 asset, uint256 cadence, uint256 startTs);
    event Entered(
        uint64 indexed position,
        uint32 indexed round,
        address indexed owner,
        address agent,
        bool up,
        uint256 stake,
        uint256 payout,
        uint256 price
    );
    event EntryRequested(
        uint64 indexed request,
        uint32 indexed round,
        address indexed owner,
        address agent,
        bool up,
        uint256 stake,
        uint256 maxPrice,
        uint256 reserved,
        uint256 sigmaBps,
        uint256 spread,
        uint256 skew
    );
    event EntryFilled(
        uint64 indexed request,
        uint64 indexed position,
        address filler,
        uint256 price,
        uint256 payout,
        uint256 cost,
        uint256 refund,
        uint256 observedMs
    );
    /// @param reason 0 price above the limit, 1 oracle and Chainlink diverged, 2 proceeds under the minimum,
    ///        3 the side is all but decided: its ask would be held at the ceiling, under its fair price plus the spread
    event NotFilled(uint64 indexed request, bool sell, uint8 reason, uint256 price, uint256 observedMs);
    event RequestExpired(uint64 indexed request, bool sell);
    event SellBackRequested(
        uint64 indexed request, uint64 indexed position, uint256 minProceeds, uint256 sigmaBps, uint256 spread
    );
    event SoldBack(
        uint64 indexed request, uint64 indexed position, uint256 price, uint256 proceeds, uint256 observedMs
    );
    event RoundSettled(
        uint32 indexed round, bool upWon, uint256 startPrice, uint256 endPrice, uint256 winnersPaid, int256 houseResult
    );
    event RoundVoided(uint32 indexed round, uint256 refunds);
    event PositionPaid(uint64 indexed position, address indexed owner, uint256 amount, bool refund, int64 code);
    event Swept(uint256 indexed hour, uint256 cursor, uint256 length);

    error NotOwner();
    error NotHouse();
    error BadSeries();
    error OutOfBounds();
    error RoundNotNext();
    error RoundNextClosed();
    error RoundLiveNotOpen();
    error RoundLiveClosed();
    error RoundClosed();
    error RoundNotOver();
    error BelowMin(uint256 min);
    error OverPerTrade(uint256 cap);
    error OverPerPosition(uint256 cap);
    error HouseSideFull(uint256 room);
    error HouseAtLimit(uint256 room);
    error PriceMoved(uint256 payout, uint256 minPayout);
    error BadLimit();
    error NotPending();
    error RequestExpiredAlready();
    error RequestStillLive();
    error ObservationOutOfWindow(uint256 observedMs);
    error PositionNotOpen();
    error NotPositionOwner();
    error ZeroAddress();

    modifier onlyHouse() {
        if (msg.sender != house && msg.sender != OWNER) revert NotHouse();
        _;
    }

    constructor(
        HouseVault vault,
        PriceGate gate,
        AgentPolicy policy,
        address owner,
        uint32[3] memory pairs,
        uint16[3] memory sigmas,
        uint128[3] memory halfSteps
    ) {
        if (address(vault) == address(0) || address(gate) == address(0) || owner == address(0)) {
            revert ZeroAddress();
        }
        VAULT = vault;
        GATE = gate;
        POLICY = policy;
        OWNER = owner;
        PAIR_0 = pairs[0];
        PAIR_1 = pairs[1];
        PAIR_2 = pairs[2];
        for (uint8 a; a < ASSETS; ++a) {
            _setSigma(a, sigmas[a]);
            halfStep[a] = halfSteps[a];
            emit HalfStepSet(a, halfSteps[a]);
            // forge-lint: disable-next-line(unsafe-typecast)
            houseSpread[a] = uint64(BASE_SPREAD); // 0.025e18 fits 64 bits
            emit SpreadSet(a, BASE_SPREAD);
            // forge-lint: disable-next-line(unsafe-typecast)
            houseSkew[a] = uint64(BASE_SKEW); // 0.05e18 fits 64 bits
            emit SkewSet(a, BASE_SKEW);
        }
    }

    // ───────────────────────────── next lane ─────────────────────────────

    /// @notice Calls Up or Down on the next round of a series, paying `stake` from the caller's allowance to the vault.
    /// @param minPayout The least the caller accepts if they win; protects against the skew moving while they sign.
    function enter(uint8 asset, uint256 cadence, uint256 startTs, bool up, uint256 stake, uint256 minPayout)
        external
        returns (uint64)
    {
        return _enter(Call(msg.sender, address(0), asset, cadence, startTs, up, stake, minPayout));
    }

    /// @notice The same, by an agent for its owner, within the owner's `AgentPolicy` limits.
    function enterFor(
        address owner,
        uint8 asset,
        uint256 cadence,
        uint256 startTs,
        bool up,
        uint256 stake,
        uint256 minPayout
    ) external returns (uint64) {
        POLICY.use(owner, msg.sender, asset, cadence, stake);
        return _enter(Call(owner, msg.sender, asset, cadence, startTs, up, stake, minPayout));
    }

    /// @notice The next lane's price per share now, for `up` or Down.
    function quoteNext(uint8 asset, uint256 cadence, bool up) external view returns (uint256) {
        _checkSeries(asset, cadence);
        uint256 startTs = _nextStart(cadence);
        Round storage r = _rounds[roundIndex[_id(asset, cadence, startTs)]];
        return _nextAsk(r, asset, cadence, up, _limits().perSide);
    }

    function _enter(Call memory c) internal returns (uint64 positionId) {
        _checkSeries(c.asset, c.cadence);
        if (c.startTs != _nextStart(c.cadence)) revert RoundNotNext();
        if (block.timestamp + NEXT_CLOSE_BEFORE_S > c.startTs) revert RoundNextClosed();
        (uint32 idx, Round storage r) = _touch(c.asset, c.cadence, c.startTs);
        Limits memory lim = _limits();
        _checkStake(c.stake, lim);
        uint256 price = _nextAsk(r, c.asset, c.cadence, c.up, lim.perSide);
        uint256 pays = c.stake * WAD / price;
        if (pays < c.limit) revert PriceMoved(pays, c.limit);
        if (pays > lim.perPosition) revert OverPerPosition(lim.perPosition);
        uint256 room = _sideRoom(r, c.up, lim.perSide) + c.stake;
        if (pays > room) revert HouseSideFull(room);

        Risk memory before = _risk(r);
        if (c.up) r.payUp += pays.toUint96();
        else r.payDown += pays.toUint96();
        r.stakesIn += c.stake.toUint96();
        r.openStake += c.stake.toUint96();
        positionId = _newPosition(r, idx, c.owner, c.up, c.stake, pays);
        VAULT.pull(c.owner, c.stake);
        _commit(r, before, 0, c.asset);
        emit Entered(positionId, idx, c.owner, c.agent, c.up, c.stake, pays, price);
    }

    // ───────────────────────────── live lane ─────────────────────────────

    /// @notice Asks to call Up or Down on a running round; the stake waits in the vault until filled or expired.
    /// @param maxPrice The most per share the caller pays (WAD); the app sends its quote plus 2¢.
    function requestEnter(uint8 asset, uint256 cadence, uint256 startTs, bool up, uint256 stake, uint256 maxPrice)
        external
        returns (uint64)
    {
        return _requestEnter(Call(msg.sender, address(0), asset, cadence, startTs, up, stake, maxPrice));
    }

    /// @notice The same, by an agent for its owner; the day's budget is taken now and given back if unused.
    function requestEnterFor(
        address owner,
        uint8 asset,
        uint256 cadence,
        uint256 startTs,
        bool up,
        uint256 stake,
        uint256 maxPrice
    ) external returns (uint64) {
        POLICY.use(owner, msg.sender, asset, cadence, stake);
        return _requestEnter(Call(owner, msg.sender, asset, cadence, startTs, up, stake, maxPrice));
    }

    function _requestEnter(Call memory c) internal returns (uint64 id) {
        _checkSeries(c.asset, c.cadence);
        if (c.startTs % c.cadence != 0) revert BadSeries();
        _checkLiveWindow(c.asset, c.startTs, c.startTs + c.cadence);
        if (c.limit < FLOOR_PRICE || c.limit > CEILING_PRICE) revert BadLimit();
        (uint32 idx, Round storage r) = _touch(c.asset, c.cadence, c.startTs);
        Limits memory lim = _limits();
        _checkStake(c.stake, lim);
        uint256 reserve = _reservation(r, c.up, c.stake, c.limit, lim);

        Risk memory before = _risk(r);
        if (c.up) r.pendUp += reserve.toUint96();
        else r.pendDown += reserve.toUint96();
        id = ++requestCount;
        EntryRequest storage q = _requests[id];
        q.owner = c.owner;
        q.createdAt = _now40();
        q.round = idx;
        q.stake = c.stake.toUint96();
        q.maxPayout = reserve.toUint96();
        // casting to 'uint32' is safe because the limit is at most 0.95e18, so limit / 1e12 < 1e6.
        // forge-lint: disable-next-line(unsafe-typecast)
        q.maxPriceMicro = uint32(c.limit / 1e12);
        q.sigmaBps = sigmaBps[c.asset];
        q.spread = houseSpread[c.asset];
        // casting to 'uint32' is safe because the skew is at most MAX_SKEW = 0.1e18, so skew / 1e12 <= 1e5.
        // forge-lint: disable-next-line(unsafe-typecast)
        q.skewMicro = uint32(houseSkew[c.asset] / 1e12);
        q.status = RequestStatus.Pending;
        q.up = c.up;
        if (c.agent != address(0)) q.agent = c.agent;
        VAULT.pull(c.owner, c.stake);
        _commit(r, before, c.stake.toInt256(), c.asset);
        emit EntryRequested(
            id,
            idx,
            c.owner,
            c.agent,
            c.up,
            c.stake,
            c.limit,
            reserve,
            q.sigmaBps,
            q.spread,
            uint256(q.skewMicro) * 1e12
        );
    }

    /// @notice Fills a live request at the oracle price 1–3 s after it landed. Anyone may call it (D37).
    function fill(uint64 id, bytes calldata proof) external {
        EntryRequest storage q = _requests[id];
        if (q.status != RequestStatus.Pending) revert NotPending();
        if (block.timestamp > uint256(q.createdAt) + REQUEST_TTL_S) revert RequestExpiredAlready();
        Round storage r = _rounds[q.round];
        if (r.status != RoundStatus.Open) revert RoundClosed();
        Mark memory m = _observe(r, proof, q.createdAt, q.sigmaBps, q.spread);

        Risk memory before = _risk(r);
        if (q.up) r.pendUp -= q.maxPayout;
        else r.pendDown -= q.maxPayout;
        (uint256 price, bool capped) = _liveAsk(r, q.up, m.fairUp, m.spread, uint256(q.skewMicro) * 1e12);
        if (m.diverged || capped || price > uint256(q.maxPriceMicro) * 1e12) {
            q.status = RequestStatus.NotFilled;
            _commit(r, before, -uint256(q.stake).toInt256(), NOT_NEW_RISK);
            _payBack(q.owner, q.agent, q.stake, q.createdAt);
            emit NotFilled(id, false, m.diverged ? 1 : capped ? 3 : 0, price, m.observedMs);
            return;
        }
        _fill(id, q, r, before, price, m.observedMs);
    }

    /// @dev D34: the payout is capped at what the request reserved; any stake that buys nothing comes back now.
    function _fill(
        uint64 id,
        EntryRequest storage q,
        Round storage r,
        Risk memory before,
        uint256 price,
        uint256 observedMs
    ) internal {
        uint256 stake = q.stake;
        uint256 pays = FPM.min(stake * WAD / price, q.maxPayout);
        uint256 cost = FPM.mulWadUp(pays, price);
        if (q.up) r.payUp += pays.toUint96();
        else r.payDown += pays.toUint96();
        r.stakesIn += cost.toUint96();
        r.openStake += cost.toUint96();
        q.status = RequestStatus.Filled;
        uint64 positionId = _newPosition(r, q.round, q.owner, q.up, cost, pays);
        _commit(r, before, -stake.toInt256(), NOT_NEW_RISK);
        if (stake > cost) _payBack(q.owner, q.agent, stake - cost, q.createdAt);
        emit EntryFilled(id, positionId, msg.sender, price, pays, cost, stake - cost, observedMs);
    }

    /// @notice Returns a request's stake in full once nobody filled it within 20 s. Anyone may call it.
    function expire(uint64 id) external {
        EntryRequest storage q = _requests[id];
        if (q.status != RequestStatus.Pending) revert NotPending();
        if (block.timestamp <= uint256(q.createdAt) + REQUEST_TTL_S) revert RequestStillLive();
        q.status = RequestStatus.Expired;
        Round storage r = _rounds[q.round];
        uint256 stake = q.stake;
        if (r.status == RoundStatus.Open) {
            Risk memory before = _risk(r);
            if (q.up) r.pendUp -= q.maxPayout;
            else r.pendDown -= q.maxPayout;
            _commit(r, before, -stake.toInt256(), NOT_NEW_RISK);
        } else {
            // A finished round already released its reservations; only the escrow is left.
            VAULT.commit(HouseVault.Delta(0, 0, 0, -stake.toInt256(), 0), NOT_NEW_RISK);
        }
        _payBack(q.owner, q.agent, stake, q.createdAt);
        emit RequestExpired(id, false);
    }

    // ───────────────────────────── sell back ─────────────────────────────

    /// @notice Asks the house to buy a live position back. By its owner, or an agent the owner allows.
    function requestSellBack(uint64 positionId, uint256 minProceeds) external returns (uint64 id) {
        Position storage p = _positions[positionId];
        if (p.status != PositionStatus.Open) revert PositionNotOpen();
        if (msg.sender != p.owner && !POLICY.isActive(p.owner, msg.sender)) revert NotPositionOwner();
        Round storage r = _rounds[p.round];
        _checkLiveWindow(r.asset, r.startTs, uint256(r.startTs) + r.cadence);
        id = ++sellCount;
        uint64 spread = houseSpread[r.asset];
        _sells[id] =
            SellRequest(positionId, minProceeds.toUint64(), _now40(), sigmaBps[r.asset], RequestStatus.Pending, spread);
        emit SellBackRequested(id, positionId, minProceeds, sigmaBps[r.asset], spread);
    }

    /// @notice Fills a sell-back at fair minus the spread. Anyone may call it; never refused by a cap (D35).
    function fillSellBack(uint64 id, bytes calldata proof) external {
        SellRequest storage s = _sells[id];
        if (s.status != RequestStatus.Pending) revert NotPending();
        if (block.timestamp > uint256(s.createdAt) + REQUEST_TTL_S) revert RequestExpiredAlready();
        Position storage p = _positions[s.position];
        if (p.status != PositionStatus.Open) revert PositionNotOpen();
        Round storage r = _rounds[p.round];
        if (r.status != RoundStatus.Open) revert RoundClosed();
        Mark memory m = _observe(r, proof, s.createdAt, s.sigmaBps, s.spread);
        uint256 price = QuoteMath.bid(p.up ? m.fairUp : WAD - m.fairUp, m.spread, CEILING_PRICE);
        uint256 proceeds = FPM.mulWad(p.payout, price);
        if (m.diverged || proceeds < s.minProceeds || proceeds == 0) {
            s.status = RequestStatus.NotFilled;
            emit NotFilled(id, true, m.diverged ? 1 : 2, price, m.observedMs);
            return;
        }
        Risk memory before = _risk(r);
        if (p.up) r.payUp -= p.payout;
        else r.payDown -= p.payout;
        r.paidOut += proceeds.toUint96();
        r.openStake -= p.stake;
        p.status = PositionStatus.Sold;
        s.status = RequestStatus.Filled;
        _commit(r, before, 0, NOT_NEW_RISK);
        // The vault keeps a failed payment as claimable, with its code, and emits both.
        // forge-lint: disable-next-line(unused-return)
        VAULT.pay(p.owner, proceeds, false, 2);
        emit SoldBack(id, s.position, price, proceeds, m.observedMs);
    }

    /// @notice Closes a sell-back nobody filled within 20 s; nothing changes for the position.
    function expireSellBack(uint64 id) external {
        SellRequest storage s = _sells[id];
        if (s.status != RequestStatus.Pending) revert NotPending();
        if (block.timestamp <= uint256(s.createdAt) + REQUEST_TTL_S) revert RequestStillLive();
        s.status = RequestStatus.Expired;
        emit RequestExpired(id, true);
    }

    // ───────────────────────────── settle, pay, void ─────────────────────────────

    /// @notice Settles a round once both prices are final. Anyone may call it.
    function settle(uint32 idx) external {
        Round storage r = _rounds[idx];
        if (r.status != RoundStatus.Open) revert RoundClosed();
        if (!_trySettle(idx, r)) revert RoundNotOver();
    }

    /// @notice Voids a round whose opening or closing price can never be final. Anyone may call it.
    function voidRound(uint32 idx) external {
        Round storage r = _rounds[idx];
        if (r.status != RoundStatus.Open) revert RoundClosed();
        if (!_tryVoid(idx, r)) revert RoundNotOver();
    }

    /// @notice Finishes a round if it can be (settle or void) and pays up to `budget` positions from its cursor.
    /// @return done True when every position of the round has been handled.
    function payRound(uint32 idx, uint256 budget) external returns (bool done) {
        Round storage r = _rounds[idx];
        if (r.status == RoundStatus.Open && !_tryFinish(idx, r)) revert RoundNotOver();
        if (r.status == RoundStatus.None) revert RoundNotOver();
        (, done) = _payFrom(r, budget);
    }

    /// @notice Pays the given positions what they are owed: a win, or the stake back from a voided round. Finishes
    /// a round first when it can be. Anyone may call it; a position is never paid twice. Losers are skipped.
    function collect(uint64[] calldata positionIds) external {
        for (uint256 i; i < positionIds.length; ++i) {
            Position storage p = _positions[positionIds[i]];
            if (p.status != PositionStatus.Open) continue;
            Round storage r = _rounds[p.round];
            if (r.status == RoundStatus.Open && !_tryFinish(p.round, r)) revert RoundNotOver();
            _settlePosition(r, positionIds[i], p);
        }
    }

    /// @notice The scheduled backstop: finishes and pays every round whose void deadline fell in `hour`, from a
    /// cursor, handling at most `budget` rounds and positions. Anyone may call it, as often as needed.
    function sweep(uint256 hour, uint256 budget) external returns (bool done) {
        uint32[] storage list = _buckets[hour];
        uint256 i = bucketCursor[hour];
        uint256 used = 0;
        while (i < list.length && used < budget) {
            uint32 idx = list[i];
            Round storage r = _rounds[idx];
            // Finishing a round costs one unit, once: a round finished by an earlier call goes straight to paying,
            // so even a budget of one always makes progress.
            if (r.status == RoundStatus.Open) {
                if (!_tryFinish(idx, r)) break;
                ++used;
            }
            (uint256 n, bool roundDone) = _payFrom(r, budget - used);
            used += n;
            if (!roundDone) break;
            ++i;
        }
        bucketCursor[hour] = i;
        emit Swept(hour, i, list.length);
        return i == list.length;
    }

    // ───────────────────────────── House settings ─────────────────────────────

    /// @notice Zero means only the owner sets σ, the half step and the tilt.
    // forge-lint: disable-next-line(missing-zero-check)
    function setHouse(address house_) external {
        if (msg.sender != OWNER) revert NotOwner();
        house = house_;
        emit HouseSet(house_);
    }

    function setSigma(uint8 asset, uint16 bps) external onlyHouse {
        _setSigma(asset, bps);
    }

    function setHalfStep(uint8 asset, uint128 value) external onlyHouse {
        if (asset >= ASSETS) revert BadSeries();
        halfStep[asset] = value;
        emit HalfStepSet(asset, value);
    }

    function setTilt(uint8 asset, uint16 cadence, uint64 value) external onlyHouse {
        _checkSeries(asset, cadence);
        if (value > MAX_TILT) revert OutOfBounds();
        tilt[asset][cadence] = value;
        emit TiltSet(asset, cadence, value);
    }

    function setSpread(uint8 asset, uint64 value) external onlyHouse {
        if (asset >= ASSETS) revert BadSeries();
        if (value < BASE_SPREAD || value > MAX_SPREAD) revert OutOfBounds();
        houseSpread[asset] = value;
        emit SpreadSet(asset, value);
    }

    /// @notice The skew ceiling per asset, in WAD; whole millionths, since a request keeps it in that unit.
    function setSkew(uint8 asset, uint64 value) external onlyHouse {
        if (asset >= ASSETS) revert BadSeries();
        if (value < BASE_SKEW || value > MAX_SKEW || value % 1e12 != 0) revert OutOfBounds();
        houseSkew[asset] = value;
        emit SkewSet(asset, value);
    }

    // ───────────────────────────── views ─────────────────────────────

    function roundId(uint8 asset, uint256 cadence, uint256 startTs) external pure returns (bytes32) {
        return _id(asset, cadence, startTs);
    }

    function rounds(uint32 idx) external view returns (Round memory) {
        return _rounds[idx];
    }

    function positions(uint64 id) external view returns (Position memory) {
        return _positions[id];
    }

    function requests(uint64 id) external view returns (EntryRequest memory) {
        return _requests[id];
    }

    function sells(uint64 id) external view returns (SellRequest memory) {
        return _sells[id];
    }

    function bucket(uint256 hour) external view returns (uint32[] memory) {
        return _buckets[hour];
    }

    function pairOf(uint8 asset) public view returns (uint32) {
        if (asset == 0) return PAIR_0;
        if (asset == 1) return PAIR_1;
        if (asset == 2) return PAIR_2;
        revert BadSeries();
    }

    // ───────────────────────────── internal: rounds ─────────────────────────────

    function _touch(uint8 asset, uint256 cadence, uint256 startTs) internal returns (uint32 idx, Round storage r) {
        bytes32 id = _id(asset, cadence, startTs);
        idx = roundIndex[id];
        if (idx == 0) {
            idx = ++roundCount;
            roundIndex[id] = idx;
            r = _rounds[idx];
            r.status = RoundStatus.Open;
            r.asset = asset;
            // casting is safe: cadence is 300 or 900 and startTs is a recent consensus second.
            // forge-lint: disable-next-line(unsafe-typecast)
            r.cadence = uint16(cadence);
            // forge-lint: disable-next-line(unsafe-typecast)
            r.startTs = uint40(startTs);
            _buckets[(startTs + cadence + VOID_AFTER_S) / 1 hours].push(idx);
            emit RoundOpened(idx, id, asset, cadence, startTs);
        } else {
            r = _rounds[idx];
        }
    }

    function _newPosition(Round storage r, uint32 idx, address owner, bool up, uint256 stake, uint256 pays)
        internal
        returns (uint64 id)
    {
        id = ++positionCount;
        _positions[id] = Position(owner, stake.toUint96(), pays.toUint96(), r.head, idx, PositionStatus.Open, up);
        r.head = id;
        ++r.count;
    }

    function _tryFinish(uint32 idx, Round storage r) internal returns (bool) {
        return _trySettle(idx, r) || _tryVoid(idx, r);
    }

    function _trySettle(uint32 idx, Round storage r) internal returns (bool) {
        (bool ready, bool upWon, uint256 startPrice, uint256 endPrice) = _result(r);
        if (!ready) return false;
        Risk memory before = _risk(r);
        uint256 winners = upWon ? r.payUp : r.payDown;
        r.status = RoundStatus.Settled;
        r.upWon = upWon;
        r.cursor = r.head;
        VAULT.commit(
            HouseVault.Delta(-before.reserved.toInt256(), -before.netCash, -before.open.toInt256(), 0, winners),
            NOT_NEW_RISK
        );
        int256 result = before.netCash - winners.toInt256();
        // The vault emits the fee it paid.
        // forge-lint: disable-next-line(unused-return)
        if (result > 0) VAULT.payHouseFee(result.toUint256());
        emit RoundSettled(idx, upWon, startPrice, endPrice, winners, result);
        return true;
    }

    /// @dev Up wins on end ≥ start, compared exactly at 18 decimals; ready once both prices are final.
    function _result(Round storage r)
        internal
        view
        returns (bool ready, bool upWon, uint256 startPrice, uint256 endPrice)
    {
        uint32 pair = pairOf(r.asset);
        uint256 startDecimals;
        uint256 endDecimals;
        bool startFinal;
        bool endFinal;
        // forge-lint: disable-next-line(unused-return)
        (startPrice, startDecimals,,, startFinal) = GATE.priceAt(pair, r.startTs);
        // forge-lint: disable-next-line(unused-return)
        (endPrice, endDecimals,,, endFinal) = GATE.priceAt(pair, uint256(r.startTs) + r.cadence);
        ready = startFinal && endFinal;
        upWon = _scaled(endPrice, endDecimals) >= _scaled(startPrice, startDecimals);
    }

    function _tryVoid(uint32 idx, Round storage r) internal returns (bool) {
        uint32 pair = pairOf(r.asset);
        if (!GATE.isLost(pair, r.startTs) && !GATE.isLost(pair, uint256(r.startTs) + r.cadence)) return false;
        Risk memory before = _risk(r);
        uint256 refunds = r.openStake;
        r.status = RoundStatus.Voided;
        r.cursor = r.head;
        VAULT.commit(
            HouseVault.Delta(-before.reserved.toInt256(), -before.netCash, -before.open.toInt256(), 0, refunds),
            NOT_NEW_RISK
        );
        emit RoundVoided(idx, refunds);
        return true;
    }

    function _payFrom(Round storage r, uint256 budget) internal returns (uint256 used, bool done) {
        uint64 id = r.cursor;
        while (id != 0 && used < budget) {
            Position storage p = _positions[id];
            uint64 next = p.next;
            _settlePosition(r, id, p);
            id = next;
            ++used;
        }
        r.cursor = id;
        done = id == 0;
    }

    /// @dev Marks the position before the transfer; a failed transfer leaves it claimable in the vault.
    function _settlePosition(Round storage r, uint64 id, Position storage p) internal {
        if (p.status != PositionStatus.Open) return;
        bool refund = r.status == RoundStatus.Voided;
        if (!refund && p.up != r.upWon) return;
        uint256 amount = refund ? p.stake : p.payout;
        p.status = refund ? PositionStatus.Refunded : PositionStatus.Paid;
        int64 code = VAULT.pay(p.owner, amount, true, refund ? 1 : 0);
        if (code != Hts.SUCCESS) p.status = PositionStatus.Claimable;
        emit PositionPaid(id, p.owner, amount, refund, code);
    }

    // ───────────────────────────── internal: prices and caps ─────────────────────────────

    function _nextAsk(Round storage r, uint8 asset, uint256 cadence, bool up, uint256 perSide)
        internal
        view
        returns (uint256)
    {
        // casting to 'uint16' is safe: cadence was checked to be 300 or 900.
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 fairUp = WAD / 2 + tilt[asset][uint16(cadence)];
        (uint256 premium, uint256 discount) = _skew(r, up, perSide, houseSkew[asset]);
        return
            QuoteMath.ask(up ? fairUp : WAD - fairUp, houseSpread[asset], premium, discount, FLOOR_PRICE, CEILING_PRICE);
    }

    /// @dev `capped` when the ceiling holds the ask under the side's fair price plus spread and skew: the House would
    ///      sell a near-certain side below its value, so the fill refuses it (reason 3) instead.
    function _liveAsk(Round storage r, bool up, uint256 fairUp, uint256 spread, uint256 maxSkew)
        internal
        view
        returns (uint256 price, bool capped)
    {
        (uint256 premium, uint256 discount) = _skew(r, up, _limits().perSide, maxSkew);
        uint256 fair = up ? fairUp : WAD - fairUp;
        price = QuoteMath.ask(fair, spread, premium, discount, FLOOR_PRICE, CEILING_PRICE);
        capped = fair + spread + premium > CEILING_PRICE + discount;
    }

    /// @dev Verifies the fill's proof, checks its second, and prices Up at that moment.
    function _observe(Round storage r, bytes calldata proof, uint256 requestedAt, uint256 sigma, uint256 spread)
        internal
        returns (Mark memory m)
    {
        uint256 spot;
        uint256 spotDecimals;
        (spot, spotDecimals, m.observedMs, m.diverged) = GATE.observe(proof, pairOf(r.asset));
        if (m.observedMs < (requestedAt + FILL_FROM_S) * 1000 || m.observedMs >= (requestedAt + FILL_UNTIL_S) * 1000) {
            revert ObservationOutOfWindow(m.observedMs);
        }
        uint256 tau = ((uint256(r.startTs) + r.cadence) * 1000 - m.observedMs) / 1000;
        (m.fairUp, m.spread) = _fairAt(r, _scaled(spot, spotDecimals), sigma, spread, tau);
    }

    /// @dev Fair Up, and the request's spread widened for lag, with `tau` seconds left, against the round's final
    ///      opening price (D38).
    function _fairAt(Round storage r, uint256 spot18, uint256 sigma, uint256 spread, uint256 tau)
        internal
        view
        returns (uint256 fairUp, uint256 withLag)
    {
        // forge-lint: disable-next-line(unused-return)
        (uint256 strike, uint256 strikeDecimals,,,) = GATE.priceAt(pairOf(r.asset), r.startTs);
        uint256 strike18 = _scaled(strike, strikeDecimals);
        uint256 h = FPM.min(halfStep[r.asset], strike18 * MAX_HALF_STEP_BPS / 10_000);
        return LivePricing.fairAndSpread(spot18, strike18, h, sigma * 1e14, tau, spread, LAG_S);
    }

    /// @dev Skew from outcome liabilities: the premium falls on the side whose win would cost the house.
    function _skew(Round storage r, bool up, uint256 perSide, uint256 maxSkew)
        internal
        view
        returns (uint256, uint256)
    {
        uint256 cashIn = r.stakesIn;
        uint256 upCost = uint256(r.payUp) + r.pendUp + r.paidOut;
        uint256 downCost = uint256(r.payDown) + r.pendDown + r.paidOut;
        uint256 upExposure = upCost > cashIn ? upCost - cashIn : 0;
        uint256 downExposure = downCost > cashIn ? downCost - cashIn : 0;
        return up
            ? QuoteMath.skew(upExposure, downExposure, perSide, maxSkew)
            : QuoteMath.skew(downExposure, upExposure, perSide, maxSkew);
    }

    /// @dev How much more net exposure the side can take: perSide − (payouts + pending + paid out − cash in).
    function _sideRoom(Round storage r, bool up, uint256 perSide) internal view returns (uint256) {
        uint256 cost = (up ? uint256(r.payUp) + r.pendUp : uint256(r.payDown) + r.pendDown) + r.paidOut;
        uint256 room = perSide + r.stakesIn;
        return room > cost ? room - cost : 0;
    }

    /// @dev D34: the largest payout this request could fill at, bounded by every cap now; refused if it can't cover
    /// a fill at the caller's own limit.
    function _reservation(Round storage r, bool up, uint256 stake, uint256 maxPrice, Limits memory lim)
        internal
        view
        returns (uint256 reserve)
    {
        uint256 need = FPM.divWadUp(stake, maxPrice);
        if (need > lim.perPosition) revert OverPerPosition(lim.perPosition);
        uint256 side = _sideRoom(r, up, lim.perSide);
        if (need > side) revert HouseSideFull(side);
        uint256 total = VAULT.openRiskRoom();
        if (need > total) revert HouseAtLimit(total);
        reserve = FPM.min(FPM.min(stake * WAD / FLOOR_PRICE, lim.perPosition), FPM.min(side, total));
    }

    /// @dev A round ends one of three ways: Up pays, Down pays, or a void refunds every open stake. In a balanced
    /// book the refunds exceed either side's payouts, so the reservation covers all three (D33).
    function _risk(Round storage r) internal view returns (Risk memory k) {
        uint256 up = uint256(r.payUp) + r.pendUp;
        uint256 down = uint256(r.payDown) + r.pendDown;
        k.reserved = FPM.max(FPM.max(up, down), r.openStake);
        k.netCash = uint256(r.stakesIn).toInt256() - uint256(r.paidOut).toInt256();
        int256 open = k.reserved.toInt256() - k.netCash;
        k.open = open > 0 ? open.toUint256() : 0;
    }

    function _commit(Round storage r, Risk memory before, int256 escrowDelta, uint8 newRiskAsset) internal {
        Risk memory after_ = _risk(r);
        VAULT.commit(
            HouseVault.Delta(
                after_.reserved.toInt256() - before.reserved.toInt256(),
                after_.netCash - before.netCash,
                after_.open.toInt256() - before.open.toInt256(),
                escrowDelta,
                0
            ),
            newRiskAsset
        );
    }

    /// @dev `requestedAt` is the request's time: an agent's unused budget goes back to the day it was taken from.
    function _payBack(address owner, address agent, uint256 amount, uint256 requestedAt) internal {
        // forge-lint: disable-next-line(unused-return)
        VAULT.pay(owner, amount, false, 3);
        if (agent != address(0)) POLICY.giveBack(owner, agent, amount, requestedAt);
    }

    function _limits() internal view returns (Limits memory lim) {
        // forge-lint: disable-next-line(unused-return)
        (lim.perTrade, lim.perPosition, lim.perSide,, lim.minStake) = VAULT.limits();
    }

    function _checkStake(uint256 stake, Limits memory lim) internal pure {
        if (stake < lim.minStake) revert BelowMin(lim.minStake);
        if (stake > lim.perTrade) revert OverPerTrade(lim.perTrade);
    }

    function _checkLiveWindow(uint8 asset, uint256 startTs, uint256 endTs) internal view {
        if (block.timestamp + LIVE_CLOSE_BEFORE_S > endTs) revert RoundLiveClosed();
        if (block.timestamp < startTs) revert RoundLiveNotOpen();
        // forge-lint: disable-next-line(unused-return)
        (,,,, bool isFinal) = GATE.priceAt(pairOf(asset), startTs);
        if (!isFinal) revert RoundLiveNotOpen();
    }

    function _checkSeries(uint8 asset, uint256 cadence) internal pure {
        if (asset >= ASSETS || (cadence != 300 && cadence != 900)) revert BadSeries();
    }

    function _setSigma(uint8 asset, uint16 bps) internal {
        if (asset >= ASSETS) revert BadSeries();
        if (bps < MIN_SIGMA_BPS || bps > MAX_SIGMA_BPS) revert OutOfBounds();
        sigmaBps[asset] = bps;
        emit SigmaSet(asset, bps);
    }

    function _now40() internal view returns (uint40) {
        // casting to 'uint40' is safe: consensus seconds fit 40 bits for 34,000 years.
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint40(block.timestamp);
    }

    function _nextStart(uint256 cadence) internal view returns (uint256) {
        return (block.timestamp / cadence + 1) * cadence;
    }

    function _id(uint8 asset, uint256 cadence, uint256 startTs) internal pure returns (bytes32) {
        return keccak256(abi.encode(asset, cadence, startTs));
    }

    /// @dev Prices to 18 decimals, exactly (Supra's decimals are at most 18).
    function _scaled(uint256 price, uint256 decimals) internal pure returns (uint256) {
        return price * 10 ** (18 - decimals);
    }
}
