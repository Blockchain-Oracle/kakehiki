// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {SpikeScheduler} from "./SpikeScheduler.sol";

/// @notice Deploys SpikeScheduler on testnet and gives it 20 HBAR to pay for its own scheduled calls.
/// Run from packages/contracts: FOUNDRY_PROFILE=spike forge script spike/SpikeScheduleDeploy.s.sol --rpc-url hedera_testnet --broadcast --skip-simulation
contract SpikeScheduleDeploy is Script {
    uint256 internal constant FUNDING = 20 ether; // 20 HBAR: the relay reads value in 18-decimal weibar.

    function run() external returns (SpikeScheduler scheduler) {
        vm.startBroadcast(vm.envUint("HEDERA_TESTNET_OPERATOR_KEY"));
        scheduler = new SpikeScheduler();
        (bool sent,) = address(scheduler).call{value: FUNDING}("");
        require(sent, "funding failed");
        vm.stopBroadcast();
        console.log("SpikeScheduler", address(scheduler));
    }
}
