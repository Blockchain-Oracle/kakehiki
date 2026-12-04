/**
 * S00 spike: reads what testnet actually charged for EVM transactions from the mirror node: gas used,
 * gas limit, the HAPI fee, and what the sending account itself paid (Hashio wraps each EVM transaction
 * and its own operator pays part of the fee). Usage: tsx src/spike/fees.ts <payer 0.0.x> <label=txHash> ...
 */
import { NETWORK_CONFIG } from "@kakehiki/core";

const mirror = `${NETWORK_CONFIG.testnet.mirrorUrl}/api/v1`;
const TINYBAR_PER_HBAR = 100_000_000;

interface ContractResult {
  timestamp?: string;
  gas_used: number;
  gas_limit: number;
  result: string;
}
interface MirrorTransaction {
  charged_tx_fee: number;
  transaction_id: string;
  transfers: { account: string; amount: number }[];
}

const [payer, ...pairs] = process.argv.slice(2);
const hbar = (tinybar: number) => (tinybar / TINYBAR_PER_HBAR).toFixed(4);

for (const arg of pairs) {
  const [label, hash] = arg.split("=");
  const result = (await (await fetch(`${mirror}/contracts/results/${hash}`)).json()) as ContractResult;
  if (!result.timestamp) {
    console.log(`${label}\tno contract result yet for ${hash}`);
    continue;
  }
  const body = (await (await fetch(`${mirror}/transactions?timestamp=${result.timestamp}`)).json()) as {
    transactions?: MirrorTransaction[];
  };
  const tx = body.transactions?.[0];
  if (!tx) {
    console.log(`${label}\tno transaction at ${result.timestamp}`);
    continue;
  }
  const paidBySender = -(tx.transfers.find((t) => t.account === payer)?.amount ?? 0);
  console.log(
    `${label}\t${result.result}\tgas used ${result.gas_used}\tlimit ${result.gas_limit}\tfee ${hbar(tx.charged_tx_fee)} HBAR\tsender paid ${hbar(paidBySender)} HBAR\t${tx.transaction_id}`,
  );
}
