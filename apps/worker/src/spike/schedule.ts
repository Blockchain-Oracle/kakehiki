/**
 * S00 spike: asks SpikeScheduler to schedule a call to itself through the Hedera Schedule Service,
 * then waits for it to run and reports when it ran against the second it was scheduled for, and the
 * schedule's record on the mirror node. Usage: tsx src/spike/schedule.ts <SpikeScheduler address> [delaySeconds]
 */
import { NETWORK_CONFIG } from "@kakehiki/core";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  getAddress,
  type Hex,
  http,
  parseAbi,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "viem/chains";

const scheduler = getAddress(process.argv[2] ?? "");
const delaySeconds = BigInt(process.argv[3] ?? "30");
const key = process.env.HEDERA_TESTNET_OPERATOR_KEY as Hex | undefined;
if (!key) throw new Error("HEDERA_TESTNET_OPERATOR_KEY is not set");

const account = privateKeyToAccount(key);
const transport = http(NETWORK_CONFIG.testnet.relayUrl);
const publicClient = createPublicClient({ chain: hederaTestnet, transport });
const walletClient = createWalletClient({ chain: hederaTestnet, transport, account });
const abi = parseAbi([
  "function scheduleTick(uint256 delaySeconds, uint256 gasLimit) returns (int64, address)",
  "function ticks() view returns (uint256)",
  "function lastTickAt() view returns (uint256)",
  "event Scheduled(int64 code, address schedule, uint256 forSecond)",
]);
const SCHEDULED_GAS = 100_000n;
const WAIT_LIMIT_MS = 180_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const before = await publicClient.readContract({ address: scheduler, abi, functionName: "ticks" });
const estimate = await publicClient.estimateContractGas({
  address: scheduler,
  abi,
  functionName: "scheduleTick",
  args: [delaySeconds, SCHEDULED_GAS],
  account,
});
console.log(`scheduleTick estimate ${estimate}`);
const hash = await walletClient.writeContract({
  address: scheduler,
  abi,
  functionName: "scheduleTick",
  args: [delaySeconds, SCHEDULED_GAS],
  gas: (estimate * 13n) / 10n,
});
const receipt = await publicClient.waitForTransactionReceipt({ hash });
const scheduled = receipt.logs
  .map((log) => {
    try {
      return decodeEventLog({ abi, data: log.data, topics: log.topics });
    } catch {
      return undefined;
    }
  })
  .find((event) => event?.eventName === "Scheduled");
if (scheduled?.eventName !== "Scheduled") throw new Error(`no Scheduled event in ${hash}`);
const { code, schedule, forSecond } = scheduled.args;
console.log(
  `scheduleTick ${receipt.status}, gasUsed ${receipt.gasUsed}, code ${code}, schedule ${schedule}, for ${new Date(Number(forSecond) * 1000).toISOString()} (${hash})`,
);

const started = Date.now();
while (Date.now() - started < WAIT_LIMIT_MS) {
  const now = await publicClient.readContract({ address: scheduler, abi, functionName: "ticks" });
  if (now > before) {
    const at = await publicClient.readContract({ address: scheduler, abi, functionName: "lastTickAt" });
    console.log(
      `tick ran at ${new Date(Number(at) * 1000).toISOString()}: ${Number(at) - Number(forSecond)} s after the scheduled second`,
    );
    break;
  }
  await sleep(2_000);
}

const scheduleNum = BigInt(schedule);
const record = (await (
  await fetch(`${NETWORK_CONFIG.testnet.mirrorUrl}/api/v1/schedules/0.0.${scheduleNum}`)
).json()) as Record<string, unknown>;
console.log(
  "mirror schedule:",
  JSON.stringify({
    id: record.schedule_id,
    created: record.consensus_timestamp,
    executed: record.executed_timestamp,
    expiration: record.expiration_time,
    waitForExpiry: record.wait_for_expiry,
    payer: record.payer_account_id,
  }),
);
