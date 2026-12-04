// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {SafeCastLib} from "solady/utils/SafeCastLib.sol";

/// @notice The two Hedera Token Service system-contract calls the vault makes (address 0x167). Both answer with a
/// response code instead of reverting, so a failed payment can be recorded with its reason (D31, spike.md #15):
/// 22 SUCCESS, 184 TOKEN_NOT_ASSOCIATED_TO_ACCOUNT, 165 ACCOUNT_FROZEN_FOR_TOKEN.
interface IHederaTokenService {
    function associateToken(address account, address token) external returns (int64 responseCode);
    function transferToken(address token, address sender, address recipient, int64 amount)
        external
        returns (int64 responseCode);
}

library Hts {
    address internal constant SYSTEM_CONTRACT = address(0x167);
    int64 internal constant SUCCESS = 22;
    /// @notice Our own code for a call that reverted or answered with fewer than 32 bytes.
    int64 internal constant CALL_FAILED = -1;

    /// @notice Associates `account` (this contract) with `token`; returns the response code.
    function associate(address account, address token) internal returns (int64) {
        (bool ok, bytes memory ret) =
            SYSTEM_CONTRACT.call(abi.encodeCall(IHederaTokenService.associateToken, (account, token)));
        return _code(ok, ret);
    }

    /// @notice Moves `amount` of `token` from this contract to `to`; returns the response code, never reverts.
    function transfer(address token, address to, uint256 amount) internal returns (int64) {
        (bool ok, bytes memory ret) = SYSTEM_CONTRACT.call(
            abi.encodeCall(IHederaTokenService.transferToken, (token, address(this), to, SafeCastLib.toInt64(amount)))
        );
        return _code(ok, ret);
    }

    function _code(bool ok, bytes memory ret) private pure returns (int64) {
        return ok && ret.length >= 32 ? abi.decode(ret, (int64)) : CALL_FAILED;
    }
}
