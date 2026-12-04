/**
 * S00 spike: how old a Supra proof can be and still verify on testnet. Fetches four proofs one second
 * apart (each with its own, never-submitted Merkle root, so Supra checks the committee signature in full),
 * then submits one at 1, 5, 15 and 60 minutes old through SpikeBook.recordProofOwn.
 * Usage: tsx src/spike/proof-age.ts <SpikeBook address>
 */
import { NETWORK_CONFIG, SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, type SupraProof } from "@kakehiki/hedera";
import { createPublicClient, createWalletClient, getAddress, type Hex, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "viem/chains";

const book = getAddress(process.argv[2] ?? "");
const key = process.env.HEDERA_TESTNET_OPERATOR_KEY as Hex | undefined;
if (!key) throw new Error("HEDERA_TESTNET_OPERATOR_KEY is not set");

const account = privateKeyToAccount(key);
const transport = http(NETWORK_CONFIG.testnet.relayUrl);
const publicClient = createPublicClient({ chain: hederaTestnet, transport });
const walletClient = createWalletClient({ chain: hederaTestnet, transport, account });
const bookAbi = parseAbi(["function recordProofOwn(bytes proof)"]);
const AGES_MIN = [1, 5, 15, 60] as const;
const pairs = Object.values(SUPRA_PAIRS);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const proofs: SupraProof[] = [];
for (const _ of AGES_MIN) {
  proofs.push(await fetchSupraProof("testnet", pairs));
  await sleep(1_100);
}
const roots = new Set(proofs.map((p) => p.proofBytes.slice(0, 400)));
console.log(new Date().toISOString(), `fetched ${proofs.length} proofs, ${roots.size} distinct heads`);

for (const [index, ageMin] of AGES_MIN.entries()) {
  const proof = proofs[index];
  if (!proof) continue;
  const proofTime = Math.min(...proof.observations.map((o) => o.timestampMs));
  const dueAt = proofTime + ageMin * 60_000;
  await sleep(Math.max(0, dueAt - Date.now()));
  const ageS = Math.round((Date.now() - proofTime) / 1000);
  try {
    const estimate = await publicClient.estimateContractGas({
      address: book,
      abi: bookAbi,
      functionName: "recordProofOwn",
      args: [proof.proofBytes],
      account,
    });
    const hash = await walletClient.writeContract({
      address: book,
      abi: bookAbi,
      functionName: "recordProofOwn",
      args: [proof.proofBytes],
      gas: (estimate * 12n) / 10n,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(
      new Date().toISOString(),
      `age ${ageS}s: ${receipt.status}, gasUsed ${receipt.gasUsed}, ${hash}`,
    );
  } catch (error) {
    console.log(
      new Date().toISOString(),
      `age ${ageS}s: rejected: ${(error as { shortMessage?: string }).shortMessage ?? String(error)}`,
    );
  }
}
