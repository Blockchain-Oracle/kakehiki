"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ACCOUNT, TEST_ACCOUNT_COPY } from "@/copy/web";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatHbar, formatUsdc } from "@/format";
import { Button } from "@/kit/button";
import { Modal } from "@/kit/sheet";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { canReceive, maxSendable, moveTestFunds } from "@/wallet/account-actions";
import { type ActiveAccount, useAccountSnapshot, useConnections, useFreshKey } from "@/wallet/active-account";
import { readAccount } from "@/wallet/mirror";
import { testAccountStore } from "@/wallet/test-account";
import { TEST_WALLET } from "@/wallet/wallets";

const ASKED = "kakehiki.keep-asked";
const ZERO = BigInt(0);

/**
 * Keep my work: a wallet connects on Testnet while this browser's test account still holds funds, so we offer to move
 * them (HBAR less the fee, and USDC and WHBAR when the wallet can hold them) in one transfer the test key signs, through
 * the shared flow (written down first, so it can't go twice). Asked once per wallet; "Keep separate" leaves both as they
 * are. The test account's agents move with it once agents exist (S04).
 */
export function KeepWorkModal() {
  const { network } = useDeviceSettings();
  const { all } = useConnections();
  const fresh = useFreshKey();
  const money = useMoney();
  const test = useSyncExternalStore(
    testAccountStore.subscribe,
    testAccountStore.getSnapshot,
    testAccountStore.getServerSnapshot,
  );
  const testAccount: ActiveAccount | null =
    test.status === "ready" && test.accountId
      ? {
          key: "test",
          source: "test",
          wallet: TEST_WALLET,
          accountId: test.accountId,
          evmAddress: test.evmAddress,
          walletNetwork: "testnet",
        }
      : null;
  const testSnapshot = useAccountSnapshot(network === "testnet" ? testAccount : null);
  const flow = useMoneyAction({ network, accountId: testAccount?.accountId ?? null, action: "keep-my-work" });
  const [asking, setAsking] = useState<ActiveAccount | null>(null);
  const busy = flow.busy;

  // A wallet that was just connected (not one restored on load), on Testnet, with a funded test account here.
  useEffect(() => {
    const funds = testSnapshot.data;
    if (!fresh || fresh === "test" || network !== "testnet" || !funds) return;
    const wallet = all.find((a) => a.key === fresh);
    if (!wallet?.accountId || wallet.walletNetwork !== "testnet") return;
    const asked = new Set((sessionStorage.getItem(ASKED) ?? "").split(",").filter(Boolean));
    if (asked.has(wallet.accountId)) return;
    const holds = (["HBAR", "USDC", "WHBAR"] as const).some((token) => maxSendable(funds, token) > ZERO);
    if (!holds) return;
    asked.add(wallet.accountId);
    sessionStorage.setItem(ASKED, [...asked].join(","));
    setAsking(wallet);
  }, [fresh, network, all, testSnapshot.data]);

  const move = async () => {
    const from = testSnapshot.data;
    if (!asking?.accountId || !testAccount || !from) return;
    // Read the wallet's account first: what it can hold decides what moves, and what the toast says stayed behind.
    const to = await readAccount(network, asking.accountId).catch(() => null);
    const usdcStays = (from.usdc ?? ZERO) > ZERO && (!to || !canReceive(to, "USDC"));
    const end = await flow.run(
      {
        action: "keep-my-work",
        network,
        account: testAccount,
        to: asking.accountId,
        prepare: async () => {
          if (!to) throw new Error(ACCOUNT.readFailed);
          return (await moveTestFunds({ account: testAccount, network, native: true }, from, to)).prepared;
        },
      },
      {
        done: TEST_ACCOUNT_COPY.moved(asking.wallet.name),
        doneBody: usdcStays ? TEST_ACCOUNT_COPY.usdcStayed : undefined,
        failed: TEST_ACCOUNT_COPY.moveFailed,
      },
    );
    if (end.phase === "done") {
      setAsking(null);
      flow.reset();
    }
  };

  const data = testSnapshot.data;
  return (
    <Modal
      open={asking !== null}
      onOpenChange={(open) => {
        if (!open && !busy) setAsking(null);
      }}
      title={TEST_ACCOUNT_COPY.keepTitle(asking?.wallet.name ?? "")}
      description={TEST_ACCOUNT_COPY.keepBody}
    >
      {data ? (
        <p className="pb-4 text-body-2 text-neutral1 tabular-nums">
          {money(formatHbar(maxSendable(data, "HBAR")))} HBAR
          {data.usdc && data.usdc > ZERO ? ` · ${money(formatUsdc(data.usdc))} USDC` : ""}
          {data.whbar && data.whbar > ZERO ? ` · ${money(formatHbar(data.whbar))} WHBAR` : ""}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button emphasis="secondary" fill disabled={busy} onClick={() => setAsking(null)}>
          {TEST_ACCOUNT_COPY.keepSeparate}
        </Button>
        <Button
          variant="branded"
          fill
          loading={busy}
          disabled={flow.phase?.phase === "unknown" || flow.phase?.phase === "checking-last"}
          onClick={() => void move()}
        >
          {TEST_ACCOUNT_COPY.keepMove}
        </Button>
      </div>
      <FlowStatus phase={flow.phase} wallet={null} onRetry={() => void move()} />
    </Modal>
  );
}
