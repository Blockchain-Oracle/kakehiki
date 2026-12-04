import type { Network } from "@kakehiki/core";
import { NETWORK_CONFIG } from "@kakehiki/core";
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
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";
import { EVM_CHAINS, MAX_TX_GAS, publicClient } from "./evm";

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
   * so the estimate reverts with INVALID_NFT_ID while the real call succeeds (spike.md #19).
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
    try {
      const gas = await publicClient(this.network).estimateGas({
        account: this.account,
        to: call.address,
        data: encodeFunctionData({
          abi: call.abi,
          functionName: call.functionName,
          args: call.args,
        } as never),
        value: call.value,
      });
      return { gas };
    } catch (error) {
      return decodeRevert(error, call.abi);
    }
  }

  send<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    call: Call<A, F>,
    priority: Priority,
  ): Promise<SendResult> {
    return new Promise((resolve, reject) => {
      this.queue.push({
        priority,
        seq: this.seq++,
        run: () => this.sendNow(call).then(resolve, reject),
      });
      this.queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
      void this.drain();
    });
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
    const hash = await this.wallet.sendTransaction({
      account: this.account,
      chain: EVM_CHAINS[this.network],
      to: call.address,
      data: encodeFunctionData({ abi: call.abi, functionName: call.functionName, args: call.args } as never),
      gas: gasLimit,
      value: call.value,
    });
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
