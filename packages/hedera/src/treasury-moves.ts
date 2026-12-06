import type * as Hiero from "@hiero-ledger/sdk";
import {
  type EntityId,
  entityIdToEvmAddress,
  NETWORK_CONFIG,
  type Network,
  type ProposalMove,
  TREASURY,
  TREASURY_CANCEL_KEY,
  type TreasuryOwner,
} from "@kakehiki/core";
import { encodeFunctionData, type Hex, hexToBytes } from "viem";
import { saucerRouterAbi } from "./saucerswap";

/*
 * The transactions a treasury is made of (acceptance/S06.md), built the same way in the browser (an owner proposing
 * or creating) and in the worker (the Treasury agent proposing): the account with its owners' threshold key, each
 * move as the inner transaction of a schedule the treasury pays for, and the schedule itself. The SDK is passed in, so
 * the page can keep loading it lazily. What a schedule does is always read back with `decodeMove`.
 */

type Sdk = typeof Hiero;

/** `signSchedule()` (HIP-755): sent to a schedule's own address, it adds the caller's ECDSA key to its signatures. */
export const SIGN_SCHEDULE_DATA: Hex = "0x06d15889";
/** Measured 36,348 gas on testnet (S06 evidence); used when the relay can't estimate for this account. */
export const SIGN_SCHEDULE_GAS = 60_000;

const USDC_UNITS = 1_000_000;
const TINYBARS = 100_000_000;

/** An owner's public key as the SDK wants it, by the type the mirror node gave. */
export function ownerPublicKey(hiero: Sdk, owner: Pick<TreasuryOwner, "keyType" | "key">): Hiero.PublicKey {
  return owner.keyType === "ED25519"
    ? hiero.PublicKey.fromStringED25519(owner.key)
    : hiero.PublicKey.fromStringECDSA(owner.key);
}

/** The treasury's own key: `threshold` of the owners' keys. */
export function treasuryKeyList(
  hiero: Sdk,
  owners: readonly TreasuryOwner[],
  threshold: number,
): Hiero.KeyList {
  return new hiero.KeyList(
    owners.map((o) => ownerPublicKey(hiero, o)),
    threshold,
  );
}

/**
 * The account: the owners' threshold key and no alias (the key is a list), every token arriving associates itself
 * (a schedule can't associate one), and the creator's first HBAR in it.
 */
export function treasuryCreateTx(
  hiero: Sdk,
  input: { owners: readonly TreasuryOwner[]; threshold: number; name: string; initialTinybars?: bigint },
): Hiero.AccountCreateTransaction {
  return new hiero.AccountCreateTransaction()
    .setKeyWithoutAlias(treasuryKeyList(hiero, input.owners, input.threshold))
    .setInitialBalance(hiero.Hbar.fromTinybars((input.initialTinybars ?? 0n).toString()))
    .setMaxAutomaticTokenAssociations(-1)
    .setAccountMemo(`Kakehiki treasury · ${input.name}`.slice(0, 100));
}

/** The router call a swap proposal makes, and what it sends with it (tinybars, for HBAR in). */
export function treasurySwapCall(
  network: Network,
  treasury: EntityId,
  swap: { from: "HBAR" | "USDC"; amountIn: bigint; minOut: bigint; deadlineS: number },
): { data: Hex; payableTinybars: bigint } {
  const config = NETWORK_CONFIG[network];
  const whbar = entityIdToEvmAddress(config.whbar);
  const usdc = entityIdToEvmAddress(config.usdc);
  const router = entityIdToEvmAddress(config.saucerswap.v2SwapRouter);
  const treasuryEvm = entityIdToEvmAddress(treasury);
  const hbarIn = swap.from === "HBAR";
  const exact = encodeFunctionData({
    abi: saucerRouterAbi,
    functionName: "exactInputSingle",
    args: [
      {
        tokenIn: hbarIn ? whbar : usdc,
        tokenOut: hbarIn ? usdc : whbar,
        fee: config.saucerswap.whbarUsdcFee,
        // HBAR in: USDC straight to the treasury. USDC in: WHBAR to the router, which unwraps it to the treasury.
        recipient: hbarIn ? treasuryEvm : router,
        deadline: BigInt(swap.deadlineS),
        amountIn: swap.amountIn,
        amountOutMinimum: swap.minOut,
        sqrtPriceLimitX96: 0n,
      },
    ],
  });
  const second = hbarIn
    ? encodeFunctionData({ abi: saucerRouterAbi, functionName: "refundETH" })
    : encodeFunctionData({
        abi: saucerRouterAbi,
        functionName: "unwrapWHBAR",
        args: [swap.minOut, treasuryEvm],
      });
  return {
    data: encodeFunctionData({ abi: saucerRouterAbi, functionName: "multicall", args: [[exact, second]] }),
    payableTinybars: hbarIn ? swap.amountIn : 0n,
  };
}

/**
 * The least a swap accepts, from the price it is quoted at (dollars per HBAR) less the slippage: USDC units for HBAR
 * in, WHBAR units (8 decimals, as tinybars) for USDC in.
 */
export function swapMinOut(from: "HBAR" | "USDC", amountIn: bigint, usdPerHbar: number): bigint {
  const keep = 1 - TREASURY.slippageBps / 10_000;
  if (from === "HBAR")
    return BigInt(Math.floor((Number(amountIn) / TINYBARS) * usdPerHbar * keep * USDC_UNITS));
  return BigInt(Math.floor((Number(amountIn) / USDC_UNITS / usdPerHbar) * keep * TINYBARS));
}

/** The inner transaction of a proposal: what the treasury does once enough owners sign. */
export function scheduledMoveTx(
  hiero: Sdk,
  network: Network,
  treasury: EntityId,
  move: Exclude<ProposalMove, { kind: "unknown" }>,
  owners?: readonly TreasuryOwner[],
): Hiero.Transaction {
  const config = NETWORK_CONFIG[network];
  const from = hiero.AccountId.fromString(treasury);
  switch (move.kind) {
    case "hbar":
      return new hiero.TransferTransaction()
        .addHbarTransfer(from, hiero.Hbar.fromTinybars(`-${move.tinybars}`))
        .addHbarTransfer(hiero.AccountId.fromString(move.to), hiero.Hbar.fromTinybars(move.tinybars));
    case "usdc":
      return new hiero.TransferTransaction()
        .addTokenTransfer(config.usdc, from, -Number(move.units))
        .addTokenTransfer(config.usdc, hiero.AccountId.fromString(move.to), Number(move.units));
    case "swap": {
      const call = treasurySwapCall(network, treasury, {
        from: move.from,
        amountIn: BigInt(move.amountIn),
        minOut: BigInt(move.minOut),
        deadlineS: move.deadlineS,
      });
      return new hiero.ContractExecuteTransaction()
        .setContractId(config.saucerswap.v2SwapRouter)
        .setGas(TREASURY.swapGas)
        .setPayableAmount(hiero.Hbar.fromTinybars(call.payableTinybars.toString()))
        .setFunctionParameters(hexToBytes(call.data));
    }
    case "allowance":
      return new hiero.AccountAllowanceApproveTransaction().approveTokenAllowance(
        config.usdc,
        from,
        hiero.AccountId.fromString(move.spender),
        Number(move.units),
      );
    case "owners": {
      if (!owners) throw new Error("An owner change needs the new owners' key types");
      const next = move.keys.map((key) => {
        const owner = owners.find((o) => o.key.toLowerCase() === key.toLowerCase());
        if (!owner) throw new Error(`No owner holds key ${key.slice(0, 8)}…`);
        return ownerPublicKey(hiero, owner);
      });
      return new hiero.AccountUpdateTransaction()
        .setAccountId(from)
        .setKey(new hiero.KeyList(next, move.threshold));
    }
  }
}

/**
 * The schedule: the treasury pays for the move when it runs; its admin key is 1 of [the proposer, the cancel holder]
 * (an admin key must sign `ScheduleCreate`, which the proposer's own signature does); it waits until `expiresAtS` or
 * runs the moment enough owners have signed.
 */
export function proposalTx(
  hiero: Sdk,
  input: {
    network: Network;
    treasury: EntityId;
    inner: Hiero.Transaction;
    proposerKey: Hiero.PublicKey;
    /** The cancel holder's key: an owner's, or the app's when the treasury left cancelling to the app. */
    cancelKey: Hiero.PublicKey | "app";
    expiresAtS: number;
    memo: string;
  },
): Hiero.ScheduleCreateTransaction {
  const cancel =
    input.cancelKey === "app"
      ? hiero.PublicKey.fromStringECDSA(TREASURY_CANCEL_KEY[input.network])
      : input.cancelKey;
  return new hiero.ScheduleCreateTransaction()
    .setScheduledTransaction(input.inner)
    .setPayerAccountId(hiero.AccountId.fromString(input.treasury))
    .setAdminKey(new hiero.KeyList([input.proposerKey, cancel], 1))
    .setExpirationTime(new hiero.Timestamp(input.expiresAtS, 0))
    .setWaitForExpiry(false)
    .setScheduleMemo(input.memo.slice(0, 100));
}
