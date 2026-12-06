// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {SafeCastLib} from "solady/utils/SafeCastLib.sol";
import {Hss} from "./libraries/Hss.sol";
import {SwapDesk} from "./libraries/SwapDesk.sol";

/// @title OrderVault
/// @notice Limit orders between HBAR and USDC that fill on SaucerSwap V2. An order's funds sit here until it fills or
/// is cancelled: a buy escrows USDC and fills when HBAR is at or below its price; a sell escrows HBAR and fills when
/// HBAR is at or above it. Anyone may fill an open order (our keeper does, and a Hedera schedule sweeps open orders
/// as a backstop), but a fill always gets at least the order's price, and none runs while the pool is more than
/// MAX_GAP_BPS off Chainlink's price (`pool-oracle-gap`). Fills may be partial; what is left stays open.
///
/// An owner can let an agent place, move and cancel orders for them, each up to a dollar size. An agent spends the
/// owner's USDC under the owner's allowance to this contract, and HBAR the owner left here for it (`depositHbar`).
/// The owner can cancel any of their orders by hand; what's left comes back to their wallet.
contract OrderVault is SwapDesk, ReentrancyGuard {
    using SafeCastLib for uint256;

    enum Status {
        None,
        Open,
        Filled,
        Cancelled
    }

    struct Order {
        address owner;
        bool buyHbar; // true: USDC in, HBAR out
        Status status;
        uint64 limitE8; // dollars per HBAR, 8 decimals
        address placedBy; // the owner or their agent
        uint64 placedAt;
        uint64 expiresAt; // 0: good until cancelled
        uint64 amountIn; // USDC (buy) or tinybars (sell)
        uint64 filledIn;
        uint64 gotOut; // tinybars (buy) or USDC (sell)
    }

    struct Grant {
        uint64 perOrderUsdc; // largest order an agent may place, in dollars (USDC base units)
        uint64 until; // 0: until revoked
    }

    uint256 public constant MAX_SWEEP = 8;
    uint256 public constant MIN_SWEEP_INTERVAL = 300;
    /// @notice Gas for one sweep run: fills of up to MAX_SWEEP orders and the next booking.
    uint256 public immutable SWEEP_GAS;
    uint256 public immutable RESERVE_GAS_PRICE;

    uint256 public orderCount;
    mapping(uint256 id => Order) internal _orders;
    mapping(address owner => mapping(address agent => Grant)) public grants;
    /// @notice HBAR an owner left here for their agent's sell orders.
    mapping(address owner => uint256) public hbarCredit;
    uint256[] internal _open;
    mapping(uint256 id => uint256) internal _openSlot; // index + 1 in _open

    uint256 public sweepInterval;
    uint256 public sweepDeposit;
    address public sweepSchedule;
    uint256 public sweepAt;

    event AgentGranted(address indexed owner, address indexed agent, uint256 perOrderUsdc, uint256 until);
    event HbarCredited(address indexed owner, uint256 amount, uint256 balance);
    event HbarWithdrawn(address indexed owner, uint256 amount, uint256 balance);
    /// @param decisionSeq The agent's decision record (its topic's sequence number); 0 when placed by hand.
    event OrderPlaced(
        uint256 indexed id,
        address indexed owner,
        address indexed placedBy,
        bool buyHbar,
        uint256 limitE8,
        uint256 amountIn,
        uint256 expiresAt,
        uint64 decisionSeq
    );
    event OrderFilled(
        uint256 indexed id, address indexed filler, uint256 amountIn, uint256 amountOut, uint256 filledIn, bool done
    );
    event OrderCancelled(uint256 indexed id, address indexed by, uint256 refund, bool toCredit, uint64 decisionSeq);
    event OrderMoved(uint256 indexed oldId, uint256 indexed newId, uint256 fromE8, uint256 toE8);
    event SweepBooked(address schedule, uint256 at);
    event SweepRan(uint256 tried, uint256 filled);
    event SweepFunded(address indexed by, uint256 amount, uint256 deposit);

    error BadOrder();
    error NotAllowed();
    error NotOpen(Status status);
    error Expired(uint256 at);
    error NotAtPrice(uint256 poolE8, uint256 limitE8);
    error OverAgentSize(uint256 usdc, uint256 cap);
    error CreditShort(uint256 needed, uint256 credit);
    error OnlySelf();
    error ScheduleFailed(int64 code);

    constructor(Venue memory venue, uint256 sweepGas, uint256 reserveGasPrice, uint256 interval) SwapDesk(venue) {
        SWEEP_GAS = sweepGas;
        RESERVE_GAS_PRICE = reserveGasPrice;
        sweepInterval = interval < MIN_SWEEP_INTERVAL ? MIN_SWEEP_INTERVAL : interval;
    }

    receive() external payable {}

    // ── Owners and their agents ────────────────────────────────────────────────────────────────────────────

    /// @notice Lets `agent` place, move and cancel the caller's orders up to `perOrderUsdc` each; 0 revokes.
    function grant(address agent, uint256 perOrderUsdc, uint256 until) external {
        if (agent == address(0)) revert BadOrder();
        grants[msg.sender][agent] = Grant(perOrderUsdc.toUint64(), until.toUint64());
        emit AgentGranted(msg.sender, agent, perOrderUsdc, until);
    }

    /// @notice HBAR the caller leaves here for their agent's sell orders.
    function depositHbar() external payable {
        hbarCredit[msg.sender] += msg.value;
        emit HbarCredited(msg.sender, msg.value, hbarCredit[msg.sender]);
    }

    function withdrawHbar(uint256 amount) external nonReentrant {
        uint256 credit = hbarCredit[msg.sender];
        if (amount > credit) revert CreditShort(amount, credit);
        hbarCredit[msg.sender] = credit - amount;
        _payHbar(msg.sender, amount);
        emit HbarWithdrawn(msg.sender, amount, credit - amount);
    }

    // ── Orders ─────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Places a buy of HBAR with `usdcIn` of `owner`'s USDC (pulled under their allowance to this contract).
    function placeBuy(address owner, uint256 limitE8, uint256 usdcIn, uint256 expiresAt, uint64 decisionSeq)
        external
        nonReentrant
        returns (uint256 id)
    {
        _checkPlacer(owner, usdcIn);
        _pullUsdc(owner, usdcIn);
        id = _place(owner, true, limitE8, usdcIn, expiresAt, decisionSeq);
    }

    /// @notice Places a sell of `tinybarsIn` HBAR: sent with the call by the owner, or taken from the owner's credit
    /// here when an agent places it (or the owner sends no HBAR).
    function placeSell(address owner, uint256 limitE8, uint256 tinybarsIn, uint256 expiresAt, uint64 decisionSeq)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        _checkPlacer(owner, _usdcFor(tinybarsIn, limitE8));
        if (msg.value > 0) {
            if (msg.sender != owner || msg.value != tinybarsIn) revert BadOrder();
        } else {
            _useCredit(owner, tinybarsIn);
        }
        id = _place(owner, false, limitE8, tinybarsIn, expiresAt, decisionSeq);
    }

    /// @notice Cancels an order: by its owner (what's left comes back to their wallet), by an agent they granted (a
    /// sell's HBAR goes back to their credit here, for the next order), or by anyone once it has expired.
    function cancel(uint256 id, uint64 decisionSeq) external nonReentrant {
        Order storage o = _orders[id];
        if (o.status != Status.Open) revert NotOpen(o.status);
        bool byOwner = msg.sender == o.owner;
        bool expired = o.expiresAt != 0 && block.timestamp >= o.expiresAt;
        if (!byOwner && !expired && !_granted(o.owner, msg.sender)) revert NotAllowed();
        _cancel(id, o, !byOwner && !expired, decisionSeq);
    }

    /// @notice An agent's (or the owner's) move: cancels the order and places what's left of it at `newLimitE8`, in
    /// one transaction, so the funds are never out of an order. Reverts if the order filled first.
    function move(uint256 id, uint256 newLimitE8, uint256 expiresAt, uint64 decisionSeq)
        external
        nonReentrant
        returns (uint256 newId)
    {
        Order storage o = _orders[id];
        if (o.status != Status.Open) revert NotOpen(o.status);
        address owner = o.owner;
        bool buyHbar = o.buyHbar;
        uint256 left = o.amountIn - o.filledIn;
        _checkPlacer(owner, buyHbar ? left : _usdcFor(left, newLimitE8));
        uint256 fromE8 = o.limitE8;
        o.status = Status.Cancelled;
        _closeSlot(id);
        emit OrderCancelled(id, msg.sender, 0, false, decisionSeq);
        newId = _place(owner, buyHbar, newLimitE8, left, expiresAt, decisionSeq);
        emit OrderMoved(id, newId, fromE8, newLimitE8);
    }

    /// @notice Fills up to `maxIn` of an order at the pool, paying the owner. Anyone may call it; a fill gets at least
    /// the order's price and is refused while the pool is off Chainlink's price or not at the order's price.
    function fill(uint256 id, uint256 maxIn) external nonReentrant returns (uint256 amountIn, uint256 amountOut) {
        return _fill(id, maxIn);
    }

    /// @notice The sweep's fill, under try/catch. Only this contract calls it.
    function sweepFill(uint256 id) external returns (uint256, uint256) {
        if (msg.sender != address(this)) revert OnlySelf();
        return _fill(id, type(uint256).max);
    }

    // ── The Hedera schedule sweep (HIP-1215) ───────────────────────────────────────────────────────────────

    /// @notice Adds HBAR to the sweep's deposit and books a sweep if none is booked. Anyone may fund it.
    function fundSweep() external payable nonReentrant {
        sweepDeposit += msg.value;
        emit SweepFunded(msg.sender, msg.value, sweepDeposit);
        if (sweepSchedule == address(0) && _open.length > 0) {
            int64 code = _bookSweep();
            if (code != Hss.SUCCESS) revert ScheduleFailed(code);
        }
    }

    /// @notice A sweep run, called by the Hedera Schedule Service as this contract: tries to fill up to MAX_SWEEP
    /// open orders, then books the next run while orders stay open and the deposit lasts.
    function sweep() external nonReentrant {
        if (msg.sender != address(this)) revert OnlySelf();
        sweepSchedule = address(0);
        uint256 n = _open.length < MAX_SWEEP ? _open.length : MAX_SWEEP;
        uint256[] memory ids = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            ids[i] = _open[i];
        }
        uint256 filled = 0;
        for (uint256 i = 0; i < n; i++) {
            if (gasleft() < Hss.RESCHEDULE_GAS + 400_000) break;
            try this.sweepFill{gas: gasleft() - Hss.RESCHEDULE_GAS}(ids[i]) {
                filled++;
            } catch {}
        }
        emit SweepRan(n, filled);
        if (_open.length > 0 && sweepDeposit >= SWEEP_GAS * RESERVE_GAS_PRICE) _bookSweep();
        _chargeSweep();
    }

    // ── Reads ──────────────────────────────────────────────────────────────────────────────────────────────

    function orders(uint256 id) external view returns (Order memory) {
        return _orders[id];
    }

    function openOrders() external view returns (uint256[] memory) {
        return _open;
    }

    // ── Internals ──────────────────────────────────────────────────────────────────────────────────────────

    function _checkPlacer(address owner, uint256 usdcValue) private view {
        if (msg.sender == owner) return;
        Grant memory g = grants[owner][msg.sender];
        if (g.perOrderUsdc == 0 || (g.until != 0 && block.timestamp > g.until)) revert NotAllowed();
        if (usdcValue > g.perOrderUsdc) revert OverAgentSize(usdcValue, g.perOrderUsdc);
    }

    function _granted(address owner, address agent) private view returns (bool) {
        Grant memory g = grants[owner][agent];
        return g.perOrderUsdc != 0 && (g.until == 0 || block.timestamp <= g.until);
    }

    function _useCredit(address owner, uint256 tinybars) private {
        uint256 credit = hbarCredit[owner];
        if (tinybars > credit) revert CreditShort(tinybars, credit);
        hbarCredit[owner] = credit - tinybars;
    }

    function _place(
        address owner,
        bool buyHbar,
        uint256 limitE8,
        uint256 amountIn,
        uint256 expiresAt,
        uint64 decisionSeq
    ) private returns (uint256 id) {
        if (limitE8 == 0 || amountIn == 0 || (expiresAt != 0 && expiresAt <= block.timestamp)) {
            revert BadOrder();
        }
        id = ++orderCount;
        _orders[id] = Order({
            owner: owner,
            buyHbar: buyHbar,
            status: Status.Open,
            limitE8: limitE8.toUint64(),
            placedBy: msg.sender,
            // casting to 'uint64' is safe because a timestamp fits for billions of years
            // forge-lint: disable-next-line(unsafe-typecast)
            placedAt: uint64(block.timestamp),
            expiresAt: expiresAt.toUint64(),
            amountIn: amountIn.toUint64(),
            filledIn: 0,
            gotOut: 0
        });
        _open.push(id);
        _openSlot[id] = _open.length;
        emit OrderPlaced(id, owner, msg.sender, buyHbar, limitE8, amountIn, expiresAt, decisionSeq);
    }

    function _fill(uint256 id, uint256 maxIn) private returns (uint256 amountIn, uint256 amountOut) {
        Order storage o = _orders[id];
        if (o.status != Status.Open) revert NotOpen(o.status);
        if (o.expiresAt != 0 && block.timestamp >= o.expiresAt) revert Expired(o.expiresAt);
        _guardedPrice();
        uint256 poolE8 = poolPriceE8();
        if (o.buyHbar ? poolE8 > o.limitE8 : poolE8 < o.limitE8) revert NotAtPrice(poolE8, o.limitE8);
        uint256 left = o.amountIn - o.filledIn;
        amountIn = maxIn < left ? maxIn : left;
        if (amountIn == 0) revert BadOrder();
        if (o.buyHbar) {
            amountOut = _swapUsdcForHbar(amountIn, _tinybarsFor(amountIn, o.limitE8), o.owner);
        } else {
            amountOut = _swapHbarForUsdc(amountIn, _usdcFor(amountIn, o.limitE8), o.owner);
        }
        o.filledIn += amountIn.toUint64();
        o.gotOut += amountOut.toUint64();
        bool done = o.filledIn == o.amountIn;
        if (done) {
            o.status = Status.Filled;
            _closeSlot(id);
        }
        emit OrderFilled(id, msg.sender, amountIn, amountOut, o.filledIn, done);
    }

    function _cancel(uint256 id, Order storage o, bool toCredit, uint64 decisionSeq) private {
        o.status = Status.Cancelled;
        _closeSlot(id);
        uint256 left = o.amountIn - o.filledIn;
        if (o.buyHbar) {
            _payUsdc(o.owner, left);
            toCredit = false;
        } else if (toCredit) {
            hbarCredit[o.owner] += left;
        } else {
            _payHbar(o.owner, left);
        }
        emit OrderCancelled(id, msg.sender, left, toCredit, decisionSeq);
    }

    function _closeSlot(uint256 id) private {
        uint256 slot = _openSlot[id];
        if (slot == 0) return;
        uint256 last = _open[_open.length - 1];
        _open[slot - 1] = last;
        _openSlot[last] = slot;
        _open.pop();
        delete _openSlot[id];
    }

    function _bookSweep() private returns (int64 code) {
        address schedule;
        uint256 at;
        (code, schedule, at) = Hss.book(block.timestamp + sweepInterval, SWEEP_GAS, abi.encodeCall(this.sweep, ()));
        if (code != Hss.SUCCESS) return code;
        sweepDeposit -= SWEEP_GAS * RESERVE_GAS_PRICE;
        sweepSchedule = schedule;
        sweepAt = at;
        emit SweepBooked(schedule, at);
    }

    function _chargeSweep() private {
        uint256 used = Hss.used(SWEEP_GAS, gasleft());
        uint256 price = tx.gasprice == 0 || tx.gasprice > RESERVE_GAS_PRICE ? RESERVE_GAS_PRICE : tx.gasprice;
        sweepDeposit += SWEEP_GAS * RESERVE_GAS_PRICE - used * price;
    }
}
