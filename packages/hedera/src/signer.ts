import type { Network } from "@kakehiki/core";
import { agentPolicyAbi, houseVaultAbi, NETWORK_CONFIG, priceGateAbi, roundBookAbi } from "@kakehiki/core";
import {
  type Abi,
  BaseError,
  type ContractFunctionArgs,
  type ContractFunctionName,
  ContractFunctionRevertedError,
  createWalletClient,
  encodeFunctionData,
  type Hex,
  http,
  keccak256,
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";
import { EVM_CHAINS, MAX_TX_GAS, publicClient } from "./evm";
import { minedRevertData, mirrorRevertData } from "./mirror";

/** D32: the estimate plus this margin, never a flat high limit (Hashio wants limit × price held up front). */
export const GAS_MARGIN_PERCENT = 125n;
const RECEIPT_TIMEOUT_MS = 90_000;

/** Lower runs first: a fill has seconds to land, a payout batch can wait. */
export const PRIORITY = { fill: 0, price: 1, expire: 2, settle: 3, pay: 4, admin: 5 } as const;
export type Priority = (typeof PRIORITY)[keyof typeof PRIORITY];

export interface Call<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">> {
  address: Hex;
  abi: A;
  functionName: F;
  args: ContractFunctionArgs<A, "nonpayable" | "payable", F>;
  /** HBAR sent with a payable call, in weibars (`tinybarsToWeibars`). */
  value?: bigint;
  /**
   * A fixed gas limit instead of the relay's estimate, only for calls its simulation gets wrong: a SaucerSwap
   * position mint makes an HTS NFT, and the mirror node's EVM gives it a different serial from the network's,
   * so the estimate reverts with INVALID_NFT_ID while the real call succeeds (spike.md #18).
   */
  gas?: bigint;
}

export type SendResult =
  | {
      kind: "mined";
      hash: Hex;
      success: boolean;
      gasLimit: bigint;
      gasUsed: bigint;
      /** What the network charged, in weibars (gas used × effective price; HIP-1249). */
      feeWeibars: bigint;
      receipt: TransactionReceipt;
    }
  /** The relay's estimate reverted, so nothing was sent: the contract's own error, by name when decoded. */
  | { kind: "refused"; error: string; args?: readonly unknown[] };

export interface SendHooks {
  /**
   * Called with a transaction's hash once it is signed and before it is sent, so the caller can store it first
   * (write-ahead): if the process stops before the receipt, the hash says what may have landed.
   */
  onSigned?: (hash: Hex) => Promise<void>;
}

/** What code that sends needs of a signer; `EvmSigner.observed` gives one that reports each hash it signs. */
export interface Sender {
  readonly network: Network;
  readonly address: Hex;
  send<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    call: Call<A, F>,
    priority: Priority,
  ): Promise<SendResult>;
}

/**
 * One EVM signer per key and network, through the relay. Sends one transaction at a time in priority order,
 * each with the relay's estimate plus 25% (D32), and waits for its receipt before the next, so nonces never race.
 * A call the relay says would revert is never sent: the caller gets the contract's error instead.
 */
export class EvmSigner {
  readonly account: PrivateKeyAccount;
  readonly network: Network;
  private readonly wallet: WalletClient;
  private readonly queue: { priority: number; seq: number; run: () => Promise<void> }[] = [];
  private seq = 0;
  private running = false;

  constructor(network: Network, privateKey: Hex) {
    this.network = network;
    this.account = privateKeyToAccount(privateKey);
    this.wallet = createWalletClient({
      account: this.account,
      chain: EVM_CHAINS[network],
      transport: http(NETWORK_CONFIG[network].relayUrl),
    });
  }

  get address(): Hex {
    return this.account.address;
  }

  /** How many calls are waiting, for health. */
  get backlog(): number {
    return this.queue.length + (this.running ? 1 : 0);
  }

  /** The relay's estimate for a call, or the contract's error if it would revert. */
  async estimate<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    call: Call<A, F>,
  ): Promise<{ gas: bigint } | { error: string; args?: readonly unknown[] }> {
    const data = encodeFunctionData({
      abi: call.abi,
      functionName: call.functionName,
      args: call.args,
    } as never);
    try {
      const gas = await publicClient(this.network).estimateGas({
        account: this.account,
        to: call.address,
        data,
        value: call.value,
      });
      return { gas };
    } catch (error) {
      return explainRevert(this.network, error, call.abi, {
        from: this.account.address,
        to: call.address,
        data,
      });
    }
  }

  send<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    call: Call<A, F>,
    priority: Priority,
    hooks?: SendHooks,
  ): Promise<SendResult> {
    return new Promise((resolve, reject) => {
      this.queue.push({
        priority,
        seq: this.seq++,
        run: () => this.sendNow(call, hooks).then(resolve, reject),
      });
      this.queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
      void this.drain();
    });
  }

  /** This signer, reporting each transaction's hash to `hooks` before it is sent. */
  observed(hooks: SendHooks): Sender {
    return {
      network: this.network,
      address: this.address,
      send: (call, priority) => this.send(call, priority, hooks),
    };
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let next = this.queue.shift(); next; next = this.queue.shift()) await next.run();
    } finally {
      this.running = false;
    }
  }

  private async sendNow<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    call: Call<A, F>,
    hooks?: SendHooks,
  ): Promise<SendResult> {
    let gasLimit: bigint;
    if (call.gas !== undefined) {
      if (call.gas > MAX_TX_GAS)
        return { kind: "refused", error: "OverTransactionGasLimit", args: [call.gas] };
      gasLimit = call.gas;
    } else {
      const estimate = await this.estimate(call);
      if ("error" in estimate) return { kind: "refused", ...estimate };
      if (estimate.gas > MAX_TX_GAS)
        return { kind: "refused", error: "OverTransactionGasLimit", args: [estimate.gas] };
      gasLimit = min((estimate.gas * GAS_MARGIN_PERCENT) / 100n, MAX_TX_GAS);
    }
    const client = publicClient(this.network);
    // What `sendTransaction` does, in its three steps, so the hash is known (and stored) before anything is sent.
    const request = await this.wallet.prepareTransactionRequest({
      account: this.account,
      chain: EVM_CHAINS[this.network],
      to: call.address,
      data: encodeFunctionData({ abi: call.abi, functionName: call.functionName, args: call.args } as never),
      gas: gasLimit,
      value: call.value,
    });
    const serializedTransaction = await this.wallet.signTransaction(request);
    const signed = keccak256(serializedTransaction);
    await hooks?.onSigned?.(signed);
    const hash = await this.wallet.sendRawTransaction({ serializedTransaction });
    if (hash.toLowerCase() !== signed.toLowerCase()) {
      throw new Error(`The relay answered ${hash} for a transaction signed as ${signed}`);
    }
    const receipt = await client.waitForTransactionReceipt({
      hash,
      timeout: RECEIPT_TIMEOUT_MS,
      pollingInterval: 1_000,
    });
    return {
      kind: "mined",
      hash,
      success: receipt.status === "success",
      gasLimit,
      gasUsed: receipt.gasUsed,
      feeWeibars: receipt.gasUsed * receipt.effectiveGasPrice,
      receipt,
    };
  }
}

/**
 * Every market contract's errors: a refusal raised in AgentPolicy or the vault reaches the caller through RoundBook,
 * whose own ABI doesn't name it.
 */
const MARKET_ERRORS = [...roundBookAbi, ...priceGateAbi, ...houseVaultAbi, ...agentPolicyAbi].filter(
  (item) => item.type === "error",
) as Abi;

const isNamed = (abi: Abi, name: string) => abi.some((item) => item.type === "error" && item.name === name);

/**
 * `decodeRevert`, and when the relay dropped the revert data (it answers `CONTRACT_REVERT_EXECUTED`), the mirror
 * node's own run of the same call, decoded against the contract's and every market contract's errors.
 */
export async function explainRevert(
  network: Network,
  error: unknown,
  abi: Abi,
  call: { from: Hex; to: Hex; data: Hex },
): Promise<{ error: string; args?: readonly unknown[] }> {
  const all = [...abi, ...MARKET_ERRORS] as Abi;
  const decoded = decodeRevert(error, all);
  if (isNamed(all, decoded.error)) return decoded;
  const data = await mirrorRevertData(network, call).catch(() => null);
  if (!data) return decoded;
  try {
    const named = new ContractFunctionRevertedError({ abi: all, data, functionName: "" });
    if (named.data?.errorName) return { error: named.data.errorName, args: named.data.args };
  } catch {
    // Not one of the market's errors: keep the relay's message.
  }
  return decoded;
}

/** The error a mined transaction reverted with: by name when it is one of the market's, else as the mirror gives it. */
export async function minedRevert(
  network: Network,
  hash: Hex,
): Promise<{ error: string; args?: readonly unknown[] } | null> {
  const data = await minedRevertData(network, hash);
  if (data === null) return null;
  if (/^0x[0-9a-fA-F]{8}/.test(data)) {
    try {
      const named = new ContractFunctionRevertedError({
        abi: MARKET_ERRORS,
        data: data as Hex,
        functionName: "",
      });
      if (named.data?.errorName) return { error: named.data.errorName, args: named.data.args };
    } catch {
      // Not one of the market's errors: the raw data says what it can.
    }
  }
  return { error: data };
}

/** The contract error's name and arguments from a failed estimate or call, or the relay's message. */
export function decodeRevert(error: unknown, abi: Abi): { error: string; args?: readonly unknown[] } {
  if (error instanceof BaseError) {
    const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError && reverted.data?.errorName) {
      return { error: reverted.data.errorName, args: reverted.data.args };
    }
    // The relay puts the revert data on the RPC error; decode it against the contract's ABI.
    const data = findRevertData(error);
    if (data) {
      try {
        const decoded = new ContractFunctionRevertedError({ abi, data, functionName: "" });
        if (decoded.data?.errorName) return { error: decoded.data.errorName, args: decoded.data.args };
      } catch {
        // Not one of the contract's errors: fall through to the message.
      }
    }
    return { error: error.shortMessage };
  }
  return { error: error instanceof Error ? error.message : String(error) };
}

function findRevertData(error: BaseError): Hex | undefined {
  let found: Hex | undefined;
  error.walk((e) => {
    const data = (e as { data?: unknown }).data;
    if (typeof data === "string" && /^0x[0-9a-fA-F]{8,}$/.test(data)) found = data as Hex;
    return false;
  });
  return found;
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);
