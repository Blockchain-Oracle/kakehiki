/**
 * Signing for the account the app acts as, by the path its wallet speaks:
 * - the test account: the key in this browser signs a Hedera transaction and the page submits it;
 * - HashPack and Kabila: the same Hedera transaction, signed and sent in the wallet (HIP-820 over WalletConnect);
 * - MetaMask and EVM phone wallets: an EVM transaction through wagmi (its own connector, or the one over the session).
 *
 * Each is prepared first, then submitted: what is prepared (the native transaction's ID, or the EVM call with the
 * account's nonce) is written down before the wallet is asked, so nothing can be sent twice and a page that closes
 * mid-send can be reconciled (flows/00-shared-money-flow.md). What became of it is the flow's to read
 * (`src/flow/run.ts`), not this file's.
 */

import type { Transaction } from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import type { EvmCall } from "@kakehiki/hedera/outcome";
import type { Address, Hex } from "viem";
import { getTransactionCount, sendTransaction } from "wagmi/actions";
import type { ActiveAccount } from "./active-account";
import { testPrivateKey } from "./test-account";
import { wagmiConfig } from "./wagmi-config";
import { connectedProvider } from "./walletconnect-session";

export type Sdk = typeof import("@hiero-ledger/sdk");

const CHAIN_ID = { testnet: 296, mainnet: 295 } as const satisfies Record<Network, number>;

export function sdk(): Promise<Sdk> {
  return import("@hiero-ledger/sdk");
}

/** Can this account sign a Hedera transaction here (not only an EVM call)? */
export function signsNative(account: ActiveAccount, hederaAccounts: readonly string[]): boolean {
  if (account.source === "test") return true;
  return account.source === "walletconnect" && hederaAccounts.length > 0;
}

/** The network said no before consensus (precheck): nothing ran and nothing was charged. */
export class Refused extends Error {
  constructor(readonly status: string) {
    super(status);
  }
}

export interface Submitted {
  /** The native transaction's ID, or the EVM hash. */
  txId: string;
  /** The result when the signing path saw it (the test key reads the receipt); null when the mirror node must say. */
  result: string | null;
}

export interface Prepared {
  /** A native transaction's ID, fixed before signing; null for an EVM call. */
  txId: string | null;
  /** An EVM call as it is put to the wallet; null for a native transaction. */
  evm: EvmCall | null;
  /** Asks the wallet (or signs with the test key) and sends. Throws `Refused` on a precheck refusal. */
  submit(): Promise<Submitted>;
  /** Lets go of what preparing held, when the action won't be sent. */
  discard(): void;
}

function base64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

/**
 * A Hedera transaction for `account`: `build` gets the SDK and returns the transaction without an ID; this gives it
 * an ID paid by the account and the network's nodes, so the ID is known before anything is signed.
 */
export async function prepareNative(
  account: ActiveAccount,
  network: Network,
  build: (sdk: Sdk) => Transaction,
): Promise<Prepared> {
  if (!account.accountId) throw new Error("No Hedera account to sign for");
  const accountId = account.accountId;
  const hiero = await sdk();
  const client = hiero.Client.forName(network);
  const transactionId = hiero.TransactionId.generate(hiero.AccountId.fromString(accountId));
  const tx = build(hiero).setTransactionId(transactionId).freezeWith(client);
  const id = transactionId.toString();

  const submitTest = async (): Promise<Submitted> => {
    const key = await testPrivateKey();
    if (!key) throw new Error("This browser no longer has the test account's key");
    const signed = await tx.sign(hiero.PrivateKey.fromStringECDSA(key.raw.slice(2)));
    let response: Awaited<ReturnType<typeof signed.execute>>;
    try {
      response = await signed.execute(client);
    } catch (error) {
      if (error instanceof hiero.PrecheckStatusError) throw new Refused(error.status.toString());
      throw error;
    }
    try {
      const receipt = await response.getReceipt(client);
      return { txId: id, result: receipt.status.toString() };
    } catch (error) {
      if (error instanceof hiero.ReceiptStatusError) return { txId: id, result: error.status.toString() };
      // No receipt (a slow node, the connection dropped): the mirror node says what happened.
      return { txId: id, result: null };
    }
  };

  const submitWallet = async (): Promise<Submitted> => {
    const provider = await connectedProvider();
    if (!provider) throw new Error("The wallet isn't connected");
    await provider.hedera_signAndExecuteTransaction({
      signerAccountId: `hedera:${network}:${accountId}`,
      transactionList: base64(tx.toBytes()),
    });
    return { txId: id, result: null };
  };

  return {
    txId: id,
    evm: null,
    submit: async () => {
      try {
        return account.source === "test" ? await submitTest() : await submitWallet();
      } finally {
        client.close();
      }
    },
    discard: () => client.close(),
  };
}

/**
 * An EVM transaction from the account's wagmi connector: a contract call (`data`) or a plain HBAR send (`value`, in
 * weibars). The account's nonce is read first, so the call can be found again even if the wallet's answer is lost.
 */
export async function prepareEvm(
  account: ActiveAccount,
  network: Network,
  call: { to: Address; data?: Hex; value?: bigint; gas?: bigint },
): Promise<Prepared> {
  const { connector, evmAddress } = account;
  if (!connector || !evmAddress) throw new Error("No EVM wallet to sign with");
  const config = wagmiConfig();
  const chainId = CHAIN_ID[network];
  const nonce = await getTransactionCount(config, { address: evmAddress, chainId, blockTag: "pending" });
  const data = call.data ?? "0x";
  const value = call.value ?? BigInt(0);
  return {
    txId: null,
    evm: { from: evmAddress, to: call.to, data, value: value.toString(), nonce },
    submit: async () => {
      const hash = await sendTransaction(config, {
        to: call.to,
        data,
        value,
        gas: call.gas,
        account: evmAddress,
        connector,
        chainId,
      } as never);
      return { txId: hash, result: null };
    },
    discard: () => {},
  };
}

/** A transaction's page on HashScan, by id (`0.0.x@s.n`) or EVM hash. */
export function hashscanTx(network: Network, txId: string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/transaction/${txId}`;
}

/**
 * One message on a topic, by its sequence number. HashScan opens a message only by its consensus timestamp, which
 * our `/r` route looks up on the mirror node before redirecting (app/r/[net]/[topic]/[seq]).
 */
export function hashscanRecord(network: Network, topicId: string, seq: number): string {
  return `/r/${network}/${topicId}/${seq}`;
}

/** A topic on HashScan: its messages, newest first. */
export function hashscanTopic(network: Network, topicId: string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/topic/${topicId}`;
}

export function hashscanAccount(network: Network, id: EntityId | string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/account/${id}`;
}

export function hashscanContract(network: Network, id: EntityId | string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/contract/${id}`;
}

/** A topic message's transaction on HashScan, found by its consensus timestamp (`1796491464.056739104`). */
export function hashscanAt(network: Network, consensus: string): string {
  return `${NETWORK_CONFIG[network].hashscanUrl}/transaction/${consensus}`;
}
