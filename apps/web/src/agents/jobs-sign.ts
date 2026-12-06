/**
 * What an owner signs for Smart DCA and the Order manager, on their own wallet's path (`wallet/sign.ts`): the plan on
 * DcaScheduler (with the HBAR deposit its Hedera schedule backstop draws on), adding to that deposit, stopping it; the
 * grant on the order vault, HBAR left there for sells, and cancelling an order by hand. The USDC limit each contract
 * draws on is `setSpendingLimit` with the contract named.
 */
import {
  DCA_RULES,
  dcaSchedulerAbi,
  JOBS,
  type JobsDeployment,
  type Network,
  orderVaultAbi,
  SMART_DCA,
  USDC_DECIMALS,
} from "@kakehiki/core";
import { encodeFunctionData, type Hex, hexToBytes } from "viem";
import { estimateGas } from "wagmi/actions";
import type { Signer } from "@/wallet/account-actions";
import { type Prepared, prepareEvm, prepareNative } from "@/wallet/sign";
import { wagmiConfig } from "@/wallet/wagmi-config";

const UNIT = 10 ** USDC_DECIMALS;
const WEIBARS_PER_TINYBAR = BigInt(10) ** BigInt(10);
const CHAIN_ID = { testnet: 296, mainnet: 295 } as const;

/**
 * Gas when the relay can't estimate for this account (an Ed25519 account has no EVM key to simulate from), measured
 * on testnet on 6 Dec: `open` 1.71M (it books the plan's first Hedera schedule), `grant` 50k, `depositHbar` 49k.
 * Hedera charges at least 80% of a limit, so each is the measure plus about 15%.
 */
const FALLBACK_GAS = {
  open: 2_000_000,
  grant: 60_000,
  depositHbar: 60_000,
  addGas: 70_000,
  stop: 1_200_000,
  cancel: 900_000,
  withdrawHbar: 80_000,
} as const;
type JobCall = keyof typeof FALLBACK_GAS;

export function jobsOn(network: Network): JobsDeployment {
  const jobs = JOBS[network];
  if (!jobs) throw new Error("Smart DCA and orders aren't on this network yet");
  return jobs;
}

/** The HBAR deposit a new plan pays ahead: its backstop runs at the contract's reserve gas price, in tinybars. */
export function dcaDepositTinybars(network: Network): bigint {
  const jobs = jobsOn(network);
  return BigInt(DCA_RULES.backstopGas) * BigInt(jobs.reserveGasPrice) * BigInt(SMART_DCA.backstopRuns);
}

/** The relay's estimate plus 20% for this account's call, or the measured fallback. */
async function gasFor(signer: Signer, to: Hex, data: Hex, value: bigint, call: JobCall): Promise<number> {
  const from = signer.account.evmAddress;
  if (from) {
    try {
      const gas = await estimateGas(wagmiConfig(), {
        account: from,
        to,
        data,
        value: value * WEIBARS_PER_TINYBAR,
        chainId: CHAIN_ID[signer.network],
      } as never);
      return Math.ceil(Number(gas) * 1.2);
    } catch {
      // The relay says it would revert from here, or can't simulate this account: the wallet shows the real answer.
    }
  }
  return FALLBACK_GAS[call];
}

async function send(
  signer: Signer,
  contract: { id: string; address: Hex },
  data: Hex,
  call: JobCall,
  tinybars = BigInt(0),
): Promise<Prepared> {
  const gas = await gasFor(signer, contract.address, data, tinybars, call);
  if (signer.native)
    return prepareNative(signer.account, signer.network, (h) => {
      const tx = new h.ContractExecuteTransaction()
        .setContractId(h.ContractId.fromString(contract.id))
        .setGas(gas)
        .setFunctionParameters(hexToBytes(data));
      return tinybars > BigInt(0) ? tx.setPayableAmount(h.Hbar.fromTinybars(tinybars.toString())) : tx;
    });
  return prepareEvm(signer.account, signer.network, {
    to: contract.address,
    data,
    value: tinybars * WEIBARS_PER_TINYBAR,
    gas: BigInt(gas),
  });
}

export interface DcaPlanInput {
  agent: Hex;
  baseUsd: number;
  minMul: number;
  maxMul: number;
  periodS: number;
  firstDueS: number;
  budgetUsd: number;
}

/** `DcaScheduler.open`: the plan, its first backstop booked on Hedera, and the deposit for its runs. */
export function prepareOpenDca(signer: Signer, plan: DcaPlanInput): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({
    abi: dcaSchedulerAbi,
    functionName: "open",
    args: [
      plan.agent,
      BigInt(Math.round(plan.baseUsd * UNIT)),
      BigInt(Math.round(plan.minMul * 10_000)),
      BigInt(Math.round(plan.maxMul * 10_000)),
      BigInt(plan.periodS),
      BigInt(plan.firstDueS),
      BigInt(Math.round(plan.budgetUsd * UNIT)),
      BigInt(DCA_RULES.backstopGas),
    ],
  });
  return send(signer, jobs.DcaScheduler, data, "open", dcaDepositTinybars(signer.network));
}

/** `DcaScheduler.addGas`: more HBAR for the plan's backstop runs (it only ever returns to the owner). */
export function prepareAddGas(signer: Signer, planId: number, tinybars: bigint): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({ abi: dcaSchedulerAbi, functionName: "addGas", args: [BigInt(planId)] });
  return send(signer, jobs.DcaScheduler, data, "addGas", tinybars);
}

/** `DcaScheduler.stop`: no more buys; the booked backstop is deleted and the deposit comes back. */
export function prepareStopDca(signer: Signer, planId: number): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({ abi: dcaSchedulerAbi, functionName: "stop", args: [BigInt(planId)] });
  return send(signer, jobs.DcaScheduler, data, "stop");
}

/** `OrderVault.grant`: the agent may keep orders of up to `perOrderUsd` each for this owner until `untilS` (0: no end). */
export function prepareGrant(
  signer: Signer,
  agent: Hex,
  perOrderUsd: number,
  untilS: number,
): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({
    abi: orderVaultAbi,
    functionName: "grant",
    args: [agent, BigInt(Math.round(perOrderUsd * UNIT)), BigInt(untilS)],
  });
  return send(signer, jobs.OrderVault, data, "grant");
}

/** `OrderVault.depositHbar`: HBAR left on the vault for the agent's sell orders. */
export function prepareDepositHbar(signer: Signer, tinybars: bigint): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({ abi: orderVaultAbi, functionName: "depositHbar" });
  return send(signer, jobs.OrderVault, data, "depositHbar", tinybars);
}

/** `OrderVault.withdrawHbar`: HBAR left for sells back to the owner. */
export function prepareWithdrawHbar(signer: Signer, tinybars: bigint): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({ abi: orderVaultAbi, functionName: "withdrawHbar", args: [tinybars] });
  return send(signer, jobs.OrderVault, data, "withdrawHbar");
}

/** `OrderVault.cancel` by the owner: what's left of the order comes straight back to their wallet. */
export function prepareCancelOrder(signer: Signer, orderId: number): Promise<Prepared> {
  const jobs = jobsOn(signer.network);
  const data = encodeFunctionData({
    abi: orderVaultAbi,
    functionName: "cancel",
    args: [BigInt(orderId), BigInt(0)],
  });
  return send(signer, jobs.OrderVault, data, "cancel");
}

/** The first buy's second: the next `atUtcHour`:00 at least ten minutes away (hourly plans: the next whole hour). */
export function firstDue(periodS: number, atUtcHour: number, nowMs = Date.now()): number {
  const now = Math.floor(nowMs / 1000);
  const soonest = now + 600;
  if (periodS <= 3_600) return Math.ceil(soonest / 3_600) * 3_600;
  const day = Math.floor(soonest / 86_400) * 86_400;
  const at = day + atUtcHour * 3_600;
  return at >= soonest ? at : at + 86_400;
}
