"use client";

import {
  type Condition,
  condition,
  type EntityId,
  entityIdToEvmAddress,
  MARKET,
  NETWORK_CONFIG,
  NETWORK_NAMES,
  SPENDING_LIMIT,
} from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import { Timer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FLOW, MARKETS, READINESS, REVIEW, SPENDING } from "@/copy/web";
import type { FlowPhase } from "@/flow/run";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatUsdc as usdcAmount } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Modal } from "@/kit/sheet";
import { TokenLogo } from "@/kit/token-logo";
import { useOnline } from "@/live/online";
import { notify } from "@/shell/alerts";
import { allowUsdc, setSpendingLimit } from "@/wallet/account-actions";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { AssetLogo } from "./asset-logo";
import {
  type CallInput,
  callData,
  callerOf,
  dryRun,
  feeHbar,
  gasPriceTinybars,
  liveLimit,
  prepareBookCall,
  readQuoteNext,
  usdcUnits,
} from "./call-tx";
import { formatCents, formatClock, formatCountdown, formatPays, formatUsdc, formatWindow } from "./format";
import { ASSET_SLUG } from "./model";
import { decodeRefusal, refusalCondition } from "./refusal";
import { enteredOf, mirrorTxId, type RequestEnd, requestEnd, requestOf } from "./request-watch";
import { fillData, useProofTape } from "./self-fill";
import { FillNote, HashScanLink, Notice, PhaseNote, Row, StepList, type StepView } from "./step-list";
import type { Lane, Side } from "./ticket-model";
import { useFix } from "./use-fix";
import type { TicketState } from "./use-ticket";

/** The review holds its price this long; then a moved price asks before it's used (flows/trade.md). */
const HOLD_S = 20;
/** Gas a call usually takes when the page can't dry-run it yet (S01: enter 186k, 366k opening the round). */
const TYPICAL_GAS = { next: BigInt(230_000), nextOpens: BigInt(440_000), live: BigInt(340_000) } as const;
/** A fill verifies Supra's proof on chain: about 813k used in S01, with headroom. */
const TYPICAL_FILL_GAS = BigInt(1_000_000);

/** What the review holds: the call as it was when the person opened it, priced for twenty seconds. */
interface Hold {
  lane: Lane;
  side: Side;
  amount: number;
  stake: bigint;
  price: number;
  pays: number;
  startMs: number;
  endMs: number;
  /** Does the round exist on chain yet? A call that opens it costs about twice the gas. */
  opened: boolean;
  heldAt: number;
}

type SignedStep = "allow" | "limit" | "call";

type Stage =
  | { kind: "review" }
  | { kind: "running"; step: SignedStep }
  /** A step didn't go through: the call wasn't sent (or, on the call itself, was refused or declined). */
  | { kind: "stopped"; step: SignedStep }
  /** RoundBook or the vault refused it: on the dry run (nothing sent) or on chain (the fee spent). */
  | {
      kind: "refused";
      condition: Condition | null;
      name: string | null;
      charged: boolean;
      txId: string | null;
    }
  | { kind: "unreachable"; message: string }
  /** A live request on chain, waiting for its fill (the details live in `Watching`, which outlasts the modal). */
  | { kind: "placed"; requestId: bigint }
  /** A live request that ended without a position: its stake came back. Success closes the modal instead. */
  | { kind: "ended"; end: Exclude<RequestEnd, { kind: "filled" }>; txId: string };

/** A live request this page placed and is waiting on, kept when the modal closes so its end still toasts. */
interface Watching {
  requestId: bigint;
  createdS: number;
  sinceMs: number;
  txId: string;
  side: Side;
  stake: bigint;
  window: string;
  label: string;
}

const dollars = (units: bigint) => formatUsdc(units);
const sideName = (side: Side) => (side === "up" ? MARKETS.up : MARKETS.down);

function holdOf(ticket: TicketState, nowMs: number): Hold | null {
  const { side, quote, series, lane } = ticket;
  if (!side || !quote || ticket.amount <= 0) return null;
  const round = lane === "live" ? series.live : series.next;
  return {
    lane,
    side,
    amount: ticket.amount,
    stake: usdcUnits(ticket.amount),
    price: quote.price,
    pays: quote.pays,
    startMs: round.startMs,
    endMs: round.endMs,
    opened: round.round?.idx != null,
    heldAt: nowMs,
  };
}

/** Why the held round can't take this call any more, this second (its lane closed while the review was open). */
function closedFor(hold: Hold, ticket: TicketState): Condition | null {
  const { net, series, nowMs } = ticket;
  const slug = { asset: ASSET_SLUG[series.asset], cadence: series.cadence };
  if (hold.lane === "next" && nowMs >= hold.startMs - MARKET.nextLaneCloseBeforeStartS * 1000) {
    return condition("round-next-closed", net, {
      time: formatClock(hold.startMs),
      nextTime: formatClock(hold.endMs),
      ...slug,
    });
  }
  if (hold.lane === "live" && nowMs >= hold.endMs - MARKET.liveLaneCloseBeforeEndS * 1000) {
    return condition("round-live-closed", net, {
      mmss: formatCountdown(Math.max(0, hold.endMs - nowMs)),
      nextTime: formatClock(hold.endMs),
      ...slug,
    });
  }
  return null;
}

/**
 * The review before a call (flows/trade.md, Uniswap's review): what you're calling as an amount row, the price held
 * 20 s with its ring, what it pays and what you can lose, the network fee for the gas it needs (D52), the 2¢ line on
 * the live lane (D53), the spending limit left. "Call Up" dry-runs the call on the mirror node first, so a limit hit
 * while you looked says why before any wallet is asked; then the step list takes over (one-time steps, the call, and on
 * the live lane its fill, with "Fill it myself" after 8 s from proofs this page kept, D37). Success closes the modal
 * and toasts; anything else stays here beside the step it happened at.
 */
export function ReviewCall({ ticket }: { ticket: TicketState }) {
  const { net, series, account, snapshot, nowMs } = ticket;
  const session = useWalletConnectSession();
  const online = useOnline();
  const fix = useFix({
    net,
    account,
    snapshot,
    setAmount: (text) => {
      ticket.setAmountText(text);
      ticket.setReviewOpen(false);
    },
    setLane: (lane) => {
      ticket.setLane(lane);
      ticket.setReviewOpen(false);
    },
  });
  const accountId = account?.accountId ?? null;
  const allowFlow = useMoneyAction({ network: net, accountId, action: "allow-usdc" });
  const limitFlow = useMoneyAction({ network: net, accountId, action: "spending-limit" });
  const callFlow = useMoneyAction({ network: net, accountId, action: "call" });
  const fillFlow = useMoneyAction({ network: net, accountId, action: "fill" });

  const [hold, setHold] = useState<Hold | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "review" });
  const [moved, setMoved] = useState(false);
  const [watching, setWatching] = useState<Watching | null>(null);
  const [fillError, setFillError] = useState<string | null>(null);
  // Opening holds the ticket's call as it is; closing lets it go.
  const [openFor, setOpenFor] = useState(false);
  if (openFor !== ticket.reviewOpen) {
    setOpenFor(ticket.reviewOpen);
    setHold(ticket.reviewOpen ? holdOf(ticket, nowMs) : null);
    setMoved(false);
    setFillError(null);
    if (ticket.reviewOpen) setStage({ kind: "review" });
  }

  const reviewing = stage.kind === "review";
  const heldLeft = hold ? Math.max(0, HOLD_S - Math.floor((nowMs - hold.heldAt) / 1000)) : 0;
  const current = hold && ticket.lane === hold.lane && ticket.side === hold.side ? ticket.quote : null;
  // When the hold runs out: the same cents hold again quietly; a moved price waits for "Use new price".
  if (hold && reviewing && !moved && heldLeft === 0) {
    if (current && formatCents(current.price) === formatCents(hold.price)) {
      setHold({ ...hold, price: current.price, pays: current.pays, heldAt: nowMs });
    } else setMoved(true);
  }

  const closed = hold && reviewing ? closedFor(hold, ticket) : null;
  const stop = reviewing ? ticket.stop : null;
  const movedCondition =
    hold && moved && current
      ? condition("quote-moved", net, {
          now: formatCents(current.price).replace("¢", ""),
          was: formatCents(hold.price).replace("¢", ""),
        })
      : null;

  const needsAllow = snapshot?.usdc === null;
  const needsLimit = hold ? ticket.spendingLimit === undefined || ticket.spendingLimit < hold.stake : false;
  const limitUnits = hold
    ? usdcUnits(Math.max(SPENDING_LIMIT.defaultUsd, Math.ceil(hold.amount)))
    : usdcUnits(SPENDING_LIMIT.defaultUsd);
  const native = account ? signsNative(account, session.hederaAccounts) : false;
  const signer = account ? { account, network: net, native } : null;
  const from = snapshot?.evmAddress
    ? callerOf(snapshot.evmAddress)
    : accountId
      ? entityIdToEvmAddress(accountId as EntityId)
      : null;

  const input: CallInput | null = hold
    ? {
        lane: hold.lane,
        asset: series.asset,
        cadence: series.cadence,
        startMs: hold.startMs,
        up: hold.side === "up",
        stake: hold.stake,
        heldPrice: hold.price,
      }
    : null;

  // The dry run behind the fee row: the gas this call needs now, or the refusal it would meet. Only once the one-time
  // steps are done (before them, the vault can't take the stake yet and every dry run would refuse).
  const preview = useQuery({
    queryKey: [
      "call-dry-run",
      net,
      from,
      hold?.lane,
      hold?.side,
      hold?.stake.toString(),
      hold?.startMs,
      hold?.heldAt,
    ],
    queryFn: async () => {
      if (!input || !from) throw new Error("nothing to check");
      const [run, gasPrice] = await Promise.all([dryRun(net, from, callData(input)), gasPriceTinybars(net)]);
      return { run, gasPrice };
    },
    enabled: Boolean(ticket.reviewOpen && reviewing && input && from && !needsAllow && !needsLimit),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const gasPrice = useQuery({
    queryKey: ["gas-price", net],
    queryFn: () => gasPriceTinybars(net),
    enabled: ticket.reviewOpen || watching !== null,
    staleTime: 60_000,
  });

  const hbarUsd = (() => {
    const supra = ticket.status?.assets.HBAR.supra;
    return supra ? Number(supra.price) / 10 ** supra.decimals : null;
  })();
  const dry = preview.data?.run;
  const previewRefusal =
    dry?.kind === "refused" && hold
      ? refusalCondition(dry.revert, {
          net,
          asset: series.asset,
          cadence: series.cadence,
          lane: hold.lane,
          side: hold.side,
          startMs: hold.startMs,
          endMs: hold.endMs,
          nextStartMs: series.next.startMs,
          nextEndMs: series.next.endMs,
          heldPrice: hold.price,
          stake: hold.stake,
          allowance: ticket.spendingLimit,
          nowMs,
          anchorAtMs: ticket.status?.vault?.anchorAtMs ?? null,
        })
      : null;
  const gas =
    dry?.kind === "ok"
      ? dry.gas
      : hold?.lane === "live"
        ? TYPICAL_GAS.live
        : hold?.opened
          ? TYPICAL_GAS.next
          : TYPICAL_GAS.nextOpens;
  const tinybarsPerGas = preview.data?.gasPrice ?? gasPrice.data ?? null;
  const feeLine = (() => {
    if (tinybarsPerGas === null) return gasPrice.isError ? REVIEW.feeUnknown : "…";
    const hbar = feeHbar(gas, tinybarsPerGas);
    const usd = hbarUsd !== null ? `$${(hbar * hbarUsd).toFixed(hbar * hbarUsd < 0.1 ? 3 : 2)}` : "—";
    return REVIEW.feeLine(hbar.toFixed(2), usd);
  })();

  const blocking = closed ?? stop ?? movedCondition ?? previewRefusal;
  const close = () => ticket.setReviewOpen(false);
  const window = hold ? formatWindow(hold.startMs, hold.endMs) : "";
  const callLabel = hold ? `${series.asset} ${window} · ${sideName(hold.side)}` : "";
  const icon = <AssetLogo asset={series.asset} className="size-5" />;
  const refusalCtx = (h: Hold) => ({
    net,
    asset: series.asset,
    cadence: series.cadence,
    lane: h.lane,
    side: h.side,
    startMs: h.startMs,
    endMs: h.endMs,
    nextStartMs: series.next.startMs,
    nextEndMs: series.next.endMs,
    heldPrice: h.price,
    stake: h.stake,
    allowance: ticket.spendingLimit,
    nowMs: Date.now(),
    anchorAtMs: ticket.status?.vault?.anchorAtMs ?? null,
  });

  // Supra's signed proofs, kept from the moment a live call is signed until its request ends (D37).
  const tape = useProofTape(
    net,
    series.asset,
    (stage.kind === "running" && stage.step === "call" && hold?.lane === "live") || watching !== null,
  );

  const onConfirm = async () => {
    if (!hold || !signer || !input || !from) return;
    if (needsAllow) {
      setStage({ kind: "running", step: "allow" });
      const end = await allowFlow.run(
        {
          action: "allow-usdc",
          network: net,
          account: signer.account,
          token: "USDC",
          prepare: () => allowUsdc(signer),
        },
        { done: READINESS.done.usdc, failed: READINESS.failed(REVIEW.steps.allow(null)) },
      );
      if (end.phase !== "done") return setStage({ kind: "stopped", step: "allow" });
    }
    if (needsLimit) {
      setStage({ kind: "running", step: "limit" });
      const end = await limitFlow.run(
        {
          action: "spending-limit",
          network: net,
          account: signer.account,
          token: "USDC",
          amount: limitUnits,
          to: "vault",
          prepare: () => setSpendingLimit(signer, limitUnits),
        },
        { done: SPENDING.done(usdcAmount(limitUnits)), failed: SPENDING.failed },
      );
      if (end.phase !== "done") return setStage({ kind: "stopped", step: "limit" });
    }

    setStage({ kind: "running", step: "call" });
    let data: ReturnType<typeof callData>;
    let gasLimit: bigint;
    try {
      const quoteWad =
        hold.lane === "next"
          ? await readQuoteNext(net, series.asset, series.cadence, hold.side === "up")
          : undefined;
      data = callData({ ...input, quoteWad });
      const run = await dryRun(net, from, data);
      if (run.kind === "refused") {
        const refusal = decodeRefusal(run.revert);
        return setStage({
          kind: "refused",
          condition: refusalCondition(run.revert, refusalCtx(hold)),
          name: refusal?.name ?? null,
          charged: false,
          txId: null,
        });
      }
      gasLimit = run.gas;
    } catch (error) {
      return setStage({
        kind: "unreachable",
        message: error instanceof Error ? error.message : String(error),
      });
    }

    const end = await callFlow.run(
      {
        action: "call",
        network: net,
        account: signer.account,
        token: "USDC",
        amount: hold.stake,
        to: callLabel,
        prepare: () => prepareBookCall(signer, data, gasLimit),
      },
      {
        done: REVIEW.called(sideName(hold.side), dollars(hold.stake), series.asset, window),
        quietDone: true,
        failed: REVIEW.failed,
        icon,
      },
    );
    if (end.phase === "failed" && end.charged && end.txId) {
      // It ran and the contract refused (something changed while you signed): say which limit, as on the dry run.
      const revert = await revertOf(net, end.txId).catch(() => null);
      const refusal = decodeRefusal(revert);
      if (refusal) {
        return setStage({
          kind: "refused",
          condition: refusalCondition(revert, refusalCtx(hold)),
          name: refusal.name,
          charged: true,
          txId: end.txId,
        });
      }
    }
    if (end.phase !== "done") return setStage({ kind: "stopped", step: "call" });

    if (hold.lane === "next") {
      const entered = await untilFound(() => enteredOf(net, end.txId));
      const payout = entered?.payout ?? BigInt(Math.floor(Number(hold.stake) * hold.pays));
      notify({
        title: REVIEW.called(sideName(hold.side), dollars(hold.stake), series.asset, window),
        body: REVIEW.calledBody(dollars(payout), sideName(hold.side)),
        external: { label: FLOW.onHashScan, url: hashscanTx(net, end.txId) },
        icon,
      });
      ticket.setAmountText("");
      return close();
    }
    const request = await untilFound(() => requestOf(net, end.txId));
    if (!request) return setStage({ kind: "stopped", step: "call" });
    ticket.setAmountText("");
    setWatching({
      requestId: request.id,
      createdS: request.createdS,
      sinceMs: Date.now(),
      txId: end.txId,
      side: hold.side,
      stake: hold.stake,
      window,
      label: callLabel,
    });
    setStage({ kind: "placed", requestId: request.id });
  };

  // A placed request: read how it ended every second until it has, whether or not the modal is still open.
  const watch = useQuery({
    queryKey: ["request-end", net, watching?.requestId.toString()],
    queryFn: () => (watching ? requestEnd(net, watching.requestId, watching.createdS) : null),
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
    const side = sideName(w.side);
    const icon = <AssetLogo asset={series.asset} className="size-5" />;
    const link = end.txHash ? { label: FLOW.onHashScan, url: hashscanTx(net, end.txHash) } : undefined;
    const here = stage.kind === "placed" && stage.requestId === w.requestId;
    if (end.kind === "filled") {
      const partly =
        end.refund > BigInt(0)
          ? REVIEW.partly(
              dollars(end.cost),
              formatCents(end.price),
              dollars(end.refund),
              ticket.limits ? `$${ticket.limits.perPosition.toFixed(2)}` : dollars(end.payout),
            )
          : null;
      notify({
        title: REVIEW.called(side, dollars(end.cost), series.asset, w.window),
        body: partly ?? REVIEW.filledBody(formatCents(end.price), dollars(end.payout), side),
        external: link,
        icon,
      });
      if (here) ticket.setReviewOpen(false);
    } else {
      notify({
        title: REVIEW.failed,
        body: endCopy(end, w.stake),
        external: link,
        icon,
      });
      if (here) setStage({ kind: "ended", end, txId: end.txHash ?? w.txId });
    }
  }, [watch.data, watching, net, series.asset, stage, ticket]);

  const fillGas = TYPICAL_FILL_GAS;
  const fillFee = tinybarsPerGas !== null ? feeHbar(fillGas, tinybarsPerGas).toFixed(2) : null;
  const onFillMyself = async () => {
    const w = watching;
    if (!w || !signer || !from) return;
    setFillError(null);
    const sighting = tape.firstFor(w.createdS);
    if (!sighting) return setFillError(REVIEW.fillNoProof);
    const data = fillData("entry", w.requestId, sighting.proofBytes);
    let gasLimit: bigint;
    try {
      const run = await dryRun(net, from, data);
      if (run.kind === "refused") {
        // Usually the house got there first (NotPending): the watch reads its end within a second.
        if (decodeRefusal(run.revert)?.name !== "NotPending") setFillError(REVIEW.fillFailed);
        void watch.refetch();
        return;
      }
      gasLimit = run.gas;
    } catch {
      return setFillError(REVIEW.unreachable);
    }
    const end = await fillFlow.run(
      {
        action: "fill",
        network: net,
        account: signer.account,
        to: w.label,
        prepare: () => prepareBookCall(signer, data, gasLimit),
      },
      { done: REVIEW.fillMyself, quietDone: true, failed: REVIEW.fillFailed, icon },
    );
    if (end.phase !== "done" && end.phase !== "rejected") setFillError(REVIEW.fillFailed);
    void watch.refetch();
  };

  if (!hold) {
    return (
      <Modal
        open={ticket.reviewOpen}
        onOpenChange={(open) => (open ? undefined : close())}
        title={REVIEW.failed}
      >
        <Button size="large" fill emphasis="secondary" onClick={close}>
          {REVIEW.close}
        </Button>
      </Modal>
    );
  }

  const side = sideName(hold.side);
  const youGet = hold.amount * hold.pays;
  const limitPrice = liveLimit(hold.price);
  const limitLeft =
    ticket.spendingLimit === undefined ? null : (needsLimit ? limitUnits : ticket.spendingLimit) - hold.stake;
  const test = account?.source === "test";
  const wallet = test ? null : (account?.wallet.name ?? null);
  const signedPhase = (step: string): FlowPhase | null =>
    step === "allow"
      ? allowFlow.phase
      : step === "limit"
        ? limitFlow.phase
        : step === "call"
          ? callFlow.phase
          : null;

  const steps: StepView[] = [
    ...(needsAllow
      ? [
          {
            id: "allow",
            label: REVIEW.steps.allow(wallet),
            icon: <TokenLogo symbol="USDC" className="size-6" />,
            oneTime: true,
          },
        ]
      : []),
    ...(needsLimit
      ? [
          {
            id: "limit",
            label: REVIEW.steps.limit(dollars(limitUnits), wallet),
            icon: <TokenLogo symbol="USDC" className="size-6" />,
            oneTime: true,
          },
        ]
      : []),
    {
      id: "call",
      label: REVIEW.steps.call(wallet),
      icon: <AssetLogo asset={series.asset} className="size-6" />,
    },
    ...(hold.lane === "live"
      ? [{ id: "fill", label: REVIEW.steps.fill, icon: <Timer className="size-3.5" />, house: true }]
      : []),
  ];
  const at =
    stage.kind === "running" || stage.kind === "stopped"
      ? steps.findIndex((s) => s.id === stage.step)
      : stage.kind === "placed"
        ? steps.findIndex((s) => s.id === "fill")
        : -1;
  const inSteps = at >= 0;
  const activeId = inSteps ? steps[at]?.id : undefined;

  return (
    <Modal
      open={ticket.reviewOpen}
      onOpenChange={(open) => (open ? undefined : close())}
      title={REVIEW.title}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-heading-3 text-neutral1 tabular-nums">{dollars(hold.stake)}</p>
            <p className="truncate text-body-3 text-neutral2">
              {REVIEW.amountLine(side, series.asset, window)}
            </p>
          </div>
          <AssetLogo asset={series.asset} className="size-10" />
        </div>

        {stage.kind === "ended" ? (
          <Ended net={net} end={stage.end} txId={stage.txId} stake={hold.stake} />
        ) : inSteps ? (
          <StepList
            steps={steps}
            at={at}
            head={
              activeId === "fill"
                ? REVIEW.stepsHead.fill
                : test
                  ? REVIEW.stepsHead.test
                  : REVIEW.stepsHead.wallet
            }
            failed={stage.kind === "stopped"}
            note={
              activeId === "fill" && watching ? (
                <FillNote
                  createdS={watching.createdS}
                  sinceMs={watching.sinceMs}
                  nowMs={nowMs}
                  lapse={REVIEW.backIn}
                  fee={fillFee}
                  error={fillError}
                  busy={fillFlow.busy}
                  phase={fillFlow.phase}
                  wallet={wallet}
                  onFill={() => void onFillMyself()}
                />
              ) : activeId && activeId !== "fill" ? (
                <PhaseNote phase={signedPhase(activeId)} wallet={wallet} />
              ) : null
            }
          />
        ) : (
          <>
            <hr className="border-surface3" />
            <dl className="flex flex-col gap-2 text-body-3">
              <Row label={REVIEW.network}>{NETWORK_NAMES[net]}</Row>
              <Row label={REVIEW.account}>
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <AccountAvatar seed={accountId ?? from ?? "?"} size={16} />
                  <span className="truncate">
                    {test && account ? `${account.wallet.name} · ` : ""}
                    {accountId ?? from}
                  </span>
                </span>
              </Row>
              <Row label={REVIEW.price}>
                <span className="inline-flex items-center gap-2 tabular-nums">
                  {reviewing && !moved ? <HoldRing left={heldLeft} /> : null}
                  {formatCents(hold.price)}
                </span>
              </Row>
              <Row label={REVIEW.pays}>{formatPays(hold.pays)}</Row>
              <Row label={REVIEW.youGet(side)}>
                <span className={cn("tabular-nums", hold.side === "up" ? "text-up" : "text-down")}>
                  ${youGet.toFixed(2)}
                </span>
              </Row>
              <Row label={REVIEW.maxLoss}>{dollars(hold.stake)}</Row>
              <Row label={REVIEW.fee}>
                <span className="text-right tabular-nums">
                  {feeLine}
                  {!hold.opened && hold.lane === "next" ? (
                    <span className="block text-body-4 text-neutral2">{REVIEW.feeOpens}</span>
                  ) : null}
                </span>
              </Row>
              {limitLeft !== null ? (
                <Row label={REVIEW.limitLeft}>{dollars(limitLeft < 0 ? BigInt(0) : limitLeft)}</Row>
              ) : null}
            </dl>
            <p className="text-body-4 text-neutral2">
              {hold.lane === "live"
                ? REVIEW.liveTerms(formatCents(limitPrice))
                : REVIEW.nextTerms(`$${(youGet * 0.98).toFixed(2)}`)}
            </p>

            {needsAllow || needsLimit ? (
              <StepList
                steps={steps.filter((s) => s.id !== "fill")}
                at={-1}
                head={REVIEW.stepsHead.ahead(steps.filter((s) => s.id !== "fill").length)}
                failed={false}
                note={null}
              />
            ) : null}

            {stage.kind === "refused" ? (
              <Refused net={net} stage={stage} onFix={(c) => fix.run(c)} />
            ) : stage.kind === "unreachable" ? (
              <Notice tone="critical">
                {REVIEW.unreachable}
                <span className="block text-neutral2">{stage.message}</span>
              </Notice>
            ) : blocking && reviewing ? (
              <Notice tone="neutral">
                {blocking.copy}
                {blocking.fix ? (
                  <Button
                    className="mt-2"
                    size="small"
                    emphasis="secondary"
                    onClick={() => {
                      if (blocking.id === "quote-moved" && current) {
                        setHold({ ...hold, price: current.price, pays: current.pays, heldAt: nowMs });
                        setMoved(false);
                      } else fix.run(blocking);
                    }}
                  >
                    {blocking.fixCopy}
                  </Button>
                ) : null}
              </Notice>
            ) : null}
          </>
        )}

        {stage.kind === "review" ? (
          <Button
            variant="branded"
            size="large"
            fill
            disabled={Boolean(blocking) || !online || callFlow.busy}
            loading={preview.isFetching && !preview.data}
            onClick={() => void onConfirm()}
          >
            {preview.isFetching && !preview.data ? REVIEW.checking : REVIEW.callButton(side)}
          </Button>
        ) : stage.kind === "running" ? null : stage.kind === "placed" ? (
          <Button size="large" fill emphasis="secondary" onClick={close}>
            {REVIEW.close}
          </Button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button size="large" emphasis="secondary" onClick={close}>
              {stage.kind === "ended" ? REVIEW.done : REVIEW.close}
            </Button>
            <Button
              variant="branded"
              size="large"
              disabled={!online}
              onClick={() => {
                const next = holdOf(ticket, Date.now());
                if (next) setHold(next);
                setMoved(false);
                setStage({ kind: "review" });
              }}
            >
              {REVIEW.tryAgain}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function endCopy(end: Exclude<RequestEnd, { kind: "filled" }>, stake: bigint): string {
  if (end.kind === "expired") return REVIEW.expired(dollars(stake));
  return end.diverged ? REVIEW.diverged(dollars(stake)) : REVIEW.notFilled(dollars(stake));
}

/** Mirror records trail consensus by a few seconds: ask a few times before taking "not there". */
async function untilFound<T>(read: () => Promise<T | null>): Promise<T | null> {
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  for (let i = 0; i < 8; i += 1) {
    const value = await read().catch(() => null);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return null;
}

/** A failed call's revert data, from the mirror node's record of it. */
async function revertOf(net: TicketState["net"], txId: string) {
  const record = await untilFound(async () => {
    const response = await fetch(
      `${NETWORK_CONFIG[net].mirrorUrl}/api/v1/contracts/results/${mirrorTxId(txId)}`,
      { headers: { accept: "application/json" } },
    );
    return response.ok ? ((await response.json()) as { error_message?: string | null }) : null;
  });
  const data = record?.error_message;
  return data && /^0x[0-9a-fA-F]{8,}$/.test(data) ? (data as `0x${string}`) : null;
}

/** The held price's countdown: a ring that empties over twenty seconds. */
function HoldRing({ left }: { left: number }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center" title={REVIEW.held(left)}>
      <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden>
        <circle cx="8" cy="8" r={r} fill="none" strokeWidth="2" className="stroke-surface3" />
        <circle
          cx="8"
          cy="8"
          r={r}
          fill="none"
          strokeWidth="2"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - left / HOLD_S)}
          strokeLinecap="round"
          className="stroke-accent1 transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <span className="sr-only">{REVIEW.held(left)}</span>
    </span>
  );
}

function Refused({
  net,
  stage,
  onFix,
}: {
  net: TicketState["net"];
  stage: Extract<Stage, { kind: "refused" }>;
  onFix: (c: Condition) => void;
}) {
  const c = stage.condition;
  return (
    <Notice tone="critical">
      {c ? c.copy : REVIEW.refusedBy(stage.name ?? "unknown")}
      <span className="block text-neutral2">{stage.charged ? FLOW.feeCharged : FLOW.nothingSent}</span>
      <span className="mt-2 flex flex-wrap items-center gap-3">
        {c?.fix ? (
          <Button size="small" emphasis="secondary" onClick={() => onFix(c)}>
            {c.fixCopy}
          </Button>
        ) : null}
        {stage.txId ? <HashScanLink href={hashscanTx(net, stage.txId)} /> : null}
      </span>
    </Notice>
  );
}

/** A live request that ended with its stake back: why, and its record on HashScan. */
function Ended({
  net,
  end,
  txId,
  stake,
}: {
  net: TicketState["net"];
  end: Exclude<RequestEnd, { kind: "filled" }>;
  txId: string;
  stake: bigint;
}) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
      <span
        aria-hidden
        className="flex size-12 items-center justify-center rounded-full bg-surface3 text-neutral1 [&_svg]:size-6"
      >
        <X strokeWidth={3} />
      </span>
      <p className="text-subheading-1 text-neutral1">{endCopy(end, stake)}</p>
      <HashScanLink href={hashscanTx(net, txId)} />
    </div>
  );
}
