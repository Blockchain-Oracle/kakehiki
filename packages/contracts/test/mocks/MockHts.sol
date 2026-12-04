// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {MockUsdc} from "./MockUsdc.sol";

/// @dev The two HTS system-contract calls the vault makes, etched at 0x167 in tests. Like the real one, a transfer
/// must come from the sender itself and answers with a response code instead of reverting.
contract MockHts {
    int64 internal constant SUCCESS = 22;
    int64 internal constant INVALID_SIGNATURE = 7;

    function associateToken(address, address) external pure returns (int64) {
        return SUCCESS;
    }

    function transferToken(address token, address sender, address recipient, int64 amount) external returns (int64) {
        if (sender != msg.sender || amount < 0) return INVALID_SIGNATURE;
        // forge-lint: disable-next-line(unsafe-typecast)
        return MockUsdc(token).htsTransfer(sender, recipient, uint256(uint64(amount)));
    }
}
