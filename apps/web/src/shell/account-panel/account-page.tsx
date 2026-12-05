"use client";

import { condition, NETWORK_NAMES, TEST_FAUCETS } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Droplet,
  KeyRound,
  Power,
  Settings,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { switchChain } from "wagmi/actions";
import { useClock } from "@/clock/use-clock";
import {
  ACCOUNT,
  ACTIVITY,
  CONNECT,
  PANEL,
  PORTFOLIO,
  SEND,
  SYSTEM,
  TEST_ACCOUNT_COPY,
  TOP_UP,
} from "@/copy/web";
import { ActivityItem, ActivitySkeleton } from "@/flow/activity-row";
import { useActivity } from "@/flow/use-money-action";
import { formatHbar, formatUsd, formatUsdc, shortAddress } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Amount } from "@/kit/amount";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { CopyButton } from "@/kit/copy-button";
import { HashscanMark } from "@/kit/hashscan-link";
import { IconButton } from "@/kit/icon-button";
import { LOGO_DATA } from "@/kit/logo-data";
import { useOnline } from "@/live/online";
import { AccountNeedsYou } from "@/markets/needs-you-strip";
import { useValueHistory, withNow } from "@/portfolio/use-value-history";
import { ValueChange } from "@/portfolio/value-change";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { getTestFunds, nextTopUp } from "@/wallet/account-actions";
import {
  type ActiveAccount,
  accountValue,
  markFresh,
  useAccountSnapshot,
  useFreshKey,
  useHbarUsd,
} from "@/wallet/active-account";
import { disconnectAccount, networkName } from "@/wallet/connect";
import { hashscanAccount, hashscanTx } from "@/wallet/sign";
import { valueChange } from "@/wallet/value";
import { wagmiConfig } from "@/wallet/wagmi-config";
import { useNetworkSwitch } from "../network-switch";
import { useShell } from "../shell-state";
import { ReadinessCard } from "./readiness-card";

const CHAIN_ID = { testnet: 296, mainnet: 295 } as const;

/**
 * Your account, once something is connected: who it is (asked "Is this you?" right after connecting), the network its
 * wallet is on, what it holds and is worth, Receive / Send / Get test funds, and whether it's ready to call a round.
 * The power button switches wallet or disconnects; Settings is a tap away as before.
 */
export function AccountPage({ account }: { account: ActiveAccount }) {
  const clock = useClock();
  const { setPanelPage } = useShell();
  const { network } = useDeviceSettings();
  const fresh = useFreshKey();
  const snapshot = useAccountSnapshot(account);
  const price = useHbarUsd();
  const online = useOnline();
  const [powerOpen, setPowerOpen] = useState(false);
  const accountId = snapshot.data?.accountId ?? account.accountId;
  const test = account.source === "test";

  // "Is this you?" asks once, right after connecting; it goes when the panel closes.
  useEffect(() => () => markFresh(null), []);

  const { hbar, usdc, whbar, total } = accountValue(snapshot.data, price.data);
  // Today's move beside the total, from the same history as Portfolio's chart (read once, shared).
  const today = useValueHistory(network, accountId, "1D");
  const todayLine = withNow(today.data?.points ?? [], total, snapshot.dataUpdatedAt);
  const money = useMoney();

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <AccountAvatar
          seed={accountId ?? account.evmAddress ?? account.key}
          size={48}
          badge={account.wallet.logo || undefined}
        />
        <div className="flex items-center gap-1">
          <IconButton label={PANEL.settings} size="small" onClick={() => setPanelPage("settings")}>
            <Settings />
          </IconButton>
          <IconButton
            label={ACCOUNT.walletMenu}
            size="small"
            aria-expanded={powerOpen}
            onClick={() => setPowerOpen((open) => !open)}
          >
            <Power />
          </IconButton>
        </div>
      </div>
      {powerOpen ? (
        <div className="mt-3 flex gap-2">
          <Button emphasis="secondary" size="small" fill onClick={() => setPanelPage("wallets")}>
            {ACCOUNT.switchWallet}
          </Button>
          <Button
            variant="critical"
            emphasis="secondary"
            size="small"
            fill
            onClick={() => void disconnectAccount(account)}
          >
            {ACCOUNT.disconnect}
          </Button>
        </div>
      ) : null}

      <div className="mt-3">
        {fresh === account.key ? <p className="text-body-3 text-neutral2">{CONNECT.isThisYou}</p> : null}
        <div className="flex items-center gap-1">
          <h2 className="truncate font-mono text-heading-3 text-neutral1">
            {accountId ?? shortAddress(account.evmAddress ?? "")}
          </h2>
          <CopyButton
            value={accountId ?? account.evmAddress ?? ""}
            label={ACCOUNT.copyId}
            copiedLabel={ACCOUNT.copied}
          />
          {accountId ? (
            <a
              href={hashscanAccount(network, accountId)}
              target="_blank"
              rel="noopener"
              aria-label={ACCOUNT.onHashScan}
              title={ACCOUNT.onHashScan}
              className="inline-flex size-8 items-center justify-center rounded-8 text-neutral2 transition-colors hover:bg-surface2 hover:text-neutral1 [&_svg]:size-4"
            >
              <HashscanMark className="size-4" />
            </a>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-1 text-body-3 text-neutral2">
          {account.evmAddress && accountId ? (
            <CopyButton
              value={account.evmAddress}
              label={ACCOUNT.copyAddress}
              copiedLabel={ACCOUNT.copied}
              className="-ml-1.5"
            >
              {shortAddress(account.evmAddress)}
            </CopyButton>
          ) : null}
          <span>
            {test ? ACCOUNT.testBadge : account.wallet.name} · {networkName(account.walletNetwork)}
          </span>
        </div>
      </div>

      <WrongNetwork account={account} />

      <div className="mt-5">
        <p className="text-body-3 text-neutral2">{ACCOUNT.totalValue}</p>
        {snapshot.isError ? (
          <button
            type="button"
            onClick={() => void snapshot.refetch()}
            className="text-body-2 text-critical underline-offset-2 hover:underline"
          >
            {ACCOUNT.readFailed}
          </button>
        ) : snapshot.data === null || total !== null ? (
          // No account at the address yet holds nothing: $0.00 here, and why in the readiness steps below.
          <>
            <Amount value={money(formatUsd(total ?? 0))} className="block text-heading-2 text-neutral1" />
            <ValueChange
              change={todayLine.length > 1 ? valueChange(todayLine, total) : null}
              over={PORTFOLIO.over["1D"]}
            />
          </>
        ) : (
          <span aria-hidden className="mt-1 block h-10 w-32 animate-pulse rounded-12 bg-skeleton" />
        )}
        {!online && snapshot.dataUpdatedAt ? (
          <p className="text-body-4 text-neutral2">{ACCOUNT.lastRead(clock.time(snapshot.dataUpdatedAt))}</p>
        ) : null}
      </div>

      <Actions
        accountId={accountId}
        empty={snapshot.data === null || (snapshot.data !== undefined && total === 0)}
      />

      <section className="mt-5">
        <h3 className="pb-2 text-body-3 text-neutral2">{ACCOUNT.balances}</h3>
        <BalanceRow
          logo={LOGO_DATA.hbar}
          symbol="HBAR"
          amount={
            snapshot.data
              ? money(formatHbar(snapshot.data.tinybars))
              : snapshot.data === null
                ? money("0")
                : null
          }
          value={hbar !== null && price.data !== undefined ? money(formatUsd(hbar * price.data)) : null}
          logoClass="dark:invert"
        />
        <BalanceRow
          logo={LOGO_DATA.usdc}
          symbol="USDC"
          amount={
            snapshot.data
              ? snapshot.data.usdc === null
                ? null
                : money(formatUsdc(snapshot.data.usdc))
              : snapshot.data === null
                ? money("0")
                : null
          }
          value={snapshot.data?.usdc != null ? money(formatUsd(usdc)) : null}
          missing={snapshot.data ? snapshot.data.usdc === null : false}
        />
        {snapshot.data?.whbar ? (
          <BalanceRow
            logo={LOGO_DATA.hbar}
            symbol="WHBAR"
            amount={money(formatHbar(snapshot.data.whbar))}
            value={price.data !== undefined ? money(formatUsd(whbar * price.data)) : null}
            logoClass="dark:invert"
          />
        ) : null}
      </section>

      {/* Once the mirror has answered: an address with no account yet still gets its first step and its fix. */}
      {accountId || snapshot.data === null ? (
        <ReadinessCard account={account} snapshot={snapshot.data} />
      ) : null}

      {accountId ? <AccountNeedsYou net={network} account={account} className="mt-4" /> : null}

      {accountId ? <LatestActivity accountId={accountId} /> : null}

      {!test && network === "testnet" ? (
        <div className="mt-4 flex flex-col gap-1 text-body-3">
          <ExternalRow href={TEST_FAUCETS.hbar} icon={<Droplet />}>
            {ACCOUNT.faucetHbar}
          </ExternalRow>
          <ExternalRow href={TEST_FAUCETS.usdc} icon={<Droplet />}>
            {ACCOUNT.faucetUsdc}
          </ExternalRow>
        </div>
      ) : null}
      {test ? (
        <button
          type="button"
          onClick={() => setPanelPage("export")}
          className="-mx-2 mt-4 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-12 px-2 text-left text-body-2 text-neutral1 hover:bg-surface2 [&_svg]:size-5 [&_svg]:text-neutral2"
        >
          <KeyRound />
          {ACCOUNT.exportKey}
        </button>
      ) : null}
    </div>
  );
}

const LATEST = 3;

/** The three latest actions, spinning while one is open, and the way to the whole list (Portfolio). */
function LatestActivity({ accountId }: { accountId: string }) {
  const { network } = useDeviceSettings();
  const { closePanel } = useShell();
  const activity = useActivity(network, accountId, LATEST);
  const rows = activity.data?.activity;
  const pending = activity.data?.pending ?? 0;
  return (
    <section className="mt-5" aria-busy={pending > 0 || undefined}>
      <h3 className="pb-1 text-body-3 text-neutral2">
        {ACTIVITY.latest}
        {pending > 0 ? <span className="text-accent1-ink"> · {ACTIVITY.pending(pending)}</span> : null}
      </h3>
      {activity.isError ? (
        <button
          type="button"
          onClick={() => void activity.refetch()}
          className="min-h-10 text-body-3 text-critical underline-offset-2 hover:underline"
        >
          {ACTIVITY.loadFailed} · {ACTIVITY.retry}
        </button>
      ) : rows === undefined ? (
        <ActivitySkeleton count={LATEST} />
      ) : rows.length === 0 ? (
        <p className="py-2 text-body-3 text-neutral2">{ACTIVITY.emptyBody}</p>
      ) : (
        <div className="flex flex-col">
          {rows.map((row) => (
            <ActivityItem key={row.clientRef} row={row} network={network} />
          ))}
        </div>
      )}
      <Link
        href="/portfolio"
        onClick={closePanel}
        className="-mx-2 mt-1 flex min-h-10 items-center gap-2 rounded-12 px-2 text-body-3 text-neutral1 hover:bg-surface2 [&_svg]:size-4 [&_svg]:text-neutral2"
      >
        <span className="flex-1">{ACTIVITY.viewPortfolio}</span>
        <ArrowRight />
      </Link>
    </section>
  );
}

/** The wallet reports a network other than the app's: one line, one button. */
function WrongNetwork({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const { requestSwitch } = useNetworkSwitch();
  const [busy, setBusy] = useState(false);
  if (account.source === "test" || account.walletNetwork === network) return null;
  const walletNetwork = account.walletNetwork;
  // The graph's words, the same the ticket and the readiness steps use; the warning tint stays on the card.
  const words = condition("wallet-wrong-network", network, {
    walletNetwork: walletNetwork === "other" ? CONNECT.anotherNetwork : NETWORK_NAMES[walletNetwork],
  });
  return (
    <div className="mt-4 flex flex-col items-start gap-2 rounded-16 bg-warning-secondary p-3">
      <p className="flex items-start gap-2 text-body-3 text-neutral1">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
        {words.copy}
      </p>
      {walletNetwork === "other" ? (
        <Button
          emphasis="secondary"
          size="small"
          loading={busy}
          onClick={() => {
            if (!account.connector) return;
            setBusy(true);
            void switchChain(wagmiConfig(), { chainId: CHAIN_ID[network], connector: account.connector })
              .catch(() => undefined)
              .finally(() => setBusy(false));
          }}
        >
          {words.fixCopy}
        </Button>
      ) : (
        <Button emphasis="secondary" size="small" onClick={() => requestSwitch(walletNetwork)}>
          {CONNECT.switchAppTo(NETWORK_NAMES[walletNetwork])}
        </Button>
      )}
    </div>
  );
}

/**
 * Receive and Send for everyone (Send signs on the account's own path, and waits while there's nothing to send); on
 * Testnet, the day's test funds for any account that exists, the test account and a wallet alike.
 */
function Actions({ accountId, empty }: { accountId: string | null; empty: boolean }) {
  const { setPanelPage } = useShell();
  const { network } = useDeviceSettings();
  const online = useOnline();
  const topUp = network === "testnet" ? accountId : null;
  return (
    <div className={cn("mt-4 grid gap-2", topUp ? "grid-cols-3" : "grid-cols-2")}>
      <ActionTile icon={<ArrowDownLeft />} label={ACCOUNT.receive} onClick={() => setPanelPage("receive")} />
      <ActionTile
        icon={<ArrowUpRight />}
        label={online ? ACCOUNT.send : SYSTEM.offlineAction(ACCOUNT.send)}
        hint={online && empty ? SEND.nothingToSend : undefined}
        disabled={!online || empty}
        onClick={() => setPanelPage("send")}
      />
      {topUp ? <TopUpTile accountId={topUp} /> : null}
    </div>
  );
}

function ActionTile({
  icon,
  label,
  hint,
  onClick,
  disabled,
  loading,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className="flex min-h-20 flex-col items-start justify-between gap-2 rounded-16 bg-surface2 p-3 text-left transition-colors hover:bg-surface3 disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-5 [&_svg]:text-accent1-ink"
    >
      {loading ? (
        <span
          aria-hidden
          className="size-5 animate-spin rounded-full border-2 border-accent1 border-r-transparent"
        />
      ) : (
        icon
      )}
      <span>
        <span className="block text-button-3 text-neutral1">{label}</span>
        {hint ? <span className="block text-body-4 text-neutral2">{hint}</span> : null}
      </span>
    </button>
  );
}

/** "Get test funds": once a day; when it isn't time yet it says when, and when stock is out it says so. */
function TopUpTile({ accountId }: { accountId: string }) {
  const clock = useClock();
  const { network } = useDeviceSettings();
  const online = useOnline();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const next = useQuery({
    queryKey: ["top-up-next", accountId],
    queryFn: () => nextTopUp(accountId as `0.0.${number}`),
    staleTime: 30_000,
  });
  const waitUntil = next.data?.nextAt ?? null;
  const out = next.data ? !next.data.open : false;
  const hint = waitUntil
    ? TOP_UP.nextAt(clock.time(waitUntil))
    : out
      ? TEST_ACCOUNT_COPY.outShort
      : undefined;

  const run = async () => {
    setBusy(true);
    try {
      const answer = await getTestFunds(accountId as `0.0.${number}`);
      const txId = answer.topUp?.txId;
      if (answer.topUp?.state === "sent" && txId) {
        toast(TOP_UP.sent, {
          action: {
            label: ACCOUNT.onHashScan,
            onClick: () => window.open(hashscanTx(network, txId), "_blank"),
          },
        });
      } else {
        toast.error(answer.condition === "test-funds-wait" ? TOP_UP.notYet : TEST_ACCOUNT_COPY.outShort);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["top-up-next", accountId] });
      void queryClient.invalidateQueries({ queryKey: ["account", network] });
    }
  };

  return (
    <ActionTile
      icon={<Droplet />}
      label={online ? ACCOUNT.getTestFunds : SYSTEM.offlineAction(ACCOUNT.getTestFunds)}
      hint={hint}
      disabled={!online || Boolean(waitUntil) || out}
      loading={busy}
      onClick={() => void run()}
    />
  );
}

function BalanceRow({
  logo,
  symbol,
  amount,
  value,
  missing = false,
  logoClass,
}: {
  logo: string;
  symbol: string;
  amount: string | null;
  value: string | null;
  missing?: boolean;
  logoClass?: string;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3">
      {/* biome-ignore lint/performance/noImgElement: small static token logos */}
      <img src={logo} alt="" width={32} height={32} className={cn("size-8 rounded-full", logoClass)} />
      <span className="flex-1 text-body-2 text-neutral1">{symbol}</span>
      {missing ? (
        <span className="text-body-3 text-neutral2">{ACCOUNT.cantHold}</span>
      ) : amount === null ? (
        <span aria-hidden className="h-5 w-20 animate-pulse rounded-8 bg-skeleton" />
      ) : (
        <span className="text-right">
          <span className="block text-body-2 text-neutral1 tabular-nums">{amount}</span>
          {value ? <span className="block text-body-4 text-neutral2 tabular-nums">{value}</span> : null}
        </span>
      )}
    </div>
  );
}

function ExternalRow({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="-mx-2 flex min-h-10 items-center gap-2 rounded-12 px-2 text-neutral1 hover:bg-surface2 [&_svg]:size-4 [&_svg]:text-neutral2"
    >
      {icon}
      <span className="flex-1">{children}</span>
      <ArrowUpRight />
    </a>
  );
}
