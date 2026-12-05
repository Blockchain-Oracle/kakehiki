"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ACCOUNT, TEST_ACCOUNT_COPY } from "@/copy/web";
import { formatHbar, formatUsdc } from "@/format";
import { Button } from "@/kit/button";
import { Modal } from "@/kit/sheet";
import { useDeviceSettings } from "@/settings/store";
import { maxSendable, moveTestFunds } from "@/wallet/account-actions";
import { type ActiveAccount, useAccountSnapshot, useConnections, useFreshKey } from "@/wallet/active-account";
import { readAccount } from "@/wallet/mirror";
import { hashscanTx } from "@/wallet/sign";
import { testAccountStore } from "@/wallet/test-account";
import { TEST_WALLET } from "@/wallet/wallets";

const ASKED = "kakehiki.keep-asked";
const ZERO = BigInt(0);

/**
 * Keep my work: a wallet connects on Testnet while this browser's test account still holds funds, so we offer to move
 * them (HBAR less the fee, and USDC and WHBAR when the wallet can hold them) in one transfer the test key signs. Asked once per
 * wallet; "Keep separate" leaves both as they are. The test account's agents move with it once agents exist (S04).
 */
export function KeepWorkModal() {
  const { network } = useDeviceSettings();
  const { all } = useConnections();
  const fresh = useFreshKey();
  const queryClient = useQueryClient();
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
  const [asking, setAsking] = useState<ActiveAccount | null>(null);
  const [busy, setBusy] = useState(false);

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
    if (!asking?.accountId || !testAccount || !testSnapshot.data) return;
    setBusy(true);
    try {
      const to = await readAccount(network, asking.accountId);
      if (!to) throw new Error(ACCOUNT.readFailed);
      const { txId, usdcMoved } = await moveTestFunds(
        { account: testAccount, network, native: true },
        testSnapshot.data,
        to,
      );
      toast(TEST_ACCOUNT_COPY.moved(asking.wallet.name), {
        description:
          !usdcMoved && (testSnapshot.data.usdc ?? ZERO) > ZERO ? TEST_ACCOUNT_COPY.usdcStayed : undefined,
        action: {
          label: ACCOUNT.onHashScan,
          onClick: () => window.open(hashscanTx(network, txId), "_blank"),
        },
      });
      setAsking(null);
    } catch (error) {
      toast.error(TEST_ACCOUNT_COPY.moveFailed, {
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["account", network] });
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
          {formatHbar(maxSendable(data, "HBAR"))} HBAR
          {data.usdc && data.usdc > ZERO ? ` · ${formatUsdc(data.usdc)} USDC` : ""}
          {data.whbar && data.whbar > ZERO ? ` · ${formatHbar(data.whbar)} WHBAR` : ""}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button emphasis="secondary" fill disabled={busy} onClick={() => setAsking(null)}>
          {TEST_ACCOUNT_COPY.keepSeparate}
        </Button>
        <Button variant="branded" fill loading={busy} onClick={() => void move()}>
          {TEST_ACCOUNT_COPY.keepMove}
        </Button>
      </div>
    </Modal>
  );
}
