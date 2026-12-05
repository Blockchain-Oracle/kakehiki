"use client";

import { condition, type EntityId, entityIdToEvmAddress, MARKET } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { FLOW, MARKETS, REVIEW, SELL } from "@/copy/web";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { Parts, partsOf } from "@/kit/parts";
import { Modal } from "@/kit/sheet";
import { useOnline } from "@/live/online";
import { notify } from "@/shell/alerts";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { AssetLogo } from "./asset-logo";
import {
  callerOf,
  dryRun,
  feeHbar,
  gasPriceTinybars,
  prepareBookCall,
  recheckWhileRefused,
  sellData,
} from "./call-tx";
import { formatCents, formatUsdc } from "./format";
import { sellTerms } from "./position-model";
import { decodeRefusal } from "./refusal";
import { revertOf, type SellEnd, sellEnd, sellRequestOf, untilFound } from "./request-watch";
import { fillData, useProofTape } from "./self-fill";
import {
  FillNote,
  feeLine,
  HOLD_S,
  HoldRing,
  Notice,
  PhaseNote,
  Row,
  StepList,
  type StepView,
} from "./step-list";
import type { MyPosition } from "./use-my-calls";
import type { TicketState } from "./use-ticket";

/** requestSellBack writes one request: about 120k gas measured; the dry run answers the real figure. */
const TYPICAL_SELL_GAS = BigInt(160_000);
/** fillSellBack verifies Supra's proof on chain, as an entry's fill does. */
const TYPICAL_FILL_GAS = BigInt(1_000_000);

interface Hold {
  bid: number;
  proceeds: bigint;
  minProceeds: bigint;
  heldAt: number;
}

type Stage =
  | { kind: "review" }
  | { kind: "running" }
  /** The request wasn't sent (declined, or the network didn't take it). */
  | { kind: "stopped" }
  | { kind: "refused"; copy: string; charged: boolean; txId: string | null }
  | { kind: "unreachable"; message: string }
  | { kind: "placed"; requestId: bigint }
  /** Nobody bought it, or not at the held price: the position is still yours. */
  | { kind: "ended"; end: Exclude<SellEnd, { kind: "sold" }>; txId: string };

/** A sell-back this page sent and is waiting on, kept when the modal closes so its end still toasts. */
interface Watching {
  requestId: bigint;
  createdS: number;
  sinceMs: number;
  txId: string;
  label: string;
}

/** Why this position can't be sold back this second, in the graph's words; null when it can. */
function closedFor(ticket: TicketState, p: MyPosition): string | null {
  const { series, nowMs, net } = ticket;
  if (nowMs >= p.endMs - MARKET.liveLaneCloseBeforeEndS * 1000)
    return condition("sell-back-closed", net).copy;
  if (series.live.startMs !== p.startMs || series.lane.lane !== "live") return SELL.notYet;
  return null;
}

/** What the house would pay for this position now, from the live lane's fair price and spread. */
function termsNow(ticket: TicketState, p: MyPosition) {
  const q =
    ticket.series.lane.lane === "live" && ticket.series.live.startMs === p.startMs
      ? ticket.series.quote
      : null;
  if (!q) return null;
  return sellTerms(BigInt(p.payout), p.side === "up" ? q.fairUp : 1 - q.fairUp, q.spread);
}

/**
 * Selling a live call back (flows/trade.md "Selling back"): the house's price held 20 s, what you get now and what
 * you give up, at least 2¢ under the held price or you keep your position (D53), the network fee. "Sell back" dry-runs
 * the request, then the steps show the signature and the house's fill, with "Fill it myself" after 8 s (D37). Sold
 * closes with a toast; not sold or nobody buying stays here, the position still yours, with Try again.
 */
export function SellBack({
  ticket,
  position,
  onClose,
}: {
  ticket: TicketState;
  position: MyPosition | null;
  onClose: () => void;
}) {
  const clock = useClock();
  const { net, series, account, snapshot, nowMs } = ticket;
  const session = useWalletConnectSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const accountId = account?.accountId ?? null;
  const sellFlow = useMoneyAction({ network: net, accountId, action: "sell-back" });
  const fillFlow = useMoneyAction({ network: net, accountId, action: "fill" });

  const [hold, setHold] = useState<Hold | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "review" });
  const [moved, setMoved] = useState(false);
  const [watching, setWatching] = useState<Watching | null>(null);
  const [fillError, setFillError] = useState<string | null>(null);
  // Opening holds the house's price as it is; closing lets it go.
  const [openFor, setOpenFor] = useState<number | null>(null);
  const id = position?.id ?? null;
  if (openFor !== id) {
    setOpenFor(id);
    const terms = position ? termsNow(ticket, position) : null;
    setHold(terms ? { ...terms, heldAt: nowMs } : null);
    setStage({ kind: "review" });
    setMoved(false);
    setFillError(null);
  }

  const reviewing = stage.kind === "review";
  const current = position ? termsNow(ticket, position) : null;
  const heldLeft = hold ? Math.max(0, HOLD_S - Math.floor((nowMs - hold.heldAt) / 1000)) : 0;
  if (hold && reviewing && !moved && heldLeft === 0) {
    if (current && current.bid === hold.bid) setHold({ ...current, heldAt: nowMs });
    else setMoved(true);
  }
  const closed = position && reviewing ? closedFor(ticket, position) : null;
  const movedCopy =
    hold && moved && current
      ? condition("quote-moved", net, {
          now: formatCents(current.bid).replace("¢", ""),
          was: formatCents(hold.bid).replace("¢", ""),
        })
      : null;

  const native = account ? signsNative(account, session.hederaAccounts) : false;
  const signer = account ? { account, network: net, native } : null;
  const from = snapshot?.evmAddress
    ? callerOf(snapshot.evmAddress)
    : accountId
      ? entityIdToEvmAddress(accountId as EntityId)
      : null;

  const preview = useQuery({
    queryKey: ["sell-dry-run", net, from, id, hold?.minProceeds.toString()],
    queryFn: async () => {
      if (!position || !hold || !from) throw new Error("nothing to check");
      const [run, gasPrice] = await Promise.all([
        dryRun(net, from, sellData(BigInt(position.id), hold.minProceeds)),
        gasPriceTinybars(net),
      ]);
      return { run, gasPrice };
    },
    enabled: Boolean(position && hold && from && reviewing),
    staleTime: Number.POSITIVE_INFINITY,
    refetchInterval: recheckWhileRefused,
    retry: false,
  });
  const gasPrice = useQuery({
    queryKey: ["gas-price", net],
    queryFn: () => gasPriceTinybars(net),
    enabled: position !== null || watching !== null,
    staleTime: 60_000,
  });
  const hbarUsd = (() => {
    const supra = ticket.status?.assets.HBAR.supra;
    return supra ? Number(supra.price) / 10 ** supra.decimals : null;
  })();
  const dry = preview.data?.run;
  const tinybarsPerGas = preview.data?.gasPrice ?? gasPrice.data ?? null;
  const fee = feeLine(
    dry?.kind === "ok" ? dry.gas : TYPICAL_SELL_GAS,
    tinybarsPerGas,
    hbarUsd,
    gasPrice.isError,
  );
  const previewRefused = dry?.kind === "refused" ? refusalCopy(dry.revert, net) : null;
  const blocking = closed ?? movedCopy?.copy ?? previewRefused;

  const side = position ? (position.side === "up" ? MARKETS.up : MARKETS.down) : "";
  const window = position ? clock.window(position.startMs, position.endMs) : "";
  const label = position ? `${position.asset} ${window} · ${side}` : "";
  const icon = <AssetLogo asset={series.asset} className="size-5" />;

  const tape = useProofTape(net, series.asset, stage.kind === "running" || watching !== null);

  const onConfirm = async () => {
    if (!position || !hold || !signer || !from) return;
    setStage({ kind: "running" });
    const data = sellData(BigInt(position.id), hold.minProceeds);
    let gas: bigint;
    try {
      const run = await dryRun(net, from, data);
      if (run.kind === "refused") {
        return setStage({ kind: "refused", copy: refusalCopy(run.revert, net), charged: false, txId: null });
      }
      gas = run.gas;
    } catch (error) {
      return setStage({
        kind: "unreachable",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    const end = await sellFlow.run(
      {
        action: "sell-back",
        network: net,
        account: signer.account,
        token: "USDC",
        amount: hold.proceeds,
        to: label,
        prepare: () => prepareBookCall(signer, data, gas),
      },
      { done: SELL.sold(formatUsdc(hold.proceeds)), quietDone: true, failed: SELL.failed, icon },
    );
    if (end.phase === "failed" && end.charged && end.txId) {
      const revert = await revertOf(net, end.txId).catch(() => null);
      if (decodeRefusal(revert)) {
        return setStage({ kind: "refused", copy: refusalCopy(revert, net), charged: true, txId: end.txId });
      }
    }
    if (end.phase !== "done") return setStage({ kind: "stopped" });
    const request = await untilFound(() => sellRequestOf(net, end.txId));
    if (!request) return setStage({ kind: "stopped" });
    setWatching({
      requestId: request.id,
      createdS: request.createdS,
      sinceMs: Date.now(),
      txId: end.txId,
      label,
    });
    setStage({ kind: "placed", requestId: request.id });
  };

  // A placed sale: read how it ended every second until it has, whether or not the modal is still open.
  const watch = useQuery({
    queryKey: ["sell-end", net, watching?.requestId.toString()],
    queryFn: () => (watching ? sellEnd(net, watching.requestId, watching.createdS) : null),
    enabled: watching !== null,
    refetchInterval: (query) => (query.state.data ? false : 1_000),
  });
  const said = useRef<string | null>(null);
  useEffect(() => {
    const end = watch.data;
    const w = watching;
    if (!end || !w) return;
    const key = w.requestId.toString();
    if (said.current === key) return;
    said.current = key;
    setWatching(null);
    void queryClient.invalidateQueries({ queryKey: ["my-calls", net] });
    const link = end.txHash ? { label: FLOW.onHashScan, url: hashscanTx(net, end.txHash) } : undefined;
    const here = stage.kind === "placed" && stage.requestId === w.requestId;
    if (end.kind === "sold") {
      notify({
        title: SELL.sold(formatUsdc(end.proceeds)),
        body: SELL.soldBody(formatCents(end.price), w.label),
        external: link,
        icon: <AssetLogo asset={series.asset} className="size-5" />,
      });
      if (here) onClose();
    } else {
      notify({
        title: SELL.failed,
        body: endCopy(end, net),
        external: link,
        icon: <AssetLogo asset={series.asset} className="size-5" />,
      });
      if (here) setStage({ kind: "ended", end, txId: end.txHash ?? w.txId });
    }
  }, [watch.data, watching, net, series.asset, stage, onClose, queryClient]);

  const fillFee = tinybarsPerGas !== null ? feeHbar(TYPICAL_FILL_GAS, tinybarsPerGas).toFixed(2) : null;
  const onFillMyself = async () => {
    const w = watching;
    if (!w || !signer || !from) return;
    setFillError(null);
    const sighting = tape.firstFor(w.createdS);
    if (!sighting) return setFillError(REVIEW.fillNoProof);
    const data = fillData("sell", w.requestId, sighting.proofBytes);
    let gas: bigint;
    try {
      const run = await dryRun(net, from, data);
      if (run.kind === "refused") {
        if (decodeRefusal(run.revert)?.name !== "NotPending") setFillError(REVIEW.fillFailed);
        void watch.refetch();
        return;
      }
      gas = run.gas;
    } catch {
      return setFillError(REVIEW.unreachable);
    }
    const end = await fillFlow.run(
      {
        action: "fill",
        network: net,
        account: signer.account,
        to: w.label,
        prepare: () => prepareBookCall(signer, data, gas),
      },
      { done: REVIEW.fillMyself, quietDone: true, failed: REVIEW.fillFailed, icon },
    );
    if (end.phase !== "done" && end.phase !== "rejected") setFillError(REVIEW.fillFailed);
    void watch.refetch();
  };

  const test = account?.source === "test";
  const wallet = test ? null : (account?.wallet.name ?? null);
  const steps: StepView[] = [
    {
      id: "sell",
      label: SELL.steps.sell(wallet),
      icon: <AssetLogo asset={series.asset} className="size-6" />,
    },
    { id: "fill", label: SELL.steps.fill, icon: <Timer className="size-3.5" />, house: true },
  ];
  const at = stage.kind === "running" || stage.kind === "stopped" ? 0 : stage.kind === "placed" ? 1 : -1;
  const youGetIf = position ? BigInt(position.payout) : BigInt(0);

  return (
    <Modal
      open={position !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={SELL.title}
    >
      {position ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-heading-3 text-neutral1 tabular-nums">
                {hold ? formatUsdc(hold.proceeds) : "—"}
              </p>
              <p className="text-body-3 text-neutral2">
                <Parts parts={partsOf(REVIEW.amountLine(side, position.asset, window))} />
              </p>
            </div>
            <AssetLogo asset={position.asset} className="size-10" />
          </div>

          {stage.kind === "ended" ? (
            <Notice tone="neutral">
              {endCopy(stage.end, net)}
              <span className="mt-2 flex">
                <HashscanLink href={hashscanTx(net, stage.txId)} className="text-body-3">
                  {FLOW.onHashScan}
                </HashscanLink>
              </span>
            </Notice>
          ) : at >= 0 ? (
            <StepList
              steps={steps}
              at={at}
              head={at === 1 ? REVIEW.stepsHead.fill : test ? REVIEW.stepsHead.test : REVIEW.stepsHead.wallet}
              failed={stage.kind === "stopped"}
              note={
                at === 1 && watching ? (
                  <FillNote
                    createdS={watching.createdS}
                    sinceMs={watching.sinceMs}
                    nowMs={nowMs}
                    lapse={SELL.lapse}
                    fee={fillFee}
                    error={fillError}
                    busy={fillFlow.busy}
                    phase={fillFlow.phase}
                    wallet={wallet}
                    onFill={() => void onFillMyself()}
                  />
                ) : at === 0 ? (
                  <PhaseNote phase={sellFlow.phase} wallet={wallet} />
                ) : null
              }
            />
          ) : (
            <>
              <hr className="border-surface3" />
              <dl className="flex flex-col gap-2 text-body-3">
                <Row label={SELL.price}>
                  <span className="inline-flex items-center gap-2 tabular-nums">
                    {reviewing && !moved && hold ? <HoldRing left={heldLeft} /> : null}
                    {hold ? formatCents(hold.bid) : "—"}
                  </span>
                </Row>
                <Row label={SELL.youGet}>
                  <span className="tabular-nums">{hold ? formatUsdc(hold.proceeds) : "—"}</span>
                </Row>
                <Row label={SELL.giveUp(side)}>
                  <span className={cn("tabular-nums", position.side === "up" ? "text-up" : "text-down")}>
                    {formatUsdc(youGetIf)}
                  </span>
                </Row>
                <Row label={REVIEW.fee}>
                  <span className="tabular-nums">{fee}</span>
                </Row>
              </dl>
              {hold ? (
                <p className="text-body-4 text-neutral2">{SELL.terms(formatUsdc(hold.minProceeds))}</p>
              ) : null}

              {stage.kind === "refused" ? (
                <Notice tone="critical">
                  {stage.copy}
                  <span className="block text-neutral2">
                    {stage.charged ? FLOW.feeCharged : FLOW.nothingSent}
                  </span>
                  {stage.txId ? (
                    <span className="mt-2 flex">
                      <HashscanLink href={hashscanTx(net, stage.txId)} className="text-body-3">
                        {FLOW.onHashScan}
                      </HashscanLink>
                    </span>
                  ) : null}
                </Notice>
              ) : stage.kind === "unreachable" ? (
                <Notice tone="critical">
                  {REVIEW.unreachable}
                  <span className="block text-neutral2">{stage.message}</span>
                </Notice>
              ) : blocking && reviewing ? (
                <Notice
                  tone="neutral"
                  action={
                    movedCopy && current ? (
                      <Button
                        size="small"
                        emphasis="secondary"
                        onClick={() => {
                          setHold({ ...current, heldAt: nowMs });
                          setMoved(false);
                        }}
                      >
                        {movedCopy.fixCopy}
                      </Button>
                    ) : null
                  }
                >
                  {blocking}
                </Notice>
              ) : !hold ? (
                <Notice tone="neutral">{closedFor(ticket, position) ?? SELL.notYet}</Notice>
              ) : null}
            </>
          )}

          {stage.kind === "review" ? (
            <Button
              variant="branded"
              size="large"
              fill
              disabled={!hold || Boolean(blocking) || !online || sellFlow.busy}
              loading={preview.isFetching && !preview.data}
              onClick={() => void onConfirm()}
            >
              {preview.isFetching && !preview.data
                ? REVIEW.checking
                : SELL.button(hold ? formatUsdc(hold.proceeds) : "")}
            </Button>
          ) : stage.kind === "running" ? null : stage.kind === "placed" ? (
            <Button size="large" fill emphasis="secondary" onClick={onClose}>
              {REVIEW.close}
            </Button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button size="large" emphasis="secondary" onClick={onClose}>
                {stage.kind === "ended" ? REVIEW.done : REVIEW.close}
              </Button>
              <Button
                variant="branded"
                size="large"
                disabled={!online}
                onClick={() => {
                  const terms = termsNow(ticket, position);
                  setHold(terms ? { ...terms, heldAt: Date.now() } : null);
                  setMoved(false);
                  setStage({ kind: "review" });
                }}
              >
                {REVIEW.tryAgain}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

/** A refused sell-back in the graph's words where it has them. */
function refusalCopy(revert: `0x${string}` | null, net: TicketState["net"]): string {
  const name = decodeRefusal(revert)?.name ?? null;
  switch (name) {
    case "RoundLiveClosed":
    case "RoundClosed":
      return condition("sell-back-closed", net).copy;
    case "RoundLiveNotOpen":
      return SELL.notYet;
    case "PositionNotOpen":
      return SELL.notOpen;
    default:
      return REVIEW.refusedBy(name ?? "unknown");
  }
}

function endCopy(end: Exclude<SellEnd, { kind: "sold" }>, net: TicketState["net"]): string {
  return end.kind === "expired" ? condition("sell-expired", net).copy : condition("not-sold", net).copy;
}
