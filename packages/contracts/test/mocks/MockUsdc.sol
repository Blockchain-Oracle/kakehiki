// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @dev Circle USDC as an HTS token, for tests only. It behaves the way spike.md #15 measured on testnet:
/// - the ERC-20 facade (`transferFrom`, `transfer`) reverts with no data when a side is frozen or unassociated;
/// - the HTS system contract (the mock etched at 0x167) answers with a response code and moves nothing.
contract MockUsdc {
    int64 public constant SUCCESS = 22;
    int64 public constant ACCOUNT_FROZEN_FOR_TOKEN = 165;
    int64 public constant INSUFFICIENT_TOKEN_BALANCE = 178;
    int64 public constant TOKEN_NOT_ASSOCIATED_TO_ACCOUNT = 184;
    address internal constant HTS = address(0x167);

    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    mapping(address account => uint256) public balanceOf;
    mapping(address owner => mapping(address spender => uint256)) public allowance;
    mapping(address account => bool) public unassociated;
    mapping(address account => bool) public frozen;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
    }

    function setUnassociated(address account, bool value) external {
        unassociated[account] = value;
    }

    function setFrozen(address account, bool value) external {
        frozen[account] = value;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _facadeMove(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount);
        allowance[from][msg.sender] = allowed - amount;
        _facadeMove(from, to, amount);
        return true;
    }

    /// @dev Called by the mock system contract only.
    function htsTransfer(address from, address to, uint256 amount) external returns (int64 code) {
        require(msg.sender == HTS);
        code = _code(from, to, amount);
        if (code == SUCCESS) _move(from, to, amount);
    }

    function _facadeMove(address from, address to, uint256 amount) internal {
        require(_code(from, to, amount) == SUCCESS);
        _move(from, to, amount);
    }

    function _move(address from, address to, uint256 amount) internal {
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }

    function _code(address from, address to, uint256 amount) internal view returns (int64) {
        if (unassociated[from] || unassociated[to]) return TOKEN_NOT_ASSOCIATED_TO_ACCOUNT;
        if (frozen[from] || frozen[to]) return ACCOUNT_FROZEN_FOR_TOKEN;
        if (balanceOf[from] < amount) return INSUFFICIENT_TOKEN_BALANCE;
        return SUCCESS;
    }
}
