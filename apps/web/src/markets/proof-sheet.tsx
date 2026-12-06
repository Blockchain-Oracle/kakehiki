"use client";

import type { Asset, Cadence, Network } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleX, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { MARKETS, PROOF, SERIES } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { Parts, partsOf } from "@/kit/parts";
import { Modal } from "@/kit/sheet";
import { RetryNote } from "@/kit/states";
import type { BoundaryProof, RoundProof } from "@/server/proof";
import { hashscanTopic, hashscanTx } from "@/wallet/sign";
import { formatPrice } from "./format";
import { ASSET_SLUG, type StrikeView } from "./model";
import { type Check, judged, verifyRound } from "./verify-round";

type Verdict =
  | { state: "idle" }
  | { state: "running" }
  | { state: "done"; checks: Check[] }
  | { state: "failed"; message: string };

/** A round to prove: its window, and the prices as the page showed them (null when it showed none). */
export interface ProofRound {
  startMs: number;
  endMs: number;
  open: StrikeView | null;
  close: StrikeView | null;
}

/**
 * A round's proof, from any result: the opening and closing prices with every record of them (PriceGate's
 * transaction, the archived Supra proof on HCS, Chainlink at the same second), the settle transaction, and Verify,
 * which checks each record against Hedera's mirror node from the browser.
 */
export function ProofSheet({
  net,
  asset,
  cadence,
  round,
  onClose,
}: {
  net: Network;
  asset: Asset;
  cadence: Cadence;
  /** The round as the table showed it: its window and the prices with their source. */
  round: ProofRound | null;
  onClose: () => void;
}) {
  const clock = useClock();
  const startMs = round?.startMs ?? 0;
  const proof = useQuery({
    queryKey: ["proof", net, asset, cadence, startMs],
    queryFn: async (): Promise<RoundProof> => {
      const response = await fetch(
        `/api/market/proof?net=${net}&asset=${ASSET_SLUG[asset]}&cadence=${cadence}&start=${startMs}`,
      );
      if (!response.ok) throw new Error(`proof ${response.status}`);
      return (await response.json()) as RoundProof;
    },
    enabled: round !== null,
    staleTime: 15_000,
  });
  const [verdict, setVerdict] = useState<Verdict>({ state: "idle" });
  const [verifiedFor, setVerifiedFor] = useState(startMs);
  if (verifiedFor !== startMs) {
    setVerifiedFor(startMs);
    setVerdict({ state: "idle" });
  }

  const verify = async (p: RoundProof) => {
    setVerdict({ state: "running" });
    try {
      setVerdict({ state: "done", checks: await verifyRound(p) });
    } catch (error) {
      setVerdict({ state: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <Modal
      open={round !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={PROOF.title}
      description={
        round
          ? PROOF.description(`${asset} ${clock.window(round.startMs, round.endMs)}`, clock.zoneName)
          : undefined
      }
    >
      {proof.data ? (
        <div className="flex flex-col gap-4">
          <ResultLine proof={proof.data} shown={round} />
          {checkable(proof.data) ? (
            (!proof.data.open.archive && proof.data.open.chain) ||
            (!proof.data.close.archive && proof.data.close.chain) ? (
              <p className="-mt-2 text-body-4 text-neutral2">{PROOF.archiveNoneNote}</p>
            ) : null
          ) : (
            <p className="-mt-2 text-body-4 text-neutral2">{PROOF.feedOnly}</p>
          )}
          <BoundaryBlock net={net} title={PROOF.open} b={proof.data.open} shown={round?.open ?? null} />
          <BoundaryBlock net={net} title={PROOF.close} b={proof.data.close} shown={round?.close ?? null} />
          <SettleLine net={net} proof={proof.data} />
          {checkable(proof.data) ? (
            <VerifyBlock verdict={verdict} onVerify={() => void verify(proof.data)} />
          ) : null}
        </div>
      ) : proof.isError ? (
        <RetryNote text={PROOF.loadFailed} onRetry={() => void proof.refetch()} />
      ) : (
        <div role="status" aria-busy className="flex flex-col gap-3">
          <span className="sr-only">{PROOF.loading}</span>
          <span className="h-8 w-40 animate-pulse rounded-12 bg-skeleton" />
          <span className="h-28 animate-pulse rounded-16 bg-skeleton" />
          <span className="h-28 animate-pulse rounded-16 bg-skeleton" />
          <span className="h-12 animate-pulse rounded-16 bg-skeleton" />
        </div>
      )}
    </Modal>
  );
}

/** Something on Hedera backs this round: a recorded or archived price, or its settle transaction. */
function checkable(p: RoundProof): boolean {
  return Boolean(p.open.chain || p.open.archive || p.close.chain || p.close.archive || p.round?.finishedTx);
}

/**
 * The round's result: the chain's when it settled, else from the two signed prices, else from the prices the table
 * showed (the price feed's), so the sheet always says what the table says.
 */
function ResultLine({ proof, shown }: { proof: RoundProof; shown: ProofRound | null }) {
  const open = judged(proof.open);
  const close = judged(proof.close);
  const voided = proof.round?.status === "voided";
  const settled = proof.round?.status === "settled";
  const upWon = settled
    ? proof.round?.upWon
    : open && close
      ? Number(close.price) / 10 ** close.decimals >= Number(open.price) / 10 ** open.decimals
      : shown?.open && shown.close
        ? shown.close.price >= shown.open.price
        : null;
  const text = voided
    ? SERIES.past.refunded
    : upWon === null || upWon === undefined
      ? SERIES.past.waiting
      : SERIES.won(upWon ? MARKETS.up : MARKETS.down);
  const tone =
    voided || upWon == null
      ? "bg-surface3 text-neutral2"
      : upWon
        ? "bg-up-secondary text-up"
        : "bg-down-secondary text-down";
  return (
    <div className="flex items-center gap-2">
      <span className="text-body-3 text-neutral2">{PROOF.result}</span>
      <span className={cn("rounded-8 px-2 py-0.5 text-button-4", tone)}>{text}</span>
    </div>
  );
}

function BoundaryBlock({
  net,
  title,
  b,
  shown,
}: {
  net: Network;
  title: string;
  b: BoundaryProof;
  /** What the page showed: a price feed second when neither PriceGate nor the archiver kept one. */
  shown: StrikeView | null;
}) {
  const clock = useClock();
  const price = judged(b);
  const feedOnly = !price && shown ? shown : null;
  const value = price ? Number(price.price) / 10 ** price.decimals : (feedOnly?.price ?? null);
  const observedMs = price?.observedMs ?? feedOnly?.observedMs ?? null;
  const supraRound = b.chain?.supraRound ?? b.archive?.supraRound ?? null;
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-16 border border-surface3 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-body-3 text-neutral2">{title}</h3>
        <span className="text-body-4 text-neutral2 tabular-nums">
          {observedMs !== null
            ? (feedOnly ? PROOF.feedAt : PROOF.observed)(clock.clock(observedMs, true))
            : null}
          {supraRound ? ` · ${PROOF.supraRound(supraRound)}` : null}
        </span>
      </div>
      <p className="text-heading-3 text-neutral1 tabular-nums">
        {value !== null ? formatPrice(value) : <span className="text-neutral3">{PROOF.missing}</span>}
      </p>
      <dl className="flex flex-col gap-1.5 text-body-4">
        {b.chain ? (
          <Row label={PROOF.chain}>
            <HashscanLink href={hashscanTx(net, b.chain.txHash)}>{PROOF.hashscan}</HashscanLink>
            <span className="text-neutral2">{b.chain.bandChecked ? PROOF.chainBand : PROOF.chainNoBand}</span>
          </Row>
        ) : null}
        <Row label={PROOF.archived}>
          {b.archive?.topicId && b.archive.sequence !== null ? (
            <HashscanLink href={hashscanTopic(net, b.archive.topicId)} wrap>
              <Parts
                parts={partsOf(
                  (b.archive.mode === "full" ? PROOF.hcsFull : PROOF.hcsHash)(
                    b.archive.topicId,
                    b.archive.sequence,
                  ),
                )}
              />
            </HashscanLink>
          ) : (
            <span className="text-neutral2">{b.archive ? PROOF.hcsPending : PROOF.archiveNone}</span>
          )}
        </Row>
        {price ? (
          <Row label={PROOF.chainlink}>
            <span className="text-neutral1 tabular-nums">
              {b.chainlink
                ? PROOF.chainlinkLine(b.chainlink.round, formatPrice(b.chainlink.price), b.chainlink.bps)
                : PROOF.chainlinkMissing}
            </span>
          </Row>
        ) : null}
      </dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[132px_1fr] gap-x-3 max-md:grid-cols-1">
      <dt className="text-neutral2">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-2">{children}</dd>
    </div>
  );
}

function SettleLine({ net, proof }: { net: Network; proof: RoundProof }) {
  const r = proof.round;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-body-3">
      <span className="text-neutral2">{r?.status === "voided" ? PROOF.voided : PROOF.settle}</span>
      {r?.finishedTx ? (
        <HashscanLink href={hashscanTx(net, r.finishedTx)}>{PROOF.hashscan}</HashscanLink>
      ) : r ? (
        <span className="text-neutral2">{PROOF.notFinished}</span>
      ) : (
        <p className="w-full text-body-4 text-neutral2">{PROOF.notTraded}</p>
      )}
    </div>
  );
}

function VerifyBlock({ verdict, onVerify }: { verdict: Verdict; onVerify: () => void }) {
  const done = verdict.state === "done" ? verdict.checks : null;
  const allOk = done ? done.length > 0 && done.every((c) => c.ok) : false;
  const none = done !== null && done.length === 0;
  return (
    <div className="flex flex-col gap-3">
      {done ? (
        <div className="flex flex-col gap-2 rounded-16 bg-surface2 p-3">
          <p
            role="status"
            className={cn(
              "flex items-center gap-2 text-subheading-2",
              none ? "text-neutral2" : allOk ? "text-up" : "text-down",
            )}
          >
            {none ? null : allOk ? (
              <CircleCheck aria-hidden className="size-5" />
            ) : (
              <CircleX aria-hidden className="size-5" />
            )}
            {none ? PROOF.nothingToCheck : allOk ? PROOF.matches : PROOF.differs}
          </p>
          <ul className="flex flex-col gap-1.5">
            {done.map((c) => (
              <li key={c.label} className="flex items-start gap-2 text-body-4">
                {c.ok ? (
                  <CircleCheck aria-hidden className="mt-px size-4 shrink-0 text-up" />
                ) : (
                  <CircleX aria-hidden className="mt-px size-4 shrink-0 text-down" />
                )}
                <span className="text-neutral1">
                  {c.label}
                  {c.detail ? <span className="block text-neutral2">{c.detail}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : verdict.state === "failed" ? (
        <p role="alert" className="rounded-16 bg-down-secondary p-3 text-body-3 text-down">
          {PROOF.unreachable}
          <span className="block text-body-4 text-neutral2">{verdict.message}</span>
        </p>
      ) : null}
      <Button
        emphasis="secondary"
        size="medium"
        fill
        loading={verdict.state === "running"}
        onClick={onVerify}
      >
        <ShieldCheck aria-hidden />
        {verdict.state === "running" ? PROOF.verifying : done ? PROOF.verifyAgain : PROOF.verify}
      </Button>
    </div>
  );
}
