/**
 * S00 spike: records live Supra proofs through SpikeBook on testnet and answers three questions:
 * 1. the gas of a three-pair record;
 * 2. what Supra's pull contract returns for a proof older than the value it already stores;
 * 3. whether a contract can read an older proof's own values safely (and that a forged one still reverts).
 * Usage: tsx src/spike/record-price.ts <SpikeBook address>
 */
import { NETWORK_CONFIG, SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, type SupraProof } from "@kakehiki/hedera";
import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  decodeEventLog,
  encodeAbiParameters,
  getAddress,
  type Hex,
  http,
  parseAbi,
  parseAbiParameters,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "viem/chains";

const book = getAddress(process.argv[2] ?? "");
const key = process.env.HEDERA_TESTNET_OPERATOR_KEY as Hex | undefined;
if (!key) throw new Error("HEDERA_TESTNET_OPERATOR_KEY is not set");

const account = privateKeyToAccount(key);
const transport = http(NETWORK_CONFIG.testnet.relayUrl);
const publicClient = createPublicClient({ chain: hederaTestnet, transport });
const walletClient = createWalletClient({ chain: hederaTestnet, transport, account });

const bookAbi = parseAbi([
  "function recordPrice(bytes proof)",
  "function recordProofOwn(bytes proof)",
  "event PriceRecorded(uint256 indexed pair, uint256 price, uint256 timestampMs, uint256 round)",
  "event OwnPriceRecorded(uint256 indexed pair, uint256 price, uint256 timestampMs, uint256 round)",
]);
const proofLayout = parseAbiParameters(
  "((uint64,bytes32,uint256[2],((uint32,uint128,uint64,uint16,uint64)[],bytes32[],bool[]))[])",
);
const FALLBACK_GAS = 1_200_000n;
const pairs = Object.values(SUPRA_PAIRS);
type Method = "recordPrice" | "recordProofOwn";

function btcTime(proof: SupraProof): string {
  const btc = proof.observations.find((o) => o.pair === SUPRA_PAIRS.BTC);
  return btc ? new Date(btc.timestampMs).toISOString() : "none";
}

async function send(label: string, method: Method, proofBytes: Hex): Promise<void> {
  let gas = FALLBACK_GAS;
  try {
    const estimate = await publicClient.estimateContractGas({
      address: book,
      abi: bookAbi,
      functionName: method,
      args: [proofBytes],
      account,
    });
    gas = (estimate * 12n) / 10n;
    console.log(`${label} estimate ${estimate}`);
  } catch (error) {
    console.log(
      `${label} estimate reverted: ${(error as { shortMessage?: string }).shortMessage ?? String(error)}`,
    );
    return;
  }
  const hash = await walletClient.writeContract({
    address: book,
    abi: bookAbi,
    functionName: method,
    args: [proofBytes],
    gas,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const btc = receipt.logs
    .map((log) => {
      try {
        return decodeEventLog({ abi: bookAbi, data: log.data, topics: log.topics });
      } catch {
        return undefined;
      }
    })
    .find((event) => event && "pair" in event.args && event.args.pair === BigInt(SUPRA_PAIRS.BTC));
  const returned =
    btc && "timestampMs" in btc.args ? new Date(Number(btc.args.timestampMs)).toISOString() : "none";
  console.log(
    `${label} ${receipt.status} gasUsed ${receipt.gasUsed} limit ${gas} BTC time recorded ${returned} ${hash}`,
  );
}

/** Changes the BTC price inside the proof without touching its signature or Merkle path. */
function forgeBtcPrice(proofBytes: Hex): Hex {
  const [[committees]] = decodeAbiParameters(proofLayout, proofBytes);
  const forged = committees.map(([committeeId, root, sigs, [feeds, merkleProof, flags]]) => {
    const changed = feeds.map((feed) =>
      feed[0] === SUPRA_PAIRS.BTC ? ([feed[0], feed[1] + 1n, feed[2], feed[3], feed[4]] as const) : feed,
    );
    return [committeeId, root, sigs, [changed, merkleProof, flags]] as const;
  });
  return encodeAbiParameters(proofLayout, [[forged]]);
}

const older = await fetchSupraProof("testnet", pairs);
await new Promise((resolve) => setTimeout(resolve, 4_000));
const newer = await fetchSupraProof("testnet", pairs);
console.log(`older proof BTC time ${btcTime(older)}, newer proof BTC time ${btcTime(newer)}`);

await send("1 recordPrice(newer):", "recordPrice", newer.proofBytes);
await send("2 recordPrice(older):", "recordPrice", older.proofBytes);
await send("3 recordProofOwn(older):", "recordProofOwn", older.proofBytes);
await send("4 recordProofOwn(older, BTC price +1):", "recordProofOwn", forgeBtcPrice(older.proofBytes));
