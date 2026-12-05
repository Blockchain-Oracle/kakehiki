// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {SafeCastLib} from "solady/utils/SafeCastLib.sol";
import {Hts} from "./libraries/Hts.sol";

/// @notice The ERC-20 facade calls the vault makes on Circle USDC (an HTS token).
interface IUsdc {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title HouseVault
/// @notice Holds every USDC in Kakehiki (the seed, stakes, escrowed live requests, money owed) and is the only
/// contract that moves it (D33). People and agents' owners approve the vault as spender; the vault pays through the
/// HTS system contract, so a failed payment is kept as a claimable balance with its response code (D31).
///
/// Accounting, in USDC base units:
/// - `reserved`: per open round, the most it could pay: either outcome's payouts with pending live requests
///   counted, or the open stakes a void would refund;
/// - `owed`: settled winners and void refunds not yet paid, plus every claimable balance;
/// - `escrowed`: stakes of live requests waiting for a fill;
/// - `atStake`: net cash taken in by open rounds (stakes minus sell-back proceeds; negative when a sell-back paid
///   out more than its round took in, a loss the NAV shows when the round settles);
/// - `openRisk`: per open round, how much more than its cash in the round could pay.
/// Invariant after every change: `cash ≥ reserved + owed + escrowed`. NAV = cash − atStake − escrowed − owed: the
/// house's own capital, which moves only when a round settles and when the owner deposits or withdraws. Caps are
/// shares of NAV; breakers and pause stop new risk only, never a payment, a void, a refund, a claim or a
/// withdrawal of free capital.
contract HouseVault {
    using SafeCastLib for uint256;

    uint256 internal constant BPS = 10_000;
    uint256 internal constant DAY = 1 days;
    /// @notice Hard bounds the owner sets caps within (D16).
    uint256 public constant MAX_PER_TRADE_BPS = 500;
    uint256 public constant MAX_PER_POSITION_BPS = 1_000;
    uint256 public constant MAX_PER_SIDE_BPS = 1_000;
    uint256 public constant MAX_OPEN_RISK_BPS = 2_500;
    uint256 public constant MIN_MIN_STAKE = 100_000; // $0.10
    uint256 public constant MAX_MIN_STAKE = 5_000_000; // $5
    uint256 public constant MAX_FEE_BPS = 2_000;
    uint256 public constant MAX_FEE_PER_ROUND = 500_000; // $0.50
    /// @notice Breakers: NAV down this share in a day, or under this share of principal, stops new risk.
    uint256 public constant DRAWDOWN_24H_BPS = 2_000;
    uint256 public constant FLOOR_OF_PRINCIPAL_BPS = 7_000;

    struct Caps {
        uint16 perTradeBps;
        uint16 perPositionBps;
        uint16 perSideBps;
        uint16 openRiskBps;
        uint64 minStake;
        uint16 feeBps;
        uint64 feePerRoundCap;
    }

    /// @notice A change the book reports; signed because entries add and exits, settlements and voids remove.
    struct Delta {
        int256 reserved;
        int256 atStake;
        int256 openRisk;
        int256 escrowed;
        uint256 owedAdded;
    }

    address public immutable USDC;
    address public immutable OWNER;
    address public book;
    address public guardian;
    /// @notice The House agent's own account: it runs the keeper and receives the settlement fee (D27, D41).
    address public house;

    uint256 public cash;
    uint256 public reserved;
    uint256 public owed;
    uint256 public escrowed;
    int256 public atStake;
    uint256 public openRisk;
    /// @notice Deposits minus withdrawals: the 70% breaker's reference.
    uint256 public principal;
    uint256 public anchorNav;
    uint256 public anchorAt;
    bool public paused;
    mapping(uint8 asset => bool) public assetPaused;
    /// @notice The House agent's own stop on new risk, for when its running balance is too low to keep the market
    /// (A9). Apart from the guardian's pause, so the House can never lift an emergency stop.
    bool public houseHold;
    mapping(address account => uint256 amount) public claimable;
    Caps public caps;

    event BookSet(address book);
    event RolesSet(address guardian, address house);
    event CapsSet(Caps caps);
    event Paused(uint8 asset, bool all, bool paused);
    event HouseHoldSet(bool held);
    event Deposited(address indexed from, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);
    event Pulled(address indexed from, uint256 amount);
    /// @param kind 0 payout, 1 refund, 2 sell-back proceeds, 3 request refund, 4 house fee, 5 claim
    event Payment(address indexed to, uint256 amount, uint8 kind, int64 code);
    event Claimable(address indexed account, uint256 amount, uint8 kind, int64 code);
    event HouseFee(address indexed house, uint256 surplus, uint256 fee);
    event Committed(uint256 reserved, uint256 owed, uint256 escrowed, int256 atStake, uint256 openRisk, uint256 cash);

    error NotOwner();
    error NotBook();
    error NotGuardian();
    error NotHouse();
    error BookAlreadySet();
    error OutOfBounds();
    error PullFailed();
    error Insolvent(uint256 cash, uint256 locked);
    error MarketsPaused();
    error HouseHolding();
    error HouseDown(uint256 nav, uint256 limit);
    error HouseAtLimit(uint256 openRisk, uint256 cap);
    error NothingToClaim();
    error ClaimFailed(int64 code);
    error OverFree(uint256 amount, uint256 free);
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != OWNER) revert NotOwner();
        _;
    }

    modifier onlyBook() {
        if (msg.sender != book) revert NotBook();
        _;
    }

    /// @param usdc Circle USDC (testnet `0.0.429274`, mainnet `0.0.456858`), never a stand-in on a real network.
    constructor(address usdc, address owner, Caps memory initialCaps) {
        if (usdc == address(0) || owner == address(0)) revert ZeroAddress();
        USDC = usdc;
        OWNER = owner;
        _setCaps(initialCaps);
        // Contracts associate themselves at creation rather than rely on automatic association (spike.md #4).
        Hts.associate(address(this), usdc);
    }

    // ───────────────────────────── views ─────────────────────────────

    /// @notice The house's own capital: everything not at stake, escrowed or owed.
    function nav() public view returns (uint256) {
        int256 v = SafeCastLib.toInt256(cash) - atStake - SafeCastLib.toInt256(escrowed + owed);
        return v > 0 ? SafeCastLib.toUint256(v) : 0;
    }

    /// @notice What the owner may withdraw and what a sell-back or fee may draw on.
    function free() public view returns (uint256) {
        uint256 locked = reserved + owed + escrowed;
        return cash > locked ? cash - locked : 0;
    }

    /// @notice Caps in USDC base units from the current NAV.
    function limits()
        external
        view
        returns (uint256 perTrade, uint256 perPosition, uint256 perSide, uint256 openRiskCap, uint256 minStake)
    {
        uint256 v = nav();
        Caps memory c = caps;
        return (
            v * c.perTradeBps / BPS,
            v * c.perPositionBps / BPS,
            v * c.perSideBps / BPS,
            v * c.openRiskBps / BPS,
            c.minStake
        );
    }

    /// @notice How much more open risk the vault takes before `HouseAtLimit`.
    function openRiskRoom() external view returns (uint256) {
        uint256 cap = nav() * caps.openRiskBps / BPS;
        return cap > openRisk ? cap - openRisk : 0;
    }

    // ───────────────────────────── the book ─────────────────────────────

    /// @notice Takes `amount` from `from` under the allowance `from` gave the vault.
    function pull(address from, uint256 amount) external onlyBook {
        // `from` is the caller of the book, or an owner whose agent `AgentPolicy` allowed: the book never names anyone else.
        // forge-lint: disable-next-line(arbitrary-send-erc20)
        if (!IUsdc(USDC).transferFrom(from, address(this), amount)) revert PullFailed();
        cash += amount;
        emit Pulled(from, amount);
    }

    /// @notice Applies a change the book made. With `newRiskAsset` below 255 the change adds risk on that asset:
    /// pause, breakers and the open-risk cap apply.
    function commit(Delta calldata d, uint8 newRiskAsset) external onlyBook {
        reserved = _add(reserved, d.reserved);
        atStake += d.atStake;
        openRisk = _add(openRisk, d.openRisk);
        escrowed = _add(escrowed, d.escrowed);
        owed += d.owedAdded;
        if (newRiskAsset != type(uint8).max) _checkNewRisk(newRiskAsset);
        _checkSolvent();
        emit Committed(reserved, owed, escrowed, atStake, openRisk, cash);
    }

    /// @notice Pays `amount` to `to`. With `fromOwed` the money was already counted in `owed` (a settled winner or a
    /// void refund); otherwise it comes from free capital (sell-back proceeds, a request's returned stake). A
    /// failed transfer never reverts: the amount becomes claimable by `to`, with the code (D31).
    /// @return code The HTS response code (22 = paid).
    function pay(address to, uint256 amount, bool fromOwed, uint8 kind) external onlyBook returns (int64 code) {
        if (amount == 0) return Hts.SUCCESS;
        code = Hts.transfer(USDC, to, amount);
        if (code == Hts.SUCCESS) {
            cash -= amount;
            if (fromOwed) owed -= amount;
            emit Payment(to, amount, kind, code);
        } else {
            if (!fromOwed) owed += amount;
            claimable[to] += amount;
            emit Claimable(to, amount, kind, code);
        }
        _checkSolvent();
    }

    /// @notice Pays the House agent its settlement fee: a share of the round's realized surplus, capped per round,
    /// never more than free capital (D41). A round the house lost pays nothing.
    function payHouseFee(uint256 surplus) external onlyBook returns (uint256 fee) {
        address to = house;
        if (to == address(0) || surplus == 0) return 0;
        Caps memory c = caps;
        fee = surplus * c.feeBps / BPS;
        if (fee > c.feePerRoundCap) fee = c.feePerRoundCap;
        uint256 available = free();
        if (fee > available) fee = available;
        if (fee == 0) return 0;
        int64 code = Hts.transfer(USDC, to, fee);
        if (code == Hts.SUCCESS) {
            cash -= fee;
            emit Payment(to, fee, 4, code);
        } else {
            owed += fee;
            claimable[to] += fee;
            emit Claimable(to, fee, 4, code);
        }
        emit HouseFee(to, surplus, fee);
    }

    // ───────────────────────────── people ─────────────────────────────

    /// @notice Pays the caller's claimable balance to `to`, an address they name. A failed transfer reverts, so the
    /// balance stays (D41).
    function claim(address to) external {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        int64 code = Hts.transfer(USDC, to, amount);
        if (code != Hts.SUCCESS) revert ClaimFailed(code);
        cash -= amount;
        owed -= amount;
        emit Payment(to, amount, 5, code);
    }

    // ───────────────────────────── owner and guardian ─────────────────────────────

    function setBook(address book_) external onlyOwner {
        if (book != address(0)) revert BookAlreadySet();
        if (book_ == address(0)) revert ZeroAddress();
        book = book_;
        emit BookSet(book_);
    }

    /// @notice Zero means none: no guardian, or no House fee paid.
    // forge-lint: disable-next-line(missing-zero-check)
    function setRoles(address guardian_, address house_) external onlyOwner {
        guardian = guardian_;
        house = house_;
        emit RolesSet(guardian_, house_);
    }

    /// @notice Caps for future entries, within the hard bounds above.
    function setCaps(Caps calldata c) external onlyOwner {
        _setCaps(c);
    }

    function deposit(uint256 amount) external onlyOwner {
        if (!IUsdc(USDC).transferFrom(msg.sender, address(this), amount)) revert PullFailed();
        cash += amount;
        principal += amount;
        anchorNav += amount;
        emit Deposited(msg.sender, amount);
    }

    /// @notice Withdraws free capital only: never money reserved, owed or escrowed.
    function withdraw(address to, uint256 amount) external onlyOwner {
        uint256 available = free();
        if (amount > available) revert OverFree(amount, available);
        int64 code = Hts.transfer(USDC, to, amount);
        if (code != Hts.SUCCESS) revert ClaimFailed(code);
        cash -= amount;
        principal = principal > amount ? principal - amount : 0;
        anchorNav = anchorNav > amount ? anchorNav - amount : 0;
        emit Withdrawn(to, amount);
    }

    /// @notice Pauses new risk on one asset, or on all with `all`. Payments, voids, refunds and claims go on.
    function setPaused(uint8 asset, bool all, bool value) external {
        if (msg.sender != guardian && msg.sender != OWNER) revert NotGuardian();
        if (all) paused = value;
        else assetPaused[asset] = value;
        emit Paused(asset, all, value);
    }

    /// @notice The House stops or resumes new risk by its own choice; the owner can clear it if the House is gone.
    function setHouseHold(bool held) external {
        if (msg.sender != house && msg.sender != OWNER) revert NotHouse();
        houseHold = held;
        emit HouseHoldSet(held);
    }

    // ───────────────────────────── internal ─────────────────────────────

    function _checkNewRisk(uint8 asset) internal {
        if (paused || assetPaused[asset]) revert MarketsPaused();
        if (houseHold) revert HouseHolding();
        uint256 v = nav();
        // The 24-hour anchor rolls forward once a day; deposits and withdrawals move it with the NAV.
        if (block.timestamp >= anchorAt + DAY) {
            anchorNav = v;
            anchorAt = block.timestamp;
        }
        uint256 dayFloor = anchorNav * (BPS - DRAWDOWN_24H_BPS) / BPS;
        if (v < dayFloor) revert HouseDown(v, dayFloor);
        uint256 principalFloor = principal * FLOOR_OF_PRINCIPAL_BPS / BPS;
        if (v < principalFloor) revert HouseDown(v, principalFloor);
        uint256 cap = v * caps.openRiskBps / BPS;
        if (openRisk > cap) revert HouseAtLimit(openRisk, cap);
    }

    function _checkSolvent() internal view {
        uint256 locked = reserved + owed + escrowed;
        if (cash < locked) revert Insolvent(cash, locked);
    }

    function _setCaps(Caps memory c) internal {
        if (
            c.perTradeBps > MAX_PER_TRADE_BPS || c.perPositionBps > MAX_PER_POSITION_BPS
                || c.perSideBps > MAX_PER_SIDE_BPS || c.openRiskBps > MAX_OPEN_RISK_BPS || c.minStake < MIN_MIN_STAKE
                || c.minStake > MAX_MIN_STAKE || c.feeBps > MAX_FEE_BPS || c.feePerRoundCap > MAX_FEE_PER_ROUND
        ) revert OutOfBounds();
        caps = c;
        emit CapsSet(c);
    }

    function _add(uint256 value, int256 delta) internal pure returns (uint256) {
        return delta >= 0 ? value + SafeCastLib.toUint256(delta) : value - SafeCastLib.toUint256(-delta);
    }
}
