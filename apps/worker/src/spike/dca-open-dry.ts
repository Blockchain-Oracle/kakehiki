/**
 * Builds and signs (never sends) the agents role's `DcaScheduler.open` for a House Smart DCA agent, to see which
 * step the relay refuses. Usage: tsx src/spike/dca-open-dry.ts <agent evm address>
 * Needs KAKEHIKI_AGENTS_TESTNET_KEY in the environment.
 */
import {
  DCA_RULES,
  dcaDepositTinybars,
  dcaFirstDue,
  dcaSchedulerAbi,
  JOBS,
  NETWORK_CONFIG,
  SMART_DCA,
  usd,
} from "@kakehiki/core";
import { EVM_CHAINS } from "@kakehiki/hedera";
import { createWalletClient, encodeFunctionData, type Hex, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const agent = process.argv[2] as Hex | undefined;
const key = process.env.KAKEHIKI_AGENTS_TESTNET_KEY;
if (!agent || !key)
  throw new Error("usage: dca-open-dry.ts <agent 0x…> (with KAKEHIKI_AGENTS_TESTNET_KEY set)");
const jobs = JOBS.testnet;
if (!jobs) throw new Error("no jobs deployment");
const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);
const wallet = createWalletClient({
  account,
  chain: EVM_CHAINS.testnet,
  transport: http(NETWORK_CONFIG.testnet.relayUrl),
});
const deposit = dcaDepositTinybars(jobs.reserveGasPrice, SMART_DCA.backstopRuns);
const args = [
  agent,
  usd(0.25),
  5_000n,
  20_000n,
  86_400n,
  BigInt(dcaFirstDue(86_400, 2)),
  usd(1),
  BigInt(DCA_RULES.backstopGas),
] as const;
console.log("args", args.map(String).join(" "), "value", (deposit * 10n ** 10n).toString());
try {
  const request = await wallet.prepareTransactionRequest({
    account,
    chain: EVM_CHAINS.testnet,
    to: jobs.DcaScheduler.address,
    data: encodeFunctionData({ abi: dcaSchedulerAbi, functionName: "open", args }),
    gas: 2_000_000n,
    value: deposit * 10n ** 10n,
  });
  console.log(
    "prepared gas",
    request.gas,
    "maxFee",
    request.maxFeePerGas,
    "nonce",
    request.nonce,
    "type",
    request.type,
  );
  const signed = await wallet.signTransaction(request);
  console.log("signed", signed.length, "bytes of hex");
  if (process.argv[3] === "send") {
    const hash = await wallet.sendRawTransaction({ serializedTransaction: signed });
    console.log("sent", hash);
  }
} catch (error) {
  console.log("refused:", (error as Error).message.split("\n").slice(0, 12).join(" | "));
}
