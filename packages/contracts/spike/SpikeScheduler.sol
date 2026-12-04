// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @notice Throwaway S00 spike: a contract that schedules a call to itself through the Hedera Schedule Service
/// (HIP-1215), paying for it from its own HBAR, so the spike can time when the call really runs and what it costs.
interface IHederaScheduleServiceLite {
    function scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes memory callData)
        external
        returns (int64 responseCode, address scheduleAddress);
}

contract SpikeScheduler {
    address internal constant HSS = address(0x16b);
    int64 internal constant CALL_FAILED = -1;

    uint256 public ticks;
    uint256 public lastTickAt;
    uint256 public lastScheduledFor;

    event Scheduled(int64 code, address schedule, uint256 forSecond);
    event Ticked(uint256 at, uint256 scheduledFor, address caller);

    receive() external payable {}

    function scheduleTick(uint256 delaySeconds, uint256 gasLimit) external returns (int64 code, address schedule) {
        uint256 forSecond = block.timestamp + delaySeconds;
        (bool callOk, bytes memory ret) = HSS.call(
            abi.encodeCall(
                IHederaScheduleServiceLite.scheduleCall,
                (address(this), forSecond, gasLimit, uint64(0), abi.encodeCall(this.tick, ()))
            )
        );
        if (callOk && ret.length >= 64) (code, schedule) = abi.decode(ret, (int64, address));
        else code = CALL_FAILED;
        lastScheduledFor = forSecond;
        emit Scheduled(code, schedule, forSecond);
    }

    function tick() external {
        ticks += 1;
        lastTickAt = block.timestamp;
        emit Ticked(block.timestamp, lastScheduledFor, msg.sender);
    }
}
