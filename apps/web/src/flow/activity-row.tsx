"use client";

import type { Network } from "@kakehiki/core";
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  ChartCandlestick,
  Check,
  CircleAlert,
  CircleStop,
  FilePen,
  Fuel,
  Gauge,
  HandCoins,
  Landmark,
  ListOrdered,
  type LucideIcon,
  PenLine,
  Repeat,
  ShieldCheck,
  Vault,
  X,
} from "lucide-react";
import { useClock } from "@/clock/use-clock";
import { ACTIVITY, failureCopy, MARKETS } from "@/copy/web";
import { formatHbar, formatUsdc, shortAddress } from "@/format";
import { cn } from "@/kit/cn";
import { TokenLogo } from "@/kit/token-logo";
import { useMoney } from "@/settings/use-money";
import { hashscanTx } from "@/wallet/sign";
import { type ActivityView, OPEN_VIEW_STATES } from "./activity-api";

type Tone = "open" | "done" | "failed" | "quiet";

const ICONS: Record<string, LucideIcon> = {
  send: ArrowUpRight,
  "allow-usdc": ShieldCheck,
  "allow-whbar": ShieldCheck,
  "spending-limit": Gauge,
  revoke: Gauge,
  "keep-my-work": ArrowRightLeft,
  call: ChartCandlestick,
  "sell-back": ArrowDownLeft,
  fill: ChartCandlestick,
  collect: ArrowDownLeft,
  "stake-back": ArrowDownLeft,
  paid: ArrowDownLeft,
  refunded: ArrowDownLeft,
  "agent-limits": ShieldCheck,
  "agent-revoke": X,
  "dca-open": Repeat,
  "dca-gas": Fuel,
  "dca-stop": CircleStop,
  "orders-grant": ListOrdered,
  "orders-hbar": ArrowRightLeft,
  "order-cancel": X,
  wrap: ArrowRightLeft,
  unwrap: ArrowRightLeft,
  "borrow-collateral": Landmark,
  "borrow-withdraw": Landmark,
  borrow: HandCoins,
  repay: HandCoins,
  "guardian-set": ShieldCheck,
  "guardian-revoke": X,
  "treasury-create": Vault,
  "treasury-propose": FilePen,
  "treasury-sign": PenLine,
  "treasury-cancel": X,
};

/** Actions on a round: their line names the round and side ("BTC 12:05–12:10 · Up"), not a recipient. */
const ON_A_ROUND: ReadonlySet<string> = new Set(["call", "sell-back", "fill", "collect", "stake-back"]);
/** Actions whose amount left the account. */
const SPENT: ReadonlySet<string> = new Set([
  "send",
  "call",
  "dca-open",
  "dca-gas",
  "repay",
  "borrow-collateral",
]);

/** A live call or sale that ended without a fill (its transaction went through, the House never filled it). */
function unfilled(row: ActivityView): string | null {
  if (row.state !== "cancelled" || (row.failure !== "not_filled" && row.failure !== "expired")) return null;
  const expired = row.failure === "expired";
  if (row.action === "sell-back") return expired ? ACTIVITY.saleExpired : ACTIVITY.saleNotFilled;
  return expired ? ACTIVITY.callExpired : ACTIVITY.callNotFilled;
}

/**
 * What a row says: its title, the line under it, its amount (signed when money left), and how it ended. `round` names
 * a chain row's round ("BTC 12:05–12:10 · Up"), as the page writes it for its own rows.
 */
export function describeActivity(row: ActivityView, round: string | null = null) {
  // The House paying a win or refunding a voided round is a payment, not something you collected.
  const kind =
    row.action === "spending-limit" && row.amount === "0"
      ? "revoke"
      : row.actor === "house" && row.action === "collect"
        ? "paid"
        : row.actor === "house" && row.action === "stake-back"
          ? "refunded"
          : row.action;
  const open = OPEN_VIEW_STATES.includes(row.state);
  const tone: Tone = open
    ? "open"
    : row.state === "failed"
      ? "failed"
      : row.state === "rejected" || row.state === "expired" || row.state === "cancelled"
        ? "quiet"
        : "done";
  const words = ACTIVITY.rows[kind] ?? ACTIVITY.other;
  // A declined or never-sent action didn't fail: it's named, and the line under it says what happened.
  const title = { open: words.open, done: words.done, failed: words.failed, quiet: words.stopped }[tone];

  const onRound = row.to ?? round;
  let detail: string | null = null;
  if (unfilled(row)) detail = `${onRound ? `${onRound} · ` : ""}${unfilled(row)}`;
  else if (row.state === "unknown") detail = ACTIVITY.checking;
  else if (row.state === "rejected") detail = ACTIVITY.rejected;
  else if (row.state === "expired") detail = ACTIVITY.expired;
  else if (row.state === "failed") detail = failureCopy(row.failure);
  else if (row.action === "spending-limit") detail = ACTIVITY.vault;
  else if (onRound && ON_A_ROUND.has(row.action)) detail = onRound;
  else if (row.to) detail = ACTIVITY.to(row.to.startsWith("0x") ? shortAddress(row.to) : row.to);

  let amount: string | null = null;
  if (row.amount && row.token && kind !== "revoke") {
    const units = BigInt(row.amount);
    const text = row.token === "USDC" ? formatUsdc(units) : formatHbar(units);
    // Money that left the account is signed; a limit is a ceiling, not a movement.
    amount = `${SPENT.has(row.action) && tone !== "quiet" ? "−" : ""}${text} ${row.token}`;
  }
  return { kind, title, detail, amount, tone, icon: ICONS[kind] ?? Check };
}

/** The token's logo (or the action's icon) with a small badge saying how it ended: spinning while it's open. */
function RowMark({ token, icon: Icon, tone }: { token: string | null; icon: LucideIcon; tone: Tone }) {
  return (
    <span className="relative inline-flex size-10 shrink-0">
      {token ? (
        <TokenLogo symbol={token} className="size-10" />
      ) : (
        <span className="flex size-10 items-center justify-center rounded-full bg-surface2 text-neutral1 [&_svg]:size-5">
          <Icon />
        </span>
      )}
      <span
        aria-hidden
        className={cn(
          "absolute -right-0.5 -bottom-0.5 flex size-[18px] items-center justify-center rounded-full border-2 border-surface1 [&_svg]:size-2.5",
          tone === "failed" ? "bg-critical text-on-fill" : "bg-surface3 text-neutral1",
        )}
      >
        {tone === "open" ? (
          <span className="size-2.5 animate-spin rounded-full border-[1.5px] border-neutral1 border-r-transparent" />
        ) : tone === "failed" ? (
          <CircleAlert strokeWidth={3} />
        ) : tone === "quiet" ? (
          <X strokeWidth={3} />
        ) : (
          <Icon strokeWidth={3} />
        )}
      </span>
    </span>
  );
}

/**
 * One Activity row, the same in the account panel and on `/portfolio/activity`: the token with a badge for how it
 * ended (spinning while open), what happened and to whom, the amount (signed when money left, masked by Hide
 * amounts), when, and the HashScan link: the whole row opens it. `wide` adds the By column for the page's table.
 */
export function ActivityItem({
  row,
  network,
  wide = false,
}: {
  row: ActivityView;
  network: Network;
  wide?: boolean;
}) {
  const clock = useClock();
  const money = useMoney();
  const round = row.round
    ? `${row.round.asset} ${clock.window(row.round.startMs, row.round.endMs)} · ${row.round.side === "up" ? MARKETS.up : MARKETS.down}`
    : null;
  const line = describeActivity(row, round);
  const at = new Date(row.createdAt);
  const linked = row.txId && line.tone !== "quiet";
  const body = (
    <>
      <RowMark token={row.token} icon={line.icon} tone={line.tone} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-2 text-neutral1">{line.title}</span>
        {line.detail ? (
          <span
            className={cn(
              "block truncate text-body-4",
              line.tone === "failed" ? "text-critical" : "text-neutral2",
            )}
          >
            {line.detail}
          </span>
        ) : null}
      </span>
      {wide ? (
        <span className="flex w-36 shrink-0 items-center gap-2 text-body-3 text-neutral2 max-md:hidden">
          {row.agent ? (
            <>
              {/* biome-ignore lint/performance/noImgElement: the agent's picture, served from its own route */}
              <img
                src={`/api/agents/${row.agent.id}/picture`}
                alt=""
                className="size-5 shrink-0 rounded-full bg-surface2"
              />
              <span className="truncate">{row.agent.name}</span>
            </>
          ) : (
            <span className="truncate">{ACTIVITY.by[row.actor]}</span>
          )}
        </span>
      ) : null}
      <span className="shrink-0 text-right">
        {line.amount ? (
          <span
            className={cn(
              "block text-body-3 tabular-nums",
              line.tone === "quiet" ? "text-neutral3 line-through" : "text-neutral1",
            )}
          >
            {money(line.amount)}
          </span>
        ) : null}
        <time dateTime={row.createdAt} title={clock.dateTime(at)} className="block text-body-4 text-neutral2">
          {clock.ago(at)}
        </time>
      </span>
      {linked ? <ArrowUpRight aria-hidden className="size-4 shrink-0 text-neutral3" /> : null}
    </>
  );
  const className = "-mx-2 flex min-h-16 items-center gap-3 rounded-12 px-2 py-2";
  if (!linked) return <div className={className}>{body}</div>;
  return (
    <a
      href={hashscanTx(network, row.txId as string)}
      target="_blank"
      rel="noopener"
      aria-label={`${line.title}${line.amount ? `, ${money(line.amount)}` : ""} · ${ACTIVITY.onHashScan}`}
      className={cn(className, "transition-colors hover:bg-surface2")}
    >
      {body}
    </a>
  );
}

const SKELETON_KEYS = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

/** Rows shaped like Activity rows while the first page loads. */
export function ActivitySkeleton({ count }: { count: number }) {
  return (
    <div aria-hidden className="flex flex-col">
      {SKELETON_KEYS.slice(0, count).map((key) => (
        <span key={key} className="flex min-h-16 items-center gap-3">
          <span className="size-10 shrink-0 animate-pulse rounded-full bg-skeleton" />
          <span className="flex flex-1 flex-col gap-1.5">
            <span className="h-4 w-2/5 animate-pulse rounded-8 bg-skeleton" />
            <span className="h-3 w-1/4 animate-pulse rounded-8 bg-skeleton" />
          </span>
          <span className="h-4 w-16 animate-pulse rounded-8 bg-skeleton" />
        </span>
      ))}
    </div>
  );
}
