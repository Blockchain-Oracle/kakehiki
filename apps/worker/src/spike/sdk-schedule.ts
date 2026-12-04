/**
 * S00 spike: the void backstop's path (PLAN D25): the worker schedules a contract call with the SDK
 * (`ScheduleCreate` of a `ContractExecute`, executed at a set second by the network). Schedules two
 * calls for the same second, one that succeeds and one that reverts, waits for them to run, then reads
 * each schedule's creation fee and the executed call's result, gas and fee from the mirror node.
 *
 * Usage: tsx src/spike/sdk-schedule.ts <contract id that succeeds: SpikeSink> <contract id that reverts: SpikeBook>
 * Also schedules a 1-tinybar transfer to the operator itself, to compare a schedule's creation fee by kind.
 */

import {
  Client,
  ContractExecuteTransaction,
  PrivateKey,
  ScheduleCreateTransaction,
  Timestamp,
  type Transaction,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { NETWORK_CONFIG } from "@kakehiki/core";
import { encodeFunctionData, hexToBytes, parseAbi } from "viem";

const DELAY_SECONDS = 25;
/** SPIKE_CALL_GAS compares the creation fee across the scheduled call's gas limit. */
const CALL_GAS = Number(process.env.SPIKE_CALL_GAS ?? 200_000);
const MAX_ATTEMPTS = 30;
const POLL_MS = 3_000;
const MIRROR_SETTLE_MS = 8_000;
const TINYBAR_PER_HBAR = 1e8;

const [okContract, revertContract] = process.argv.slice(2);
if (!okContract || !revertContract)
  throw new Error("usage: sdk-schedule.ts <ok contract id> <revert contract id>");
const operatorId = process.env.HEDERA_TESTNET_OPERATOR_ID;
const operatorKey = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!operatorId || !operatorKey) throw new Error("HEDERA_TESTNET_OPERATOR_ID/KEY are not set");
const client = Client.forTestnet()
  .setOperator(operatorId, PrivateKey.fromStringECDSA(operatorKey))
  .setMaxAttempts(MAX_ATTEMPTS);
const mirror = NETWORK_CONFIG.testnet.mirrorUrl;

const abi = parseAbi([
  "function ping() pure returns (uint256)",
  "function payout(address[] to, uint256[] amounts)",
]);
// SpikeSink.ping() returns 1; SpikeBook.payout with one recipient and no amounts reads past the array and reverts.
function contractCall(contract: string, data: `0x${string}`): Transaction {
  return new ContractExecuteTransaction()
    .setContractId(contract)
    .setGas(CALL_GAS)
    .setFunctionParameters(hexToBytes(data));
}
const calls: { label: string; inner: Transaction }[] = [
  { label: "succeeds", inner: contractCall(okContract, encodeFunctionData({ abi, functionName: "ping" })) },
  {
    label: "reverts",
    inner: contractCall(
      revertContract,
      encodeFunctionData({
        abi,
        functionName: "payout",
        args: [["0xEcf11A7d4eb3BB72D6eC78b6A2755581ff421990"], []],
      }),
    ),
  },
  {
    label: "transfer",
    inner: new TransferTransaction().addHbarTransfer(operatorId, -1).addHbarTransfer(operatorId, 1),
  },
];

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${mirror}${path}`);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

type MirrorTx = {
  result: string;
  charged_tx_fee: number;
  transaction_id: string;
  consensus_timestamp: string;
};

const runAt = Math.floor(Date.now() / 1000) + DELAY_SECONDS;
const scheduled: { label: string; scheduleId: string }[] = [];
for (const call of calls) {
  const response = await new ScheduleCreateTransaction()
    .setScheduledTransaction(call.inner)
    .setExpirationTime(new Timestamp(runAt, 0))
    .setWaitForExpiry(true)
    .setScheduleMemo(`kakehiki spike ${call.label}`)
    .execute(client);
  const record = await response.getRecord(client);
  const scheduleId = record.receipt.scheduleId?.toString() ?? "none";
  console.log(
    `schedule (${call.label}) ${scheduleId}: ${record.receipt.status} · fee ${record.transactionFee.toString()} · ${response.transactionId.toString()}`,
  );
  scheduled.push({ label: call.label, scheduleId });
}
client.close();

console.log(`waiting for second ${runAt} (${new Date(runAt * 1000).toISOString()})`);
for (const { label, scheduleId } of scheduled) {
  let executed: string | null = null;
  while (!executed) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    executed = (await getJson<{ executed_timestamp: string | null }>(`/api/v1/schedules/${scheduleId}`))
      .executed_timestamp;
  }
  await new Promise((resolve) => setTimeout(resolve, MIRROR_SETTLE_MS));
  const tx = (await getJson<{ transactions: MirrorTx[] }>(`/api/v1/transactions?timestamp=${executed}`))
    .transactions[0];
  const result = await getJson<{ gas_used: number; error_message: string | null }>(
    `/api/v1/contracts/results/${tx?.transaction_id.replace(/@/, "-").replace(/\.(\d+)$/, "-$1") ?? ""}`,
  ).catch(() => null);
  const lateMs = Math.round((Number(executed) - runAt) * 1000);
  console.log(
    `executed (${label}) at ${executed} (${lateMs} ms after the second): ${tx?.result} · fee ${(
      (tx?.charged_tx_fee ?? 0) / TINYBAR_PER_HBAR
    ).toFixed(
      8,
    )} HBAR · gas used ${result?.gas_used ?? "?"}${result?.error_message ? ` · error ${result.error_message}` : ""}`,
  );
}
