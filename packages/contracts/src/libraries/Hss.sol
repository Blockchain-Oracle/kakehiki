// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @notice Hedera Schedule Service system contract at 0x16b: the HIP-1215 calls our self-scheduling contracts make.
/// None revert on a Hedera node; a failure is a response code other than 22 (SUCCESS).
interface IHederaScheduleService {
    function scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes memory callData)
        external
        returns (int64 responseCode, address scheduleAddress);
    function deleteSchedule(address scheduleAddress) external returns (int64 responseCode);
    function hasScheduleCapacity(uint256 expirySecond, uint256 gasLimit) external view returns (bool hasCapacity);
}

/// @title Hss
/// @notice Booking a call of this contract for a later second, the way BuidlGuidl's Recurring Buy (MIT) does it:
/// probe for a second with capacity (1, 2, 4, 8, 16 s later), book, and keep the schedule's address to delete it.
library Hss {
    IHederaScheduleService internal constant SERVICE = IHederaScheduleService(address(0x16b));
    int64 internal constant SUCCESS = 22;
    uint256 private constant MAX_CAPACITY_DELAY = 16;
    /// @notice Gas a scheduled run keeps back to book the next one: scheduleCall took 1.41M gas on testnet; the
    /// rest covers the capacity probes and bookkeeping (Recurring Buy's measurement).
    uint256 internal constant RESCHEDULE_GAS = 1_600_000;
    /// @notice Gas a run adds to the measure of its own gas for what follows it: a write, an event, the return.
    uint256 internal constant SETTLEMENT_GAS = 40_000;

    /// @dev Books `callData` to this contract at `ideal` or the first later second with capacity.
    function book(uint256 ideal, uint256 gasLimit, bytes memory callData)
        internal
        returns (int64 code, address schedule, uint256 expiry)
    {
        expiry = _secondWithCapacity(ideal, gasLimit);
        (code, schedule) = SERVICE.scheduleCall(address(this), expiry, gasLimit, 0, callData);
    }

    /// @dev Gas a scheduled run has used of its `limit`, with what follows the measure; at most the limit.
    function used(uint256 limit, uint256 left) internal pure returns (uint256) {
        uint256 spent = left >= limit ? 0 : limit - left;
        spent += SETTLEMENT_GAS;
        return spent > limit ? limit : spent;
    }

    function cancel(address schedule) internal returns (int64) {
        if (schedule == address(0)) return 0;
        return SERVICE.deleteSchedule(schedule);
    }

    function _secondWithCapacity(uint256 ideal, uint256 gasLimit) private view returns (uint256) {
        if (SERVICE.hasScheduleCapacity(ideal, gasLimit)) return ideal;
        for (uint256 delay = 1; delay <= MAX_CAPACITY_DELAY; delay *= 2) {
            if (SERVICE.hasScheduleCapacity(ideal + delay, gasLimit)) return ideal + delay;
        }
        return ideal;
    }
}
