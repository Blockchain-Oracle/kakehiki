"use client";

import type { Network } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { BORROW_COPY } from "@/copy/borrow";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { useConnections } from "@/wallet/active-account";
import { signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { prepareRevokeGuard } from "./sign";

/** "Revoke guard": the owner takes back their guardian's terms on the guardian contract; it can't act from the next block. */
export function RevokeGuard({ network }: { network: Network }) {
  const { active } = useConnections();
  const session = useWalletConnectSession();
  const queryClient = useQueryClient();
  const flow = useMoneyAction({ network, accountId: active?.accountId ?? null, action: "guardian-revoke" });
  if (!active) return null;
  const signer = { account: active, network, native: signsNative(active, session.hederaAccounts) };
  const wallet = active.source === "test" ? null : active.wallet.name;
  const revoke = async () => {
    const end = await flow.run(
      { action: "guardian-revoke", network, account: active, prepare: () => prepareRevokeGuard(signer) },
      { done: "Guard revoked", failed: "Revoke failed" },
    );
    if (end.phase === "done") void queryClient.invalidateQueries({ queryKey: ["borrow", network] });
  };
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="critical"
        emphasis="tertiary"
        size="small"
        loading={flow.busy}
        disabled={flow.busy}
        onClick={() => void revoke()}
      >
        {BORROW_COPY.guardian.revoke}
      </Button>
      <FlowStatus phase={flow.phase} wallet={wallet} onRetry={() => void revoke()} />
    </div>
  );
}
