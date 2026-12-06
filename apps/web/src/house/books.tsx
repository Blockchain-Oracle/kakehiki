"use client";

import {
  type CostKind,
  DAY_MS,
  dayStartMs,
  type Funding,
  LEDGER_POST_EVERY_MS,
  LEDGER_SETTLE_MS,
  type LedgerCallRow,
  type LedgerCost,
  type Network,
} from "@kakehiki/core";
import { Check, ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { HOUSE, MARKETS, SYSTEM } from "@/copy/web";
import { formatUsd, shortAddress } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { IconButton } from "@/kit/icon-button";
import { EmptyNote, RetryNote } from "@/kit/states";
import { AssetLogo } from "@/markets/asset-logo";
import { seriesHref } from "@/markets/model";
import type { HouseBooks } from "@/server/house-ledger";
import { hashscanAccount, hashscanTopic, hashscanTx } from "@/wallet/sign";
import { dollars, FIRST_BOOKS_DAY, formatSignedUsd, shareOut, shiftDay, signedTone, utcDayOf } from "./model";
import { useBooks, useCostTxs } from "./use-house";

const ROWS_PAGE = 20;
/**
 * Every figure as the page shows it, cut toward zero like every amount in the app (a balance never shows more than is
 * held): dollars in whole cents, HBAR in hundredths. A total on the statement is added from these, so what a reader
 * adds up is what the total says; where the exact amounts differ from that by a fraction, its note says so.
 */
const hundredthsOf = (tinybar: string | number) => Math.trunc(Number(tinybar) / 1e6);
const centsOf = (usd: number) => Math.trunc(Math.round(usd * 1e6) / 1e4);
const hbar = (tinybar: string | number) => (hundredthsOf(tinybar) / 100).toFixed(2);
const hbarText = (tinybar: string | number) => `${hbar(tinybar)}\u00a0HBAR`;
const signedHbar = (tinybar: number) => `${tinybar < 0 ? "−" : "+"}${hbarText(Math.abs(tinybar))}`;
const signedHundredths = (h: number) => `${h < 0 ? "−" : "+"}${(Math.abs(h) / 100).toFixed(2)}\u00a0HBAR`;
/** The network fees as their kinds show them, so the row adds up from the kinds it opens to. */
/** The network fees row: the day's fees cut like every figure, in cents and in hundredths of an HBAR. */
const feeCents = (ledger: HouseBooks["ledger"]) => centsOf(ledger.costs.kinds.reduce((n, k) => n + k.usd, 0));
const feeHundredths = (ledger: HouseBooks["ledger"]) =>
  hundredthsOf(ledger.costs.kinds.reduce((n, k) => n + Number(k.tinybar), 0));
/** Each kind under the fees row as it shows, so the kinds add up to the row exactly (`shareOut`). */
const kindsShown = (ledger: HouseBooks["ledger"]) => {
  const kinds = ledger.costs.kinds;
  const cents = shareOut(
    kinds.map((k) => Math.round(k.usd * 1e6) / 1e4),
    feeCents(ledger),
  );
  const hundredths = shareOut(
    kinds.map((k) => Number(k.tinybar) / 1e6),
    feeHundredths(ledger),
  );
  return kinds.map((k, i) => ({ cost: k, cents: cents[i] ?? 0, hundredths: hundredths[i] ?? 0 }));
};
/** Rounds ran if prices were recorded or rounds kept up that day; other fees (a topic, an association) don't say so. */
const roundsRan = (ledger: HouseBooks["ledger"]) =>
  ledger.costs.kinds.some((k) => (k.kind === "prices" || k.kind === "rounds") && k.count > 0);
/** Under half a hundredth of an HBAR shows as 0.00: a difference that small isn't one. */
const HBAR_SLACK = 500_000;
/** A vault reading this close to midnight stands for the balance at midnight (the vault is read once a minute). */
const READ_SLACK_MS = 2 * 60_000;
const sumTinybar = (rows: readonly { tinybar: string }[]) => rows.reduce((n, r) => n + Number(r.tinybar), 0);
/** A settlement fee to a hundredth of a cent ($0.0042, $0.0300): fees run under a cent, and a list keeps one precision. */
const usdFine = (base: string) => `$${dollars(base).toFixed(4)}`;
/** One transaction's network fee to a ten-thousandth of an HBAR (0.0042 HBAR): most cost under a hundredth. */
const hbarFine = (tinybar: string) => `${(Math.trunc(Number(tinybar) / 1e4) / 1e4).toFixed(4)}\u00a0HBAR`;
/** USDC base units in a cent (6 decimals). */
const BASE_PER_CENT = BigInt(10_000);
/** Half a cent in base units: a gap under it is no gap, since nothing on the page shows less than a cent. */
const HALF_CENT = BigInt(5_000);
/**
 * The whole cents an amount shows on screen: cut toward zero like formatUsd (3.589 reads 3.58), counted in base
 * units because a float can't hold every cent (0.29 * 100 is 28.999…).
 */
const centsShown = (base: string | bigint) => BigInt(base) / BASE_PER_CENT;
/** USDC (base units, signed) the day's swaps moved on the House agent's account: spent buying, in from selling. */
const boughtUsdc = (ledger: HouseBooks["ledger"]) =>
  ledger.bought.rows.reduce((n, b) => n + BigInt(b.usdc), BigInt(0));
const soldUsdc = (ledger: HouseBooks["ledger"]) =>
  ledger.sent.reduce((n, s) => n + BigInt(s.usdc), BigInt(0));
const absBig = (n: bigint) => (n < BigInt(0) ? -n : n);
/** A time on the UTC clock ("00:10"), for the day's own boundaries. */
const utcClock = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/**
 * The House's books for one UTC day (A8), as one statement under named groups: the trading result split by who funded
 * each caller (only outside money is revenue, R52); the settlement fees the vault paid its agent; our own funding of
 * the agent's HBAR; its swaps; its costs, network fees by kind and its thinking (R55); the net; and the day's record
 * on its topic (R58). Every row opens to its transactions on HashScan. Then every call that finished, with its caller.
 */
export function Books({ net }: { net: Network }) {
  const clock = useClock();
  const today = utcDayOf(Date.now());
  const [day, setDay] = useState(today);
  const query = useBooks(net, day);
  const books = query.data;
  const shown = books?.ledger.day === day ? books : query.isPlaceholderData ? books : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <IconButton
            size="small"
            label={HOUSE.books.previous}
            disabled={day <= (books?.firstDay ?? FIRST_BOOKS_DAY)}
            onClick={() => setDay(shiftDay(day, -1))}
            className="disabled:opacity-40"
          >
            <ChevronLeft />
          </IconButton>
          <h3
            className="min-w-28 text-center text-subheading-2 text-neutral1 tabular-nums"
            aria-live="polite"
          >
            {day === today ? HOUSE.books.today : clock.utcDay(day)}
          </h3>
          <IconButton
            size="small"
            label={HOUSE.books.next}
            disabled={day >= today}
            onClick={() => setDay(shiftDay(day, 1))}
            className="disabled:opacity-40"
          >
            <ChevronRight />
          </IconButton>
        </div>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-4 text-neutral2">
          <span>
            {shown
              ? `${shown.ledger.final ? HOUSE.books.final : `${HOUSE.books.soFar} · ${HOUSE.books.asOf(clock.clock(shown.balances.closeMs))}`} · `
              : null}
            {clock.zone.timeZone === "UTC" ? HOUSE.books.utc : HOUSE.books.utcTimes(clock.zoneName)}
          </span>
          {/* Books already on screen stay, with their time, when a newer read fails: say so, and offer it again. */}
          {shown && query.isError ? (
            <>
              <span className="text-warning-ink">{HOUSE.books.notUpdated}</span>
              <Button size="xsmall" emphasis="secondary" onClick={() => void query.refetch()}>
                <RefreshCw aria-hidden />
                {SYSTEM.retry}
              </Button>
            </>
          ) : null}
        </span>
      </div>

      {shown === undefined ? (
        query.isError ? (
          <RetryNote text={HOUSE.books.failed} onRetry={() => void query.refetch()} />
        ) : (
          <BooksSkeleton />
        )
      ) : (
        <div
          className={cn("flex flex-col gap-6 transition-opacity", query.isPlaceholderData && "opacity-60")}
        >
          <Statement net={net} books={shown} />
          <Calls net={net} calls={shown.ledger.calls} roundsRan={roundsRan(shown.ledger)} />
        </div>
      )}
    </div>
  );
}

/** While the day's books load: the statement's shape, a label and an amount a row. */
function BooksSkeleton() {
  return (
    <div role="status" aria-busy className="flex flex-col rounded-20 border border-surface3 px-4 md:px-5">
      <span className="sr-only">{HOUSE.books.loading}</span>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 border-t border-surface3 py-4 first:border-t-0"
        >
          <span className="flex flex-col gap-1.5">
            <span className="h-4 w-40 animate-pulse rounded-8 bg-skeleton" />
            <span className="h-3 w-24 animate-pulse rounded-8 bg-skeleton" />
          </span>
          <span className="h-4 w-16 animate-pulse rounded-8 bg-skeleton" />
        </div>
      ))}
    </div>
  );
}

/** A row's left side: what it is, and a short line under it. */
function Label({ label, note, strong }: { label: ReactNode; note?: ReactNode; strong?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className={cn("text-neutral1", strong ? "text-body-1" : "text-body-2")}>{label}</span>
      {note ? <span className="text-body-4 text-neutral2">{note}</span> : null}
    </span>
  );
}

/** A row's right side: the amount, in its tone, with a second unit under it. */
function Amount({
  value,
  sub,
  tone = "text-neutral1",
  strong,
}: {
  value: string;
  sub?: string;
  tone?: string;
  strong?: boolean;
}) {
  return (
    <span className="flex shrink-0 flex-col items-end text-right tabular-nums">
      <span className={cn(strong ? "text-body-1" : "text-body-2", tone)}>{value}</span>
      {/* On a phone a long sub-line wraps, so the note beside it keeps room. */}
      {sub ? <span className="text-body-4 text-neutral2 max-md:max-w-32">{sub}</span> : null}
    </span>
  );
}

function Line(props: {
  label: ReactNode;
  note?: ReactNode;
  value: string;
  sub?: string;
  tone?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <Label label={props.label} note={props.note} strong={props.strong} />
      <Amount value={props.value} sub={props.sub} tone={props.tone} strong={props.strong} />
    </div>
  );
}

/** A row that opens to its parts: each transaction behind it, or the kinds under a total. */
function Expand({
  label,
  note,
  value,
  sub,
  tone,
  children,
}: {
  label: ReactNode;
  note?: ReactNode;
  value: string;
  sub?: string;
  tone?: string;
  children: (open: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="group flex w-full items-start justify-between gap-4 py-2.5 text-left"
      >
        <Label
          label={
            <span className="inline-flex items-center gap-1 group-hover:text-neutral1">
              {label}
              <ChevronDown
                aria-hidden
                className={cn("size-4 text-neutral2 transition-transform", open && "rotate-180")}
              />
            </span>
          }
          note={note}
        />
        <Amount value={value} sub={sub} tone={tone} />
      </button>
      {open ? <div className="mb-3 rounded-12 bg-surface2 p-3">{children(open)}</div> : null}
    </div>
  );
}

/** One transaction in an opened row: when (and what) on HashScan, anything beside it, and its amount. */
function TxLine({
  net,
  tx,
  atMs,
  what,
  beside,
  amount,
}: {
  net: Network;
  tx: string;
  atMs: number;
  what?: string;
  beside?: ReactNode;
  amount: string;
}) {
  const clock = useClock();
  return (
    <li className="flex items-center justify-between gap-3 text-body-3 tabular-nums">
      {/* On a phone what it was (a sender, a kind) takes its own line under the time, so it is never cut. */}
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <HashscanLink href={hashscanTx(net, tx)} quiet>
          {clock.clock(atMs, true)}
        </HashscanLink>
        {what ? (
          <span className="order-last basis-full text-body-4 text-neutral2 md:order-none md:basis-auto md:text-body-3">
            <span aria-hidden className="hidden md:inline">
              ·{" "}
            </span>
            {what}
          </span>
        ) : null}
        {beside}
      </span>
      <span className="shrink-0 text-neutral1">{amount}</span>
    </li>
  );
}

/** Rows of transactions, 20 at a time. */
function TxList<T>({ rows, render }: { rows: readonly T[]; render: (row: T) => ReactNode }) {
  const [count, setCount] = useState(ROWS_PAGE);
  return (
    <>
      <ul className="flex flex-col gap-1.5">{rows.slice(0, count).map(render)}</ul>
      {rows.length > count ? (
        <Button
          emphasis="tertiary"
          size="xsmall"
          onClick={() => setCount(count + ROWS_PAGE)}
          className="mt-2"
        >
          {HOUSE.books.more}
        </Button>
      ) : null}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col border-t border-surface3 pt-3 pb-1 first:border-t-0">
      <h4 className="text-body-4 text-neutral2">{title}</h4>
      <div className="flex flex-col divide-y divide-surface3">{children}</div>
    </section>
  );
}

/** What a reading of the vault stands for: midnight when it was taken within a minute or two of it, else its time. */
function readNote(clock: ReturnType<typeof useClock>, readMs: number | null, atMs: number, at: string) {
  if (readMs === null) return HOUSE.books.beforeVault;
  return atMs - readMs <= READ_SLACK_MS ? at : HOUSE.books.vaultRead(clock.clock(readMs));
}

/** "Adds up", and when the figures on screen are a fraction off the exact amounts, which fraction each row drops. */
function AddsUp({ rounded, unit = "usd" }: { rounded?: boolean; unit?: "usd" | "hbar" }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Check aria-hidden className="size-3.5 shrink-0 text-success" />
      {rounded ? HOUSE.books.addsUpRounded[unit] : HOUSE.books.addsUp}
    </span>
  );
}

/** What the day opened with: the vault's capital and the House agent's HBAR at midnight UTC. */
function Opening({ books }: { books: HouseBooks }) {
  const clock = useClock();
  const { capital, hbar, usdc, openMs } = books.balances;
  // The House agent's account opened during this day: what it held at midnight is what it held before it existed.
  const agentNote = (read: boolean) =>
    !read
      ? HOUSE.books.unreadBalance
      : (books.balances.agentOpenedMs ?? null) !== null
        ? HOUSE.books.beforeAgent
        : HOUSE.books.dayStart;
  return (
    <Group title={HOUSE.books.groups.opening}>
      <Line
        label={HOUSE.books.capital}
        note={
          capital.open
            ? readNote(clock, capital.open.ms, openMs, HOUSE.books.dayStart)
            : HOUSE.books.unreadBalance
        }
        value={capital.open ? formatUsd(dollars(capital.open.nav)) : "–"}
      />
      <Line
        label={HOUSE.books.agentHbar}
        note={agentNote(hbar.open !== null)}
        value={hbar.open ? hbarText(hbar.open) : "–"}
      />
      <Line
        label={HOUSE.books.agentUsdc}
        note={agentNote(usdc.open !== null)}
        value={usdc.open ? formatUsd(dollars(usdc.open)) : "–"}
      />
    </Group>
  );
}

/**
 * What the day closed with (or holds now, for today), each with its change and whether the rows above account for
 * it: the agent's HBAR to the tinybar (top-ups and swaps in, sales and fees out); the vault's capital by its trading
 * result less the fees it paid, plus deposits, with anything left named as calls still open at either end.
 */
function Closing({ books }: { books: HouseBooks }) {
  const clock = useClock();
  const { ledger, balances } = books;
  const { capital, hbar, usdc, closeMs } = balances;

  let capitalNote: ReactNode = HOUSE.books.unreadBalance;
  let capitalSub: string | undefined;
  if (capital.close) capitalNote = readNote(clock, capital.close.ms, closeMs, HOUSE.books.dayEnd);
  if (capital.open && capital.close && balances.deposited !== null) {
    // In base units, so the check is exact; dollars only for what's shown.
    const changeBase = BigInt(capital.close.nav) - BigInt(capital.open.nav);
    const depositedBase = BigInt(balances.deposited);
    const restBase = changeBase - (BigInt(ledger.revenue.total) - BigInt(ledger.fees.total) + depositedBase);
    const changeCents = centsShown(capital.close.nav) - centsShown(capital.open.nav);
    const change = Number(changeCents) / 100;
    const deposited = dollars(depositedBase);
    // The rows show whole cents: say so when the cents on screen are a cent off the change though the amounts close.
    const shown =
      centsShown(ledger.revenue.outside) +
      centsShown(ledger.revenue.ours) -
      centsShown(ledger.fees.total) +
      centsShown(depositedBase);
    capitalNote =
      absBig(restBase) < HALF_CENT ? (
        <AddsUp rounded={shown !== changeCents} />
      ) : (
        HOUSE.books.openCalls(formatSignedUsd(dollars(restBase)))
      );
    capitalSub =
      deposited > 0
        ? `${formatSignedUsd(change)} ${HOUSE.books.deposited(formatUsd(deposited))}`
        : formatSignedUsd(change);
  }

  let hbarNote: ReactNode = HOUSE.books.unreadBalance;
  let hbarSub: string | undefined;
  if (hbar.open && hbar.close) {
    const change = Number(hbar.close) - Number(hbar.open);
    const rows =
      sumTinybar(ledger.topUps) +
      Number(ledger.bought.tinybar) -
      sumTinybar(ledger.sent) -
      Number(ledger.costs.tinybar);
    const gap = change - rows;
    const changeShown = hundredthsOf(hbar.close) - hundredthsOf(hbar.open);
    const rowsShown =
      hundredthsOf(sumTinybar(ledger.topUps)) +
      hundredthsOf(ledger.bought.tinybar) -
      hundredthsOf(sumTinybar(ledger.sent)) -
      feeHundredths(ledger);
    hbarNote =
      Math.abs(gap) < HBAR_SLACK ? (
        <AddsUp rounded={rowsShown !== changeShown} unit="hbar" />
      ) : (
        HOUSE.books.notInRows(signedHbar(gap).replace("\u00a0HBAR", ""))
      );
    hbarSub = signedHundredths(changeShown);
  }

  // The agent's USDC: settlement fees in (to the unit, from the vault's events), and what each swap moved.
  let usdcNote: ReactNode = HOUSE.books.unreadBalance;
  let usdcSub: string | undefined;
  if (usdc.open && usdc.close) {
    const change = BigInt(usdc.close) - BigInt(usdc.open);
    const rows = BigInt(ledger.fees.total) + boughtUsdc(ledger) + soldUsdc(ledger);
    const gap = change - rows;
    // The rows show whole cents (fees, then the USDC each kind of swap moved): a cent off says so, like the vault's.
    const shown =
      centsShown(ledger.fees.total) + centsShown(boughtUsdc(ledger)) + centsShown(soldUsdc(ledger));
    const changeShown = centsShown(usdc.close) - centsShown(usdc.open);
    usdcNote =
      gap === BigInt(0) ? (
        <AddsUp rounded={shown !== changeShown} />
      ) : (
        HOUSE.books.usdcNotInRows(formatSignedUsd(dollars(gap)))
      );
    usdcSub = formatSignedUsd(Number(changeShown) / 100);
  }

  return (
    <Group title={ledger.final ? HOUSE.books.groups.closing : HOUSE.books.groups.now(clock.clock(closeMs))}>
      <Line
        label={HOUSE.books.capital}
        note={capitalNote}
        value={capital.close ? formatUsd(dollars(capital.close.nav)) : "–"}
        sub={capitalSub}
      />
      <Line
        label={HOUSE.books.agentHbar}
        note={hbarNote}
        value={hbar.close ? hbarText(hbar.close) : "–"}
        sub={hbarSub}
      />
      <Line
        label={HOUSE.books.agentUsdc}
        note={usdcNote}
        value={usdc.close ? formatUsd(dollars(usdc.close)) : "–"}
        sub={usdcSub}
      />
    </Group>
  );
}

/** When a day not yet on the topic gets there: its time once the day has settled, or the agent's pace after that. */
function postNote(day: string, nowMs = Date.now()): string {
  const postsAt = dayStartMs(day) + DAY_MS + LEDGER_SETTLE_MS;
  return nowMs < postsAt
    ? HOUSE.books.postsAt(utcClock(postsAt))
    : HOUSE.books.waiting(LEDGER_POST_EVERY_MS / 60_000);
}

/** The day as one statement, group by group, down to the net and its record on HCS. */
function Statement({ net, books }: { net: Network; books: HouseBooks }) {
  const { ledger, post, topic } = books;
  const count = (f: Funding) => ledger.calls.filter((c) => c.funding === f).length;
  const outside = dollars(ledger.revenue.outside);
  const ours = dollars(ledger.revenue.ours);
  const thinking = ledger.thinking;
  const fees = feeCents(ledger) / 100;
  const thinkingShown = centsOf(thinking.usd);
  // The net and its outside-only line, added from the rows above as they show.
  const costsShown = feeCents(ledger) + thinkingShown;
  const netShown = Number(centsShown(ledger.revenue.outside) + centsShown(ledger.revenue.ours)) - costsShown;
  const outsideShown = Number(centsShown(ledger.revenue.outside)) - costsShown;
  const feeCount = ledger.costs.kinds.reduce((n, k) => n + k.count, 0);
  const topUps = sumTinybar(ledger.topUps);
  const sold = sumTinybar(ledger.sent);
  const deposits = books.balances.deposits ?? [];
  return (
    <div className="flex flex-col rounded-20 border border-surface3 px-4 pt-1 md:px-5">
      <Opening books={books} />

      <Group title={HOUSE.books.groups.trading}>
        <Line
          label={HOUSE.books.outside}
          note={HOUSE.books.count(count("outside"))}
          value={formatSignedUsd(outside)}
          tone={signedTone(outside)}
        />
        <Line
          label={HOUSE.books.ours}
          note={HOUSE.books.oursNote(HOUSE.books.count(count("ours")))}
          value={formatSignedUsd(ours)}
          tone={signedTone(ours)}
        />
      </Group>

      <Group title={HOUSE.books.groups.fees}>
        {ledger.fees.rows.length === 0 ? (
          <Line
            label={HOUSE.books.settleFees}
            note={HOUSE.books.settleFeesNote(HOUSE.books.rounds(0))}
            value={formatUsd(0)}
          />
        ) : (
          <Expand
            label={HOUSE.books.settleFees}
            note={HOUSE.books.settleFeesNote(HOUSE.books.rounds(ledger.fees.rows.length))}
            value={formatUsd(dollars(ledger.fees.total))}
          >
            {() => (
              <TxList
                rows={[...ledger.fees.rows].sort((a, b) => b.atMs - a.atMs)}
                render={(f) => (
                  <TxLine key={f.tx} net={net} tx={f.tx} atMs={f.atMs} amount={usdFine(f.fee)} />
                )}
              />
            )}
          </Expand>
        )}
      </Group>

      <Group title={HOUSE.books.groups.funding}>
        {deposits.length > 0 ? (
          <Expand
            label={books.balances.capital.open?.ms === null ? HOUSE.books.seeded : HOUSE.books.deposits}
            note={HOUSE.books.depositsNote(
              deposits.length,
              deposits.filter((d) => d.funding === "outside").length,
            )}
            value={`+${formatUsd(deposits.reduce((n, d) => n + dollars(d.amount), 0))}`}
          >
            {() => (
              <TxList
                rows={[...deposits].sort((a, b) => b.atMs - a.atMs)}
                render={(d) => (
                  <TxLine
                    key={d.tx}
                    net={net}
                    tx={d.tx}
                    atMs={d.atMs}
                    what={HOUSE.books.from(d.from ?? "–")}
                    beside={<FundingChip funding={d.funding} />}
                    amount={`+${formatUsd(dollars(d.amount))}`}
                  />
                )}
              />
            )}
          </Expand>
        ) : null}
        {ledger.topUps.length === 0 ? (
          <Line label={HOUSE.books.topUps} note={HOUSE.books.noTopUps} value={hbarText(0)} />
        ) : (
          <Expand
            label={HOUSE.books.topUps}
            note={HOUSE.books.topUpsNote(
              ledger.topUps.length,
              ledger.topUps.filter((t) => t.funding === "outside").length,
            )}
            value={`+${hbarText(topUps)}`}
            sub={formatUsd(ledger.topUps.reduce((n, t) => n + t.usd, 0))}
          >
            {() => (
              <TxList
                rows={[...ledger.topUps].sort((a, b) => b.atMs - a.atMs)}
                render={(t) => (
                  <TxLine
                    key={t.tx}
                    net={net}
                    tx={t.tx}
                    atMs={t.atMs}
                    what={HOUSE.books.from(t.from ?? "–")}
                    beside={<FundingChip funding={t.funding} />}
                    amount={`+${hbarText(t.tinybar)}`}
                  />
                )}
              />
            )}
          </Expand>
        )}
      </Group>

      {ledger.bought.count > 0 || ledger.sent.length > 0 ? (
        <Group title={HOUSE.books.groups.swaps}>
          {ledger.bought.count > 0 ? (
            <Expand
              label={HOUSE.books.bought}
              note={HOUSE.books.swaps(ledger.bought.count)}
              value={`+${hbarText(ledger.bought.tinybar)}`}
              sub={formatSignedUsd(dollars(boughtUsdc(ledger)))}
            >
              {() => (
                <TxList
                  rows={ledger.bought.rows}
                  render={(b) => (
                    <TxLine key={b.tx} net={net} tx={b.tx} atMs={b.atMs} amount={`+${hbarText(b.tinybar)}`} />
                  )}
                />
              )}
            </Expand>
          ) : null}
          {ledger.sent.length > 0 ? (
            <Expand
              label={HOUSE.books.sold}
              note={HOUSE.books.swaps(ledger.sent.length)}
              value={`−${hbarText(sold)}`}
              sub={formatSignedUsd(dollars(soldUsdc(ledger)))}
            >
              {() => (
                <TxList
                  rows={[...ledger.sent].sort((a, b) => b.atMs - a.atMs)}
                  render={(s) => (
                    <TxLine
                      key={s.tx}
                      net={net}
                      tx={s.tx}
                      atMs={s.atMs}
                      what={HOUSE.books.to(s.to ?? "–")}
                      amount={`−${hbarText(s.tinybar)}`}
                    />
                  )}
                />
              )}
            </Expand>
          ) : null}
        </Group>
      ) : null}

      <Group title={HOUSE.books.groups.costs}>
        {feeCount === 0 ? (
          <Line label={HOUSE.books.fees} note={HOUSE.books.times(0)} value={formatUsd(0)} />
        ) : (
          <Expand
            label={HOUSE.books.fees}
            note={HOUSE.books.times(feeCount)}
            value={formatSignedUsd(-fees)}
            sub={`${(feeHundredths(ledger) / 100).toFixed(2)}\u00a0HBAR`}
            tone={signedTone(-fees)}
          >
            {() => (
              <div className="flex flex-col divide-y divide-surface3">
                {kindsShown(ledger).map(({ cost, cents, hundredths }) => (
                  <KindRow
                    key={cost.kind}
                    net={net}
                    day={ledger.day}
                    cost={cost}
                    cents={cents}
                    hundredths={hundredths}
                  />
                ))}
              </div>
            )}
          </Expand>
        )}
        <Line
          label={HOUSE.books.thinking}
          note={
            thinking.withModel === 0 ? (
              HOUSE.books.byRules
            ) : (
              <>
                {HOUSE.books.thinkingCost(thinking.decisions, thinking.withModel)}
                {" · "}
                {thinking.paymentTx ? (
                  <HashscanLink href={hashscanTx(net, thinking.paymentTx)} className="inline-flex">
                    {HOUSE.books.thinkingPaid}
                  </HashscanLink>
                ) : (
                  HOUSE.books.thinkingDue
                )}
              </>
            )
          }
          value={formatSignedUsd(-thinkingShown / 100)}
          tone={signedTone(-thinkingShown / 100)}
        />
      </Group>

      <div className="border-t border-surface3 pt-1">
        <Line
          label={HOUSE.books.net}
          note={HOUSE.books.netNote}
          value={formatSignedUsd(netShown / 100)}
          sub={HOUSE.books.netOutside(formatSignedUsd(outsideShown / 100))}
          tone={signedTone(netShown / 100)}
          strong
        />
      </div>

      <Closing books={books} />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-surface3 py-3 text-body-3">
        <span className="text-neutral2">{HOUSE.books.record}</span>
        {post && topic && post.sequence !== null ? (
          <HashscanLink href={hashscanTx(net, post.transactionId)} className="font-mono">
            {HOUSE.books.posted(topic, post.sequence)}
          </HashscanLink>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 text-neutral2">
            {postNote(ledger.day)}
            {topic ? (
              <HashscanLink href={hashscanTopic(net, topic)} className="font-mono">
                {topic}
              </HashscanLink>
            ) : null}
          </span>
        )}
      </div>
    </div>
  );
}

/** One kind of network fee, opening to each of its transactions (read when opened: a busy day has hundreds). */
/** A transaction's kind in words: "Token association", or the mirror's own name in lower case. */
const txName = (name: string) => HOUSE.books.txNames[name] ?? name.toLowerCase();

function KindRow({
  net,
  day,
  cost,
  cents,
  hundredths,
}: {
  net: Network;
  day: string;
  cost: LedgerCost;
  /** What it shows, shared out so the kinds add up to the fees row. */
  cents: number;
  hundredths: number;
}) {
  const [open, setOpen] = useState(false);
  const query = useCostTxs(net, day, cost.kind as CostKind, open);
  return (
    <div className="py-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="group flex w-full items-baseline justify-between gap-3 text-left text-body-3 tabular-nums"
      >
        <span className="flex flex-col">
          <span className="inline-flex items-center gap-1 text-neutral1">
            {HOUSE.books.kinds[cost.kind]}
            <ChevronDown
              aria-hidden
              className={cn("size-3.5 text-neutral2 transition-transform", open && "rotate-180")}
            />
          </span>
          <span className="text-body-4 text-neutral2">
            {cost.kind === "other"
              ? `${HOUSE.books.times(cost.count)} · ${cost.names.map(txName).join(", ")}`
              : HOUSE.books.times(cost.count)}
          </span>
        </span>
        <span className="flex flex-col items-end">
          <span className="text-neutral1">{formatUsd(cents / 100)}</span>
          <span className="text-body-4 text-neutral2">{`${(hundredths / 100).toFixed(2)}\u00a0HBAR`}</span>
        </span>
      </button>
      {open ? (
        <div className="mt-2">
          {query.data ? (
            <TxList
              rows={query.data.txs}
              render={(t) => (
                <TxLine
                  key={t.tx}
                  net={net}
                  tx={t.tx}
                  atMs={t.atMs}
                  what={cost.kind === "other" ? txName(t.name) : undefined}
                  amount={hbarFine(t.tinybar)}
                />
              )}
            />
          ) : query.isError ? (
            <RetryNote text={HOUSE.books.txsFailed} onRetry={() => void query.refetch()} className="p-2.5" />
          ) : (
            <div role="status" aria-busy className="flex flex-col gap-1.5">
              <span className="sr-only">{HOUSE.books.loading}</span>
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-4 animate-pulse rounded-8 bg-surface3" />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function FundingChip({ funding }: { funding: Funding }) {
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap rounded-8 px-1.5 py-0.5 text-button-4",
        funding === "outside" ? "bg-accent2 text-accent1-ink" : "bg-surface3 text-neutral2",
      )}
    >
      {HOUSE.books.fundingChip[funding]}
    </span>
  );
}

/** How the call ended, said from the caller's side; the money column beside it says what that meant for the House. */
const END_TONE: Record<LedgerCallRow["end"], string> = {
  won: "text-neutral1",
  lost: "text-neutral1",
  sold: "text-neutral1",
  refunded: "text-neutral2",
};

/** "ETH 5 min 18:15 Up", its name a link to its series. */
function RoundName({ call, logo }: { call: LedgerCallRow; logo: string }) {
  const clock = useClock();
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-neutral1">
      <AssetLogo asset={call.asset} className={logo} />
      <Link
        href={seriesHref(call.asset, call.cadence)}
        prefetch={false}
        className="underline-offset-2 hover:text-accent1-ink hover:underline"
      >
        {call.asset} {MARKETS.cadence[call.cadence]} {clock.clock(call.startMs)}
      </Link>
      <span className={call.side === "up" ? "text-up" : "text-down"}>
        {call.side === "up" ? MARKETS.up : MARKETS.down}
      </span>
    </span>
  );
}

/** Every call that finished that day: its caller and who funded them, how it ended, and what it left the House. */
function Calls({ net, calls, roundsRan }: { net: Network; calls: LedgerCallRow[]; roundsRan: boolean }) {
  const clock = useClock();
  const [count, setCount] = useState(ROWS_PAGE);
  const rows = [...calls].sort((a, b) => b.finishedAtMs - a.finishedAtMs);
  const shown = rows.slice(0, count);
  return (
    <section aria-labelledby="house-calls" className="flex flex-col gap-2">
      <h3 id="house-calls" className="text-subheading-2 text-neutral1">
        {HOUSE.books.callsTitle}
        <span className="text-neutral2"> · {calls.length}</span>
      </h3>
      {rows.length === 0 ? (
        <EmptyNote
          title={HOUSE.books.noCalls}
          body={roundsRan ? HOUSE.books.noCallsBody : HOUSE.books.noRoundsBody}
        />
      ) : (
        <>
          <table className="hidden w-full text-left text-body-3 tabular-nums lg:table">
            <thead className="text-body-4 whitespace-nowrap text-neutral2">
              <tr>
                <th className="py-2 pr-3 font-normal">{`${HOUSE.books.when} · ${clock.zoneName}`}</th>
                <th className="py-2 pr-3 font-normal">{HOUSE.books.round}</th>
                <th className="py-2 pr-3 font-normal">{HOUSE.books.who}</th>
                <th className="py-2 pr-3 text-right font-normal">{HOUSE.books.stake}</th>
                <th className="py-2 pr-3 font-normal">{HOUSE.books.ended}</th>
                <th className="py-2 text-right font-normal">{HOUSE.books.forHouse}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const forHouse = dollars(c.house);
                return (
                  <tr key={c.positionId} className="border-t border-surface3 whitespace-nowrap">
                    <td className="py-2.5 pr-3">
                      {c.finishedTx ? (
                        <HashscanLink href={hashscanTx(net, c.finishedTx)} quiet>
                          {clock.clock(c.finishedAtMs)}
                        </HashscanLink>
                      ) : (
                        <span className="text-neutral1">{clock.clock(c.finishedAtMs)}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <RoundName call={c} logo="size-4" />
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="flex items-center gap-1.5">
                        <HashscanLink
                          href={hashscanAccount(net, c.owner)}
                          quiet
                          className="font-mono text-body-4"
                        >
                          {shortAddress(c.owner)}
                        </HashscanLink>
                        <FundingChip funding={c.funding} />
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right text-neutral1">{formatUsd(dollars(c.stake))}</td>
                    <td className={cn("py-2.5 pr-3", END_TONE[c.end])}>{HOUSE.books.end[c.end]}</td>
                    <td className={cn("py-2.5 text-right", signedTone(forHouse))}>
                      {formatSignedUsd(forHouse)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ul className="flex flex-col lg:hidden">
            {shown.map((c) => {
              const forHouse = dollars(c.house);
              return (
                <li
                  key={c.positionId}
                  className="flex items-center gap-3 border-t border-surface3 py-3 first:border-t-0"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-x-1.5 text-body-3 tabular-nums">
                      <RoundName call={c} logo="size-5" />
                      <span className="text-neutral2">· {formatUsd(dollars(c.stake))}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-4 text-neutral2">
                      {c.finishedTx ? (
                        <HashscanLink href={hashscanTx(net, c.finishedTx)} quiet>
                          {clock.clock(c.finishedAtMs)}
                        </HashscanLink>
                      ) : (
                        <span>{clock.clock(c.finishedAtMs)}</span>
                      )}
                      <HashscanLink href={hashscanAccount(net, c.owner)} quiet className="font-mono">
                        {shortAddress(c.owner)}
                      </HashscanLink>
                      <FundingChip funding={c.funding} />
                      <span className={END_TONE[c.end]}>{HOUSE.books.end[c.end]}</span>
                    </span>
                  </div>
                  <span className={cn("shrink-0 text-body-3 tabular-nums", signedTone(forHouse))}>
                    {formatSignedUsd(forHouse)}
                  </span>
                </li>
              );
            })}
          </ul>
          {rows.length > count ? (
            <Button
              emphasis="tertiary"
              size="small"
              onClick={() => setCount(count + ROWS_PAGE)}
              className="self-center"
            >
              {HOUSE.books.more}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
