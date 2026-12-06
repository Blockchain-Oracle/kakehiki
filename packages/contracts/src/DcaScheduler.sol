// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {SafeCastLib} from "solady/utils/SafeCastLib.sol";
import {Hss} from "./libraries/Hss.sol";
import {SwapDesk} from "./libraries/SwapDesk.sol";

/// @title DcaScheduler
/// @notice Smart DCA: an owner's agent buys HBAR with the owner's USDC once a period, choosing each buy's size
/// between `minMulBps` and `maxMulBps` of the base size (by price and volatility, off chain), or skipping with a
/// reason. The owner's USDC stays in the owner's wallet under an allowance they can revoke; each buy pulls its slice,
/// swaps it on SaucerSwap V2 and pays the HBAR straight to the owner. Every swap has a floor from Chainlink's price
/// and is refused while the pool is off that price.
///
/// A Hedera schedule (HIP-1215) is the backstop: it is booked for `GRACE` after each due second, and if the agent
/// neither bought nor skipped by then, it buys at the base size itself, then books the next one. Scheduling follows
/// BuidlGuidl's Recurring Buy (MIT): the run is a self-call under try/catch so a failed swap can't undo the next
/// booking, and the plan pre-pays each run's gas from its HBAR deposit, getting back what the run didn't use.
contract DcaScheduler is SwapDesk, ReentrancyGuard {
    using SafeCastLib for uint256;

    struct Plan {
        address owner;
        uint64 base; // USDC per buy at 1×
        uint32 period; // seconds between buys
        bool active;
        address agent; // may buy and skip within the bounds
        uint64 nextDue; // the next buy's due second
        uint16 minMulBps; // smallest buy, in basis points of `base` (5,000 = 0.5×)
        uint16 maxMulBps; // largest buy (20,000 = 2×)
        address nextSchedule; // the booked backstop
        uint64 budgetLeft; // USDC the plan may still spend
        uint32 buys;
        uint64 spent;
        uint64 backstopGas; // gas for one backstop run: its buy and the next booking
        uint256 gasDeposit; // HBAR (tinybars) not yet reserved for a backstop run
    }

    enum StopReason {
        Owner,
        BudgetUsed,
        PullFailed,
        GasDepositUsed,
        ScheduleFailed
    }

    /// @notice How long after a due second the backstop waits for the agent.
    uint256 public constant GRACE = 600;
    /// @notice How early before its due second the agent may act.
    uint256 public constant EARLY = 120;
    uint256 public constant MIN_PERIOD = 600;

    /// @notice HBAR reserved per unit of backstop gas (tinybars), comfortably above the network gas price.
    uint256 public immutable RESERVE_GAS_PRICE;

    uint256 public planCount;
    mapping(uint256 planId => Plan) internal _plans;

    event PlanOpened(
        uint256 indexed planId,
        address indexed owner,
        address indexed agent,
        uint256 base,
        uint256 minMulBps,
        uint256 maxMulBps,
        uint256 period,
        uint256 firstDue,
        uint256 budget,
        uint256 gasDeposit
    );
    event PlanUpdated(
        uint256 indexed planId, address agent, uint256 base, uint256 minMulBps, uint256 maxMulBps, uint256 budgetLeft
    );
    /// @param decisionSeq The agent's decision record (its topic's sequence number); 0 for the backstop.
    event Bought(
        uint256 indexed planId,
        uint256 indexed n,
        uint256 usdcIn,
        uint256 tinybarsOut,
        uint256 priceE8,
        bool byAgent,
        uint64 decisionSeq
    );
    event Skipped(uint256 indexed planId, uint256 due, bytes32 reason, bool byAgent, uint64 decisionSeq);
    event BackstopBooked(uint256 indexed planId, address schedule, uint256 at);
    event BackstopFailed(uint256 indexed planId, uint256 due, bytes reason);
    event GasCharged(uint256 indexed planId, uint256 gas, uint256 gasPrice);
    event GasAdded(uint256 indexed planId, uint256 amount);
    event PlanStopped(uint256 indexed planId, StopReason reason, int64 hssCode, uint256 refund);

    error BadPlan();
    error NotOwner();
    error NotAgent();
    error OnlySelf();
    error PlanNotActive();
    error NotDue(uint256 due);
    error SizeOutOfBounds(uint256 amount, uint256 low, uint256 high);
    error OverBudget(uint256 amount, uint256 left);
    error GasDepositShort(uint256 needed);
    error ScheduleFailed(int64 code);

    constructor(Venue memory venue, uint256 reserveGasPrice) SwapDesk(venue) {
        RESERVE_GAS_PRICE = reserveGasPrice;
    }

    /// @notice Opens a plan for the caller's USDC (approve this contract for `budget` first) and books its first
    /// backstop. `msg.value` is the HBAR deposit for backstop runs; each run reserves `backstopGas × gas price`.
    function open(
        address agent,
        uint256 base,
        uint256 minMulBps,
        uint256 maxMulBps,
        uint256 period,
        uint256 firstDue,
        uint256 budget,
        uint256 backstopGas
    ) external payable nonReentrant returns (uint256 planId) {
        if (
            agent == address(0) || base == 0 || minMulBps == 0 || minMulBps > BPS || maxMulBps < BPS
                || maxMulBps > 4 * BPS || period < MIN_PERIOD || firstDue < block.timestamp || budget < base
                || backstopGas <= Hss.RESCHEDULE_GAS
        ) revert BadPlan();
        if (msg.value < backstopGas * RESERVE_GAS_PRICE) revert GasDepositShort(backstopGas * RESERVE_GAS_PRICE);
        planId = ++planCount;
        Plan storage p = _plans[planId];
        p.owner = msg.sender;
        p.agent = agent;
        p.base = base.toUint64();
        // casting to 'uint16' is safe because both were checked above to be at most 4 * BPS (40,000)
        // forge-lint: disable-next-line(unsafe-typecast)
        p.minMulBps = uint16(minMulBps);
        // forge-lint: disable-next-line(unsafe-typecast)
        p.maxMulBps = uint16(maxMulBps);
        p.period = period.toUint32();
        p.nextDue = firstDue.toUint64();
        p.budgetLeft = budget.toUint64();
        p.backstopGas = backstopGas.toUint64();
        p.gasDeposit = msg.value;
        p.active = true;
        emit PlanOpened(planId, msg.sender, agent, base, minMulBps, maxMulBps, period, firstDue, budget, msg.value);
        int64 code = _bookBackstop(planId, p);
        if (code != Hss.SUCCESS) revert ScheduleFailed(code);
    }

    /// @notice The agent's buy of `usdcIn` (within the plan's bounds and budget). `minTinybars` is the agent's own
    /// floor; the contract's floor from Chainlink applies too. HBAR goes to the owner.
    function buy(uint256 planId, uint256 usdcIn, uint256 minTinybars, uint64 decisionSeq)
        external
        nonReentrant
        returns (uint256 tinybarsOut)
    {
        Plan storage p = _plans[planId];
        _checkAgentTurn(p);
        uint256 low = uint256(p.base) * p.minMulBps / BPS;
        uint256 high = uint256(p.base) * p.maxMulBps / BPS;
        if (usdcIn < low || usdcIn > high) revert SizeOutOfBounds(usdcIn, low, high);
        if (usdcIn > p.budgetLeft) revert OverBudget(usdcIn, p.budgetLeft);
        uint256 priceE8;
        (tinybarsOut, priceE8) = _buy(p, usdcIn, minTinybars);
        _advance(p);
        emit Bought(planId, ++p.buys, usdcIn, tinybarsOut, priceE8, true, decisionSeq);
        if (p.budgetLeft < low) _stop(planId, p, StopReason.BudgetUsed);
    }

    /// @notice The agent passes this period's buy, with its reason; the backstop then won't buy it either.
    function skip(uint256 planId, bytes32 reason, uint64 decisionSeq) external nonReentrant {
        Plan storage p = _plans[planId];
        _checkAgentTurn(p);
        uint256 due = p.nextDue;
        _advance(p);
        emit Skipped(planId, due, reason, true, decisionSeq);
    }

    /// @notice The backstop run, called by the Hedera Schedule Service as this contract. If the period's buy is
    /// still open, buys at the base size; then books the next backstop.
    /// @dev No time check beyond the due second: a scheduled run may see a timestamp a second or two early.
    function backstop(uint256 planId) external nonReentrant {
        if (msg.sender != address(this)) revert OnlySelf();
        Plan storage p = _plans[planId];
        if (!p.active) revert PlanNotActive();
        p.nextSchedule = address(0);
        if (block.timestamp >= p.nextDue) {
            uint256 due = p.nextDue;
            uint256 gasLeft = gasleft();
            uint256 buyGas = gasLeft > Hss.RESCHEDULE_GAS ? gasLeft - Hss.RESCHEDULE_GAS : 0;
            try this.backstopBuy{gas: buyGas}(planId) {}
            catch (bytes memory reason) {
                emit BackstopFailed(planId, due, reason);
                // casting to 'bytes4' is safe because only the selector is compared; shorter data never matches it
                // forge-lint: disable-next-line(unsafe-typecast)
                if (bytes4(reason) == PullFailed.selector) {
                    _stop(planId, p, StopReason.PullFailed);
                    _charge(planId, p);
                    return;
                }
            }
            _advance(p);
        }
        uint256 low = uint256(p.base) * p.minMulBps / BPS;
        if (p.budgetLeft < low) {
            _stop(planId, p, StopReason.BudgetUsed);
        } else if (p.gasDeposit < _reserve(p)) {
            _stop(planId, p, StopReason.GasDepositUsed);
        } else {
            // The last booking of this execution: one after a scheduled run's own fails with 373.
            int64 code = _bookBackstop(planId, p);
            if (code != Hss.SUCCESS) _stop(planId, p, StopReason.ScheduleFailed);
        }
        _charge(planId, p);
    }

    /// @notice The backstop's buy at the base size (or what's left of the budget). Only this contract calls it.
    function backstopBuy(uint256 planId) external {
        if (msg.sender != address(this)) revert OnlySelf();
        Plan storage p = _plans[planId];
        uint256 usdcIn = p.base < p.budgetLeft ? p.base : p.budgetLeft;
        (uint256 tinybarsOut, uint256 priceE8) = _buy(p, usdcIn, 0);
        emit Bought(planId, ++p.buys, usdcIn, tinybarsOut, priceE8, false, 0);
    }

    /// @notice The owner changes the agent, the size bounds or the budget left.
    function update(
        uint256 planId,
        address agent,
        uint256 base,
        uint256 minMulBps,
        uint256 maxMulBps,
        uint256 budgetLeft
    ) external nonReentrant {
        Plan storage p = _plans[planId];
        if (msg.sender != p.owner) revert NotOwner();
        if (!p.active) revert PlanNotActive();
        if (
            agent == address(0) || base == 0 || minMulBps == 0 || minMulBps > BPS || maxMulBps < BPS
                || maxMulBps > 4 * BPS
        ) revert BadPlan();
        p.agent = agent;
        p.base = base.toUint64();
        // casting to 'uint16' is safe because both were checked above to be at most 4 * BPS (40,000)
        // forge-lint: disable-next-line(unsafe-typecast)
        p.minMulBps = uint16(minMulBps);
        // forge-lint: disable-next-line(unsafe-typecast)
        p.maxMulBps = uint16(maxMulBps);
        p.budgetLeft = budgetLeft.toUint64();
        emit PlanUpdated(planId, agent, base, minMulBps, maxMulBps, budgetLeft);
    }

    /// @notice Adds HBAR to a plan's backstop deposit. Anyone may pay; it only ever returns to the owner.
    function addGas(uint256 planId) external payable nonReentrant {
        Plan storage p = _plans[planId];
        if (!p.active) revert PlanNotActive();
        p.gasDeposit += msg.value;
        emit GasAdded(planId, msg.value);
    }

    /// @notice The owner stops the plan: the booked backstop is deleted and the HBAR deposit comes back.
    function stop(uint256 planId) external nonReentrant {
        Plan storage p = _plans[planId];
        if (msg.sender != p.owner) revert NotOwner();
        if (p.active) {
            _stop(planId, p, StopReason.Owner);
        } else {
            uint256 refund = p.gasDeposit;
            p.gasDeposit = 0;
            _payHbar(p.owner, refund);
            emit PlanStopped(planId, StopReason.Owner, 0, refund);
        }
    }

    function plans(uint256 planId) external view returns (Plan memory) {
        return _plans[planId];
    }

    function _checkAgentTurn(Plan storage p) private view {
        if (msg.sender != p.agent) revert NotAgent();
        if (!p.active) revert PlanNotActive();
        if (block.timestamp + EARLY < p.nextDue) revert NotDue(p.nextDue);
    }

    /// @dev Pulls `usdcIn` from the owner and swaps it for HBAR to the owner, at no less than Chainlink's price
    /// less MAX_SLIPPAGE_BPS (or `minTinybars`, if higher).
    function _buy(Plan storage p, uint256 usdcIn, uint256 minTinybars)
        private
        returns (uint256 tinybarsOut, uint256 priceE8)
    {
        priceE8 = _guardedPrice();
        uint256 floor = _less(_tinybarsFor(usdcIn, priceE8), MAX_SLIPPAGE_BPS);
        _pullUsdc(p.owner, usdcIn);
        tinybarsOut = _swapUsdcForHbar(usdcIn, minTinybars > floor ? minTinybars : floor, p.owner);
        p.budgetLeft -= usdcIn.toUint64();
        p.spent += usdcIn.toUint64();
    }

    /// @dev Moves the due second past now: the next period after an on-time buy, or past every missed one.
    function _advance(Plan storage p) private {
        uint256 due = p.nextDue;
        if (block.timestamp < due) {
            due += p.period;
        } else {
            due += ((block.timestamp - due) / p.period + 1) * p.period;
        }
        p.nextDue = due.toUint64();
    }

    function _bookBackstop(uint256 planId, Plan storage p) private returns (int64 code) {
        address schedule;
        uint256 at;
        (code, schedule, at) = Hss.book(p.nextDue + GRACE, p.backstopGas, abi.encodeCall(this.backstop, (planId)));
        if (code != Hss.SUCCESS) return code;
        p.gasDeposit -= _reserve(p);
        p.nextSchedule = schedule;
        emit BackstopBooked(planId, schedule, at);
    }

    function _reserve(Plan storage p) private view returns (uint256) {
        return uint256(p.backstopGas) * RESERVE_GAS_PRICE;
    }

    /// @dev Ends a backstop run: charges the plan the gas the run used, at the network's price (never above the
    /// reserve price), and returns the rest of the run's reservation to its deposit.
    function _charge(uint256 planId, Plan storage p) private {
        uint256 used = Hss.used(p.backstopGas, gasleft());
        uint256 price = tx.gasprice == 0 || tx.gasprice > RESERVE_GAS_PRICE ? RESERVE_GAS_PRICE : tx.gasprice;
        p.gasDeposit += _reserve(p) - used * price;
        emit GasCharged(planId, used, price);
    }

    /// @dev Stops the plan, deletes its booked backstop (getting that reservation back when Hedera confirms) and
    /// returns the deposit to the owner. Called from a backstop run, the run's own reservation is settled after.
    function _stop(uint256 planId, Plan storage p, StopReason reason) private {
        p.active = false;
        int64 code = 0;
        if (p.nextSchedule != address(0)) {
            code = Hss.cancel(p.nextSchedule);
            if (code == Hss.SUCCESS) p.gasDeposit += _reserve(p);
            p.nextSchedule = address(0);
        }
        uint256 refund = 0;
        if (msg.sender != address(this)) {
            refund = p.gasDeposit;
            p.gasDeposit = 0;
            _payHbar(p.owner, refund);
        }
        emit PlanStopped(planId, reason, code, refund);
    }
}
