/**
 * Estimates, through the relay, the gas of what an owner signs for Smart DCA and the Order manager: `open` (which
 * books the first Hedera schedule), `grant` and `depositHbar`, from an account that holds the HBAR the call carries.
 * Usage: tsx src/spike/jobs-gas.ts <owner account 0.0.x>
 */
import { DCA_RULES, dcaSchedulerAbi, JOBS, NETWORK_CONFIG, orderVaultAbi, SMART_DCA } from "@kakehiki/core";
import { publicClient } from "@kakehiki/hedera";
import { encodeFunctionData, type Hex } from "viem";

const owner = process.argv[2];
if (!owner) throw new Error("usage: jobs-gas.ts <owner 0.0.x>");
const jobs = JOBS.testnet;
if (!jobs) throw new Error("no jobs deployment");
const account = (await (
  await fetch(`${NETWORK_CONFIG.testnet.mirrorUrl}/api/v1/accounts/${owner}`)
).json()) as {
  evm_address: Hex;
};
const from = account.evm_address;
const client = publicClient("testnet");
const agent = "0x000000000000000000000000000000000000dEaD" as Hex;
const reserve = BigInt(DCA_RULES.backstopGas) * BigInt(jobs.reserveGasPrice);
const deposit = reserve * BigInt(SMART_DCA.backstopRuns);
const now = BigInt(Math.floor(Date.now() / 1000));

const estimate = async (label: string, to: Hex, data: Hex, tinybars = 0n) => {
  try {
    const gas = await client.estimateGas({ account: from, to, data, value: tinybars * 10n ** 10n });
    console.log(label, gas.toString());
  } catch (error) {
    console.log(label, "reverts:", (error as Error).message.split("\n")[0]);
  }
};

await estimate(
  "open",
  jobs.DcaScheduler.address,
  encodeFunctionData({
    abi: dcaSchedulerAbi,
    functionName: "open",
    args: [
      agent,
      500_000n,
      5_000n,
      20_000n,
      86_400n,
      now + 3_600n,
      5_000_000n,
      BigInt(DCA_RULES.backstopGas),
    ],
  }),
  deposit,
);
await estimate(
  "grant",
  jobs.OrderVault.address,
  encodeFunctionData({ abi: orderVaultAbi, functionName: "grant", args: [agent, 1_000_000n, 0n] }),
);
await estimate(
  "depositHbar",
  jobs.OrderVault.address,
  encodeFunctionData({ abi: orderVaultAbi, functionName: "depositHbar" }),
  100_000_000n,
);
console.log("deposit HBAR", Number(deposit) / 1e8, "reserve HBAR", Number(reserve) / 1e8);
