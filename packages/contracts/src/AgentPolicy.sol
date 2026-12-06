// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @title AgentPolicy
/// @notice What an owner lets one of their agents do with the owner's USDC: a cap per trade and per UTC day, the
/// assets and round lengths it may trade, and an expiry. Only the owner registers or revokes. The round book
/// takes from the day's budget when an agent makes a call or a live request, and gives back what a request
/// didn't use (D42). Revoking stops new calls; a request already escrowed is still honoured.
contract AgentPolicy {
    /// @notice One storage slot per (owner, agent).
    struct Policy {
        uint64 perTrade;
        uint64 perDay;
        uint64 spentToday;
        uint32 day;
        uint8 assets; // bit i: asset i (0 BTC, 1 ETH, 2 HBAR)
        uint8 cadences; // bit 0: 5 minutes, bit 1: 15 minutes
        uint16 expiresDay; // UTC day number; 0 never expires
    }

    address public immutable OWNER;
    address public book;
    mapping(address owner => mapping(address agent => Policy)) public policies;

    event AgentSet(
        address indexed owner,
        address indexed agent,
        uint64 perTrade,
        uint64 perDay,
        uint8 assets,
        uint8 cadences,
        uint16 expiresDay
    );
    event BookSet(address book);
    event AgentRevoked(address indexed owner, address indexed agent);
    event BudgetUsed(address indexed owner, address indexed agent, uint256 amount, uint256 spentToday);
    event BudgetReturned(address indexed owner, address indexed agent, uint256 amount, uint256 spentToday);

    error NotOwner();
    error NotBook();
    error BookAlreadySet();
    error ZeroAddress();
    error AgentNotAllowed();
    error AgentExpired();
    error AgentWrongAsset(uint8 asset);
    error AgentWrongCadence(uint256 cadence);
    error AgentOverPerTrade(uint256 amount, uint256 cap);
    error AgentOverPerDay(uint256 amount, uint256 left);

    constructor(address owner) {
        if (owner == address(0)) revert ZeroAddress();
        OWNER = owner;
    }

    function setBook(address book_) external {
        if (msg.sender != OWNER) revert NotOwner();
        if (book != address(0)) revert BookAlreadySet();
        if (book_ == address(0)) revert ZeroAddress();
        book = book_;
        emit BookSet(book_);
    }

    /// @notice The caller (the owner) sets or replaces `agent`'s limits. The day's spending so far is kept.
    function set(address agent, uint64 perTrade, uint64 perDay, uint8 assets, uint8 cadences, uint16 expiresDay)
        external
    {
        Policy storage p = policies[msg.sender][agent];
        p.perTrade = perTrade;
        p.perDay = perDay;
        p.assets = assets;
        p.cadences = cadences;
        p.expiresDay = expiresDay;
        emit AgentSet(msg.sender, agent, perTrade, perDay, assets, cadences, expiresDay);
    }

    /// @notice The owner alone ends an agent's permission at once.
    function revoke(address agent) external {
        delete policies[msg.sender][agent];
        emit AgentRevoked(msg.sender, agent);
    }

    /// @notice True when `agent` may act for `owner` now (any asset); used for sell-backs, which spend no budget.
    function isActive(address owner, address agent) public view returns (bool) {
        Policy memory p = policies[owner][agent];
        return p.perDay != 0 && (p.expiresDay == 0 || _today() <= p.expiresDay);
    }

    /// @notice Checks an agent's call for its owner and takes `amount` from the day's budget.
    function use(address owner, address agent, uint8 asset, uint256 cadence, uint256 amount) external {
        if (msg.sender != book) revert NotBook();
        Policy storage p = policies[owner][agent];
        if (p.perDay == 0) revert AgentNotAllowed();
        uint32 today = _today();
        if (p.expiresDay != 0 && today > p.expiresDay) revert AgentExpired();
        if (p.assets & (uint8(1) << asset) == 0) revert AgentWrongAsset(asset);
        uint8 cadenceBit = cadence == 300 ? 1 : cadence == 900 ? 2 : 0;
        if (p.cadences & cadenceBit == 0) revert AgentWrongCadence(cadence);
        if (amount > p.perTrade) revert AgentOverPerTrade(amount, p.perTrade);
        uint256 spent = p.day == today ? p.spentToday : 0;
        if (spent + amount > p.perDay) revert AgentOverPerDay(amount, p.perDay - spent);
        p.day = today;
        // casting to 'uint64' is safe because spent + amount ≤ perDay, a uint64.
        // forge-lint: disable-next-line(unsafe-typecast)
        p.spentToday = uint64(spent + amount);
        emit BudgetUsed(owner, agent, amount, spent + amount);
    }

    /// @notice Gives back what a request didn't use to the day it was taken from (`usedAt`, the request's time), and only
    /// while that day's spending is still the one kept: a request made before midnight and refunded after it never lowers
    /// the new day's spending. A revoked agent gets nothing back.
    function giveBack(address owner, address agent, uint256 amount, uint256 usedAt) external {
        if (msg.sender != book) revert NotBook();
        Policy storage p = policies[owner][agent];
        if (p.perDay == 0 || p.day != usedAt / 1 days || amount == 0) return;
        // casting to 'uint64' is safe because the result is at most spentToday.
        // forge-lint: disable-next-line(unsafe-typecast)
        p.spentToday = amount >= p.spentToday ? 0 : uint64(p.spentToday - amount);
        emit BudgetReturned(owner, agent, amount, p.spentToday);
    }

    function _today() internal view returns (uint32) {
        // casting to 'uint32' is safe: day numbers fit 32 bits for 11 million years.
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint32(block.timestamp / 1 days);
    }
}
