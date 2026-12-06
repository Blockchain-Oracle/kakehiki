/**
 * What an owner signs for an agent, on their own wallet's path (`wallet/sign.ts`): `AgentPolicy.set` (its caps per
 * trade and per day, the assets and round lengths it may call, an expiry), `AgentPolicy.revoke`, and the vault's USDC
 * spending limit its calls draw on. The contract keys the policy by the signer's own address, which is why an agent
 * remembers its owner's EVM address: the chain checks the owner, not the web app.
 */
import { ASSETS, agentPolicyAbi, currentDeployment, type Network, USDC_DECIMALS } from "@kakehiki/core";
import { encodeFunctionData, type Hex, hexToBytes } from "viem";
import type { ActiveAccount } from "@/wallet/active-account";
import { type Prepared, prepareEvm, prepareNative } from "@/wallet/sign";

/** `set` writes one storage slot and an event (≈ 55k gas); Hedera charges at least 80% of the limit. */
const SET_GAS = 90_000;
const REVOKE_GAS = 60_000;
const UNIT = 10 ** USDC_DECIMALS;

export interface PolicyLimits {
  perTradeUsd: number;
  perDayUsd: number;
  assets: readonly string[];
  cadences: readonly ("5m" | "15m")[];
  /** UTC day number it ends after; 0 never. */
  expiresDay: number;
}

export const assetMask = (assets: readonly string[]) =>
  ASSETS.reduce((mask, asset, i) => (assets.includes(asset) ? mask | (1 << i) : mask), 0);
export const cadenceMask = (cadences: readonly string[]) =>
  (cadences.includes("5m") ? 1 : 0) | (cadences.includes("15m") ? 2 : 0);

/** Today's UTC day number, as the contract counts days. */
export const utcDay = (ms = Date.now()) => Math.floor(ms / 86_400_000);

function policyContract(network: Network) {
  const deployment = currentDeployment(network);
  if (!deployment) throw new Error("Kakehiki isn't live on this network yet");
  return deployment.contracts.AgentPolicy;
}

function send(
  signer: { account: ActiveAccount; network: Network; native: boolean },
  data: Hex,
  gas: number,
): Promise<Prepared> {
  const contract = policyContract(signer.network);
  if (signer.native)
    return prepareNative(signer.account, signer.network, (h) =>
      new h.ContractExecuteTransaction()
        .setContractId(h.ContractId.fromString(contract.id))
        .setGas(gas)
        .setFunctionParameters(hexToBytes(data)),
    );
  return prepareEvm(signer.account, signer.network, { to: contract.address as Hex, data, gas: BigInt(gas) });
}

/** The owner's `AgentPolicy.set` for `agent`: the limits the chain itself holds it to. */
export function prepareSetPolicy(
  signer: { account: ActiveAccount; network: Network; native: boolean },
  agent: Hex,
  limits: PolicyLimits,
): Promise<Prepared> {
  const data = encodeFunctionData({
    abi: agentPolicyAbi,
    functionName: "set",
    args: [
      agent,
      BigInt(Math.round(limits.perTradeUsd * UNIT)),
      BigInt(Math.round(limits.perDayUsd * UNIT)),
      assetMask(limits.assets),
      cadenceMask(limits.cadences),
      limits.expiresDay,
    ],
  });
  return send(signer, data, SET_GAS);
}

/** `AgentPolicy.revoke`: no new call from the next block; a request already escrowed is still honoured. */
export function prepareRevokePolicy(
  signer: { account: ActiveAccount; network: Network; native: boolean },
  agent: Hex,
): Promise<Prepared> {
  const data = encodeFunctionData({ abi: agentPolicyAbi, functionName: "revoke", args: [agent] });
  return send(signer, data, REVOKE_GAS);
}
