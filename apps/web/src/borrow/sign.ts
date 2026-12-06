/**
 * What an owner signs on the borrow market, on their own wallet's path (`wallet/sign.ts`): HBAR wrapped to WHBAR and
 * back through SaucerSwap's WhbarHelper (never the WHBAR contract itself), collateral in and out of Morpho Blue,
 * borrow and repay, and the guard for their Liquidation guardian. The token limits each contract draws on are
 * `setSpendingLimit` with the contract and token named.
 */
import {
  BORROW,
  type BorrowDeployment,
  entityIdToEvmAddress,
  HEALTH_BPS,
  morphoAbi,
  morphoGuardianAbi,
  NETWORK_CONFIG,
  type Network,
  USDC_DECIMALS,
} from "@kakehiki/core";
import { encodeFunctionData, type Hex, hexToBytes } from "viem";
import { estimateGas } from "wagmi/actions";
import { type Signer, setSpendingLimit } from "@/wallet/account-actions";
import { type Prepared, prepareEvm, prepareNative } from "@/wallet/sign";
import { wagmiConfig } from "@/wallet/wagmi-config";

const UNIT = 10 ** USDC_DECIMALS;
const TINYBARS = 1e8;
const WEIBARS_PER_TINYBAR = BigInt(10) ** BigInt(10);
const CHAIN_ID = { testnet: 296, mainnet: 295 } as const;

/**
 * Gas when the relay can't estimate for this account, from spike.md #13–14 and the WhbarHelper's own calls on testnet:
 * wrap 78k; unwrap 808k; a first collateral or borrow carries a one-time token association (≈ 0.8M), later ones under
 * 0.11M; repay 92k; withdraw 87k. Each is the measure plus about 15%.
 */
const FALLBACK_GAS = {
  wrap: 90_000,
  unwrap: 950_000,
  supplyCollateral: 900_000,
  borrow: 950_000,
  repay: 150_000,
  withdrawCollateral: 150_000,
  guard: 120_000,
  revoke: 60_000,
} as const;
type BorrowCall = keyof typeof FALLBACK_GAS;

export function marketOn(network: Network): BorrowDeployment {
  const market = BORROW[network];
  if (!market?.guardian) throw new Error("Borrowing isn't on this network yet");
  return market;
}

function params(network: Network) {
  const market = marketOn(network);
  const config = NETWORK_CONFIG[network];
  return {
    loanToken: entityIdToEvmAddress(config.usdc) as Hex,
    collateralToken: entityIdToEvmAddress(config.whbar) as Hex,
    oracle: market.oracle.address,
    irm: market.irm,
    lltv: BigInt(market.lltv),
  } as const;
}

/** Morpho and the guardian as spenders for `setSpendingLimit`. */
export function morphoSpender(network: Network) {
  const m = marketOn(network);
  return { id: m.Morpho.id, address: m.Morpho.address };
}
export function guardianSpender(network: Network) {
  const g = marketOn(network).guardian;
  if (!g) throw new Error("No guardian on this network yet");
  return { id: g.id, address: g.address };
}
function helper(network: Network) {
  const id = NETWORK_CONFIG[network].saucerswap.whbarHelper;
  return { id, address: entityIdToEvmAddress(id) as Hex };
}

/** The address Morpho knows this owner by: their EVM alias, or their account's long-zero address. */
export function ownerAddress(signer: Signer): Hex {
  const account = signer.account;
  if (account.evmAddress) return account.evmAddress as Hex;
  if (account.accountId) return entityIdToEvmAddress(account.accountId) as Hex;
  throw new Error("This account has no address yet");
}

async function gasFor(signer: Signer, to: Hex, data: Hex, value: bigint, call: BorrowCall): Promise<number> {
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
  call: BorrowCall,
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

export const hbarUnits = (hbar: number) => BigInt(Math.round(hbar * TINYBARS));
export const usdUnits = (usd: number) => BigInt(Math.round(usd * UNIT));

/** HBAR to WHBAR: `WhbarHelper.deposit()` with the HBAR attached; the WHBAR comes to the signer. */
export function prepareWrap(signer: Signer, hbar: number): Promise<Prepared> {
  const data = encodeFunctionData({
    abi: [{ type: "function", name: "deposit", stateMutability: "payable", inputs: [], outputs: [] }],
    functionName: "deposit",
  });
  return send(signer, helper(signer.network), data, "wrap", hbarUnits(hbar));
}

/** The WHBAR limit the helper takes back when unwrapping. */
export function prepareUnwrapLimit(signer: Signer, hbar: number): Promise<Prepared> {
  return setSpendingLimit(signer, hbarUnits(hbar), helper(signer.network), "WHBAR");
}

/** WHBAR to HBAR: `WhbarHelper.unwrapWhbar(amount)`; the HBAR comes back to the signer. */
export function prepareUnwrap(signer: Signer, hbar: number): Promise<Prepared> {
  const data = encodeFunctionData({
    abi: [
      {
        type: "function",
        name: "unwrapWhbar",
        stateMutability: "nonpayable",
        inputs: [{ name: "wad", type: "uint256" }],
        outputs: [],
      },
    ],
    functionName: "unwrapWhbar",
    args: [hbarUnits(hbar)],
  });
  return send(signer, helper(signer.network), data, "unwrap");
}

/** The WHBAR limit Morpho takes collateral under (sized to this deposit, never a standing one). */
export function prepareCollateralLimit(signer: Signer, hbar: number): Promise<Prepared> {
  return setSpendingLimit(signer, hbarUnits(hbar), morphoSpender(signer.network), "WHBAR");
}

/** The USDC limit Morpho takes a repayment under. */
export function prepareRepayLimit(signer: Signer, usd: number): Promise<Prepared> {
  return setSpendingLimit(signer, usdUnits(usd), morphoSpender(signer.network));
}

/** `Morpho.supplyCollateral`: WHBAR into the owner's position. */
export function prepareSupplyCollateral(signer: Signer, hbar: number): Promise<Prepared> {
  const m = marketOn(signer.network);
  const data = encodeFunctionData({
    abi: morphoAbi,
    functionName: "supplyCollateral",
    args: [params(signer.network), hbarUnits(hbar), ownerAddress(signer), "0x"],
  });
  return send(signer, m.Morpho, data, "supplyCollateral");
}

/** `Morpho.borrow`: USDC against the collateral, to the owner's own wallet. */
export function prepareBorrow(signer: Signer, usd: number): Promise<Prepared> {
  const m = marketOn(signer.network);
  const me = ownerAddress(signer);
  const data = encodeFunctionData({
    abi: morphoAbi,
    functionName: "borrow",
    args: [params(signer.network), usdUnits(usd), BigInt(0), me, me],
  });
  return send(signer, m.Morpho, data, "borrow");
}

/**
 * `Morpho.repay`: by assets for part of the debt, or by shares for all of it (so no dust of interest is left); the
 * USDC limit must cover the debt to this second.
 */
export function prepareRepay(
  signer: Signer,
  repay: { usd: number } | { allShares: bigint },
): Promise<Prepared> {
  const m = marketOn(signer.network);
  const data = encodeFunctionData({
    abi: morphoAbi,
    functionName: "repay",
    args:
      "usd" in repay
        ? [params(signer.network), usdUnits(repay.usd), BigInt(0), ownerAddress(signer), "0x"]
        : [params(signer.network), BigInt(0), repay.allShares, ownerAddress(signer), "0x"],
  });
  return send(signer, m.Morpho, data, "repay");
}

/** `Morpho.withdrawCollateral`: WHBAR back to the owner's wallet. */
export function prepareWithdrawCollateral(signer: Signer, hbar: number): Promise<Prepared> {
  const m = marketOn(signer.network);
  const me = ownerAddress(signer);
  const data = encodeFunctionData({
    abi: morphoAbi,
    functionName: "withdrawCollateral",
    args: [params(signer.network), hbarUnits(hbar), me, me],
  });
  return send(signer, m.Morpho, data, "withdrawCollateral");
}

export interface GuardTerms {
  agent: Hex;
  perActionUsd: number;
  budgetUsd: number;
  trigger: number;
  target: number;
  /** Unix seconds; 0 = until revoked. */
  untilS: number;
}

/** `MorphoGuardian.guard`: who may act on the owner's position, under which health, and with how much. */
export function prepareGuard(signer: Signer, terms: GuardTerms): Promise<Prepared> {
  const g = guardianSpender(signer.network);
  const data = encodeFunctionData({
    abi: morphoGuardianAbi,
    functionName: "guard",
    args: [
      terms.agent,
      usdUnits(terms.perActionUsd),
      usdUnits(terms.budgetUsd),
      BigInt(Math.round(terms.trigger * HEALTH_BPS)),
      BigInt(Math.round(terms.target * HEALTH_BPS)),
      BigInt(terms.untilS),
    ],
  });
  return send(signer, g, data, "guard");
}

/** `MorphoGuardian.revoke`: the guardian can't act from the next block. */
export function prepareRevokeGuard(signer: Signer): Promise<Prepared> {
  const data = encodeFunctionData({ abi: morphoGuardianAbi, functionName: "revoke" });
  return send(signer, guardianSpender(signer.network), data, "revoke");
}
