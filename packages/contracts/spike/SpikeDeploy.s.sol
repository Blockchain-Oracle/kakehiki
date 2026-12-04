// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {IERC20Lite, ISupraOraclePullV2, SpikeBook, SpikeSink} from "./SpikeBook.sol";

/// @notice Deploys the spike contracts to Hedera testnet with the operator key from the environment.
/// Run from packages/contracts: FOUNDRY_PROFILE=spike forge script spike/SpikeDeploy.s.sol --rpc-url hedera_testnet --broadcast
contract SpikeDeploy is Script {
    // Circle testnet USDC 0.0.429274 as its long-zero EVM address; Supra's testnet pull contract.
    address internal constant USDC = 0x0000000000000000000000000000000000068cDa;
    address internal constant SUPRA_PULL = 0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0;

    function run() external returns (SpikeBook book, SpikeSink sink) {
        // SPIKE_TOKEN swaps in the stand-in dollar token (apps/worker/src/spike/stand-in-token.ts) until test USDC arrives.
        address token = vm.envOr("SPIKE_TOKEN", USDC);
        vm.startBroadcast(vm.envUint("HEDERA_TESTNET_OPERATOR_KEY"));
        book = new SpikeBook(IERC20Lite(token), ISupraOraclePullV2(SUPRA_PULL));
        sink = new SpikeSink();
        vm.stopBroadcast();
        console.log("SpikeBook", address(book));
        console.log("SpikeSink", address(sink));
        console.log("associate from constructor: call ok", book.constructorAssociateCallOk());
        console.logInt(book.constructorAssociateCode());
    }
}
