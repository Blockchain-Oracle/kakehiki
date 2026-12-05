"use client";

import { type EntityId, entityIdToEvmAddress, type Network } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { createElement } from "react";
import type { Hex } from "viem";
import { CALLS, REVIEW } from "@/copy/web";
import { useMoneyAction } from "@/flow/use-money-action";
import { TokenLogo } from "@/kit/token-logo";
import { notify } from "@/shell/alerts";
import type { ActiveAccount } from "@/wallet/active-account";
import type { AccountSnapshot } from "@/wallet/mirror";
import { signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { callerOf, claimData, collectData, dryRun, prepareBookCall, type Target } from "./call-tx";
import { formatUsdc } from "./format";
import { decodeRefusal } from "./refusal";
import type { MyPosition } from "./use-my-calls";

export type CollectKind = "collect" | "stake-back";

/**
 * Collecting, as a money action (D40, D41): `collect` pays wins and voided stakes on RoundBook, finishing a round first
 * when it can be (so a round nobody settled still pays); `claim` takes a payment the vault kept, to this account or
 * another. Each dry-runs first, so "its closing price isn't final yet" is said before any wallet is asked.
 */
export function useCollect(input: {
  net: Network;
  account: ActiveAccount | null;
  snapshot: AccountSnapshot | null | undefined;
}) {
  const { net, account, snapshot } = input;
  const session = useWalletConnectSession();
  const queryClient = useQueryClient();
  const accountId = account?.accountId ?? null;
  const collectFlow = useMoneyAction({ network: net, accountId, action: "collect" });
  const stakeFlow = useMoneyAction({ network: net, accountId, action: "stake-back" });
  const from = snapshot?.evmAddress
    ? callerOf(snapshot.evmAddress)
    : accountId
      ? entityIdToEvmAddress(accountId as EntityId)
      : null;
  const signer = account
    ? { account, network: net, native: signsNative(account, session.hederaAccounts) }
    : null;
  const icon = createElement(TokenLogo, { symbol: "USDC", className: "size-5" });

  const send = async (
    kind: CollectKind,
    data: Hex,
    target: Target,
    amount: bigint,
    label: string,
    done: string,
  ): Promise<boolean> => {
    if (!signer || !from) return false;
    const flow = kind === "collect" ? collectFlow : stakeFlow;
    let gas: bigint;
    try {
      const run = await dryRun(net, from, data, target);
      if (run.kind === "refused") {
        const name = decodeRefusal(run.revert)?.name ?? null;
        notify({
          icon,
          title: CALLS.collectFailed,
          body:
            name === "RoundNotOver"
              ? CALLS.notOver
              : name === "ClaimFailed"
                ? CALLS.to.refused
                : REVIEW.refusedBy(name ?? "unknown"),
        });
        return false;
      }
      gas = run.gas;
    } catch {
      notify({ icon, title: CALLS.collectFailed, body: REVIEW.unreachable });
      return false;
    }
    const end = await flow.run(
      {
        action: kind,
        network: net,
        account: signer.account,
        token: "USDC",
        amount,
        to: label,
        prepare: () => prepareBookCall(signer, data, gas, target),
      },
      { done, failed: CALLS.collectFailed, icon },
    );
    void queryClient.invalidateQueries({ queryKey: ["my-calls", net] });
    return end.phase === "done";
  };

  return {
    /** Wins and voided stakes on these positions, in one transaction. */
    collect: (positions: readonly MyPosition[], kind: CollectKind, owed: bigint, label: string) =>
      send(
        kind,
        collectData(positions.map((p) => BigInt(p.id))),
        "RoundBook",
        owed,
        label,
        kind === "collect" ? CALLS.collected(formatUsdc(owed)) : CALLS.stakeBackDone(formatUsdc(owed)),
      ),
    /** A payment the vault kept, sent to `to` (this account's own address, or another it names). */
    claim: (to: Hex, owed: bigint, toLabel: string) =>
      send(
        "collect",
        claimData(to),
        "HouseVault",
        owed,
        toLabel,
        toLabel === (accountId ?? "")
          ? CALLS.collected(formatUsdc(owed))
          : CALLS.to.done(formatUsdc(owed), toLabel),
      ),
    self: from,
    busy: collectFlow.busy || stakeFlow.busy,
    phase: collectFlow.phase ?? stakeFlow.phase,
  };
}
