/**
 * Signing for the account the app acts as, by the path its wallet speaks:
 * - the test account: the key in this browser signs a Hedera transaction and the page submits it;
 * - HashPack and Kabila: the same Hedera transaction, signed and sent in the wallet (HIP-820 over WalletConnect);
 * - MetaMask and EVM phone wallets: an EVM call through wagmi (its own connector, or the one over the session).
 * Each answer is the transaction's id (`0.0.x@s.n`) or hash (`0x…`), which HashScan opens either way.
 */

import type { Transaction } from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import type { Abi, Address } from "viem";
import { sendTransaction, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import type { ActiveAccount } from "./active-account";
import { readTransactionResult } from "./mirror";
import { testPrivateKey } from "./test-account";
import { wagmiConfig } from "./wagmi-config";
import { connectedProvider } from "./walletconnect-session";

export type Sdk = typeof import("@hiero-ledger/sdk");

const CHAIN_ID = { testnet: 296, mainnet: 295 } as const satisfies Record<Network, number>;
const MIRROR_WAIT_MS = 30_000;

export function sdk(): Promise<Sdk> {
  return import("@hiero-ledger/sdk");
}

/** Can this account sign a Hedera transaction here (not only an EVM call)? */
export function signsNative(account: ActiveAccount, hederaAccounts: readonly string[]): boolean {
  if (account.source === "test") return true;
  return account.source === "walletconnect" && hederaAccounts.length > 0;
}

function base64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

/** Waits for the mirror node to report a transaction the wallet sent; a failure result throws. */
async function confirmed(network: Network, txId: string): Promise<string> {
  const deadline = Date.now() + MIRROR_WAIT_MS;
  for (;;) {
    const result = await readTransactionResult(network, txId).catch(() => null);
    if (result === "SUCCESS") return txId;
    if (result) throw new Error(result);
    if (Date.now() > deadline) throw new Error("Hedera hasn't confirmed it yet · check HashScan");
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

/**
 * Builds, signs and sends a Hedera transaction for `account`, waiting for its result. `build` gets the SDK and returns
 * the transaction without an id; this sets the id (paid by the account), the network's nodes, signs and sends.
 */
export async function executeNative(
  account: ActiveAccount,
  network: Network,
  build: (sdk: Sdk) => Transaction,
): Promise<string> {
  if (!account.accountId) throw new Error("No Hedera account to sign for");
  const hiero = await sdk();
  const client = hiero.Client.forName(network);
  try {
    const transactionId = hiero.TransactionId.generate(hiero.AccountId.fromString(account.accountId));
    const tx = build(hiero).setTransactionId(transactionId).freezeWith(client);
    if (account.source === "test") {
      const key = await testPrivateKey();
      if (!key) throw new Error("This browser no longer has the test account's key");
      const signed = await tx.sign(hiero.PrivateKey.fromStringECDSA(key.raw.slice(2)));
      const receipt = await (await signed.execute(client)).getReceipt(client);
      if (receipt.status.toString() !== "SUCCESS") throw new Error(receipt.status.toString());
      return transactionId.toString();
    }
    const provider = await connectedProvider();
    if (!provider) throw new Error("The wallet isn't connected");
    await provider.hedera_signAndExecuteTransaction({
      signerAccountId: `hedera:${network}:${account.accountId}`,
      transactionList: base64(tx.toBytes()),
    });
    return confirmed(network, transactionId.toString());
  } finally {
    client.close();
  }
}

/** An EVM contract call through the account's wagmi connector, waiting for its receipt. */
export async function writeEvm(
  account: ActiveAccount,
  network: Network,
  call: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[]; gas?: bigint },
): Promise<string> {
  if (!account.connector || !account.evmAddress) throw new Error("No EVM wallet to sign with");
  const config = wagmiConfig();
  const chainId = CHAIN_ID[network];
  const hash = await writeContract(config, {
    ...call,
    args: call.args ?? [],
    account: account.evmAddress,
    connector: account.connector,
    chainId,
  } as never);
  const receipt = await waitForTransactionReceipt(config, { hash, chainId });
  if (receipt.status !== "success") throw new Error("The transaction reverted");
  return hash;
}

/** A plain value transfer from the EVM wallet (HBAR, in weibars), through wagmi, awaited to its receipt. */
export async function sendEvmValue(
  account: ActiveAccount,
  network: Network,
  to: Address,
  weibars: bigint,
): Promise<string> {
  if (!account.connector || !account.evmAddress) throw new Error("No EVM wallet to sign with");
  const config = wagmiConfig();
  const chainId = CHAIN_ID[network];
  const hash = await sendTransaction(config, {
    to,
    value: weibars,
    account: account.evmAddress,
    connector: account.connector,
    chainId,
  } as never);
  const receipt = await waitForTransactionReceipt(config, { hash, chainId });
  if (receipt.status !== "success") throw new Error("The transaction reverted");
  return hash;
}

/** A transaction's page on HashScan, by id (`0.0.x@s.n`) or EVM hash. */
export function hashscanTx(network: Network, txId: string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/transaction/${txId}`;
}

export function hashscanAccount(network: Network, id: EntityId | string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/account/${id}`;
}
