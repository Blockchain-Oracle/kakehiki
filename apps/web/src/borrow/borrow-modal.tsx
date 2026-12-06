"use client";

import { BORROW_RULES, type Network } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";
import { useId, useState } from "react";
import { BORROW_COPY, BORROW_FMT } from "@/copy/borrow";
import { FlowStatus } from "@/flow/flow-status";
import type { ActionSpec } from "@/flow/run";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button, ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Modal } from "@/kit/sheet";
import { TokenLogo } from "@/kit/token-logo";
import { voiceActionDone } from "@/voice/cards";
import { allowToken, canReceive } from "@/wallet/account-actions";
import type { ActiveAccount } from "@/wallet/active-account";
import type { AccountSnapshot } from "@/wallet/mirror";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import type { BorrowView } from "./api";
import { HealthBar } from "./borrow-page";
import {
  type BorrowMode,
  type Change,
  checkAction,
  maxWithdrawHbar,
  type PositionNumbers,
  previewOf,
  type Step,
  stepsFor,
} from "./model";
import {
  hbarUnits,
  prepareBorrow,
  prepareCollateralLimit,
  prepareRepay,
  prepareRepayLimit,
  prepareSupplyCollateral,
  prepareUnwrap,
  prepareUnwrapLimit,
  prepareWithdrawCollateral,
  prepareWrap,
  usdUnits,
} from "./sign";

const C = BORROW_COPY;
const F = BORROW_FMT;
const M = C.modal;
const MIRROR_LAG_MS = 5_000;

const parse = (text: string) => {
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * One borrow action in a modal (flows/defi-jobs.md §3): its amount, the health and liquidation price before and
 * after as you type, the first reason it can't go ahead with its fix, the signatures it needs as a step list, and
 * each step through the shared money flow. Open is the same modal with both amounts.
 */
export function BorrowModal({
  mode,
  onClose,
  view,
  account,
  network,
  snapshot,
  seed,
}: {
  mode: BorrowMode;
  onClose: () => void;
  view: BorrowView;
  account: ActiveAccount;
  network: Network;
  snapshot: AccountSnapshot | null;
  /** Amounts a voice card heard ("Repay three dollars"), filled in for the person to check and sign. */
  /** A voice card's amounts; `edit` (its Change) focuses the amount to type a different one. */
  seed?: { usd: number | null; hbar: number | null; all: boolean; edit?: boolean } | null;
}) {
  const market = view.market;
  const queryClient = useQueryClient();
  const session = useWalletConnectSession();
  const hbarId = useId();
  const usdId = useId();
  const [hbarText, setHbarText] = useState(seed?.hbar ? String(seed.hbar) : "");
  const [usdText, setUsdText] = useState(seed?.usd && !seed.all ? String(seed.usd) : "");
  const [repayAll, setRepayAll] = useState(seed?.all === true);
  const [run, setRun] = useState<{ steps: Step[]; at: number; done: boolean } | null>(null);
  const flow = useMoneyAction({ network, accountId: account.accountId, action: "borrow" });
  if (!market) return null;

  const position: PositionNumbers | null = view.position
    ? { collateralHbar: view.position.collateralHbar, debtUsd: view.position.debtUsd }
    : null;
  const usdPerHbar = market.usdPerHbar;
  const lltv = market.lltv;
  const freeHbar = snapshot ? Math.max(0, Number(snapshot.tinybars) / 1e8 - BORROW_RULES.keepHbar) : 0;
  const usdcHeld = snapshot?.usdc ? Number(snapshot.usdc) / 1e6 : 0;
  const whbarHeld = snapshot?.whbar ? Number(snapshot.whbar) / 1e8 : 0;
  const debt = position?.debtUsd ?? 0;
  const hbar = parse(hbarText);
  const usd = parse(usdText);

  const change: Change =
    mode === "open"
      ? { hbarIn: hbar, borrowUsd: usd }
      : mode === "add"
        ? { hbarIn: hbar }
        : mode === "borrow"
          ? { borrowUsd: usd }
          : mode === "repay"
            ? { repayUsd: repayAll ? debt : usd }
            : mode === "withdraw"
              ? { hbarOut: hbar }
              : { repayUsd: debt, hbarOut: position?.collateralHbar ?? 0 };
  const limits = {
    freeHbar: freeHbar + whbarHeld,
    usdcHeld,
    liquidityUsd: market.liquidityUsd,
    usdPerHbar,
    lltv,
  };
  const check = checkAction(network, mode, position, change, limits);
  const before = previewOf(position, {}, usdPerHbar, lltv);
  const after = previewOf(position, change, usdPerHbar, lltv);
  const empty =
    mode === "close"
      ? !position
      : mode === "open"
        ? hbar <= 0 || usd <= 0
        : mode === "repay"
          ? !repayAll && usd <= 0
          : mode === "borrow"
            ? usd <= 0
            : hbar <= 0;
  const blocked = empty || check.condition !== null || check.short !== null;
  const signer = { account, network, native: signsNative(account, session.hederaAccounts) };
  const wallet = account.source === "test" ? null : account.wallet.name;

  const specOf = (step: Step): ActionSpec => {
    const base = { network, account };
    switch (step.id) {
      case "allow-usdc":
        return { ...base, action: "allow-usdc", prepare: () => allowToken(signer, "USDC") };
      case "allow-whbar":
        return { ...base, action: "allow-whbar", prepare: () => allowToken(signer, "WHBAR") };
      case "wrap":
        return {
          ...base,
          action: "wrap",
          token: "HBAR",
          amount: hbarUnits(step.amount),
          prepare: () => prepareWrap(signer, step.amount),
        };
      case "collateral-limit":
        return {
          ...base,
          action: "spending-limit",
          token: "WHBAR",
          amount: hbarUnits(step.amount),
          to: "Morpho",
          prepare: () => prepareCollateralLimit(signer, step.amount),
        };
      case "collateral":
        return {
          ...base,
          action: "borrow-collateral",
          token: "WHBAR",
          amount: hbarUnits(step.amount),
          to: "Morpho",
          prepare: () => prepareSupplyCollateral(signer, step.amount),
        };
      case "borrow":
        return {
          ...base,
          action: "borrow",
          token: "USDC",
          amount: usdUnits(step.amount),
          to: "Morpho",
          prepare: () => prepareBorrow(signer, step.amount),
        };
      case "repay-limit":
        return {
          ...base,
          action: "spending-limit",
          token: "USDC",
          amount: usdUnits(step.amount),
          to: "Morpho",
          prepare: () => prepareRepayLimit(signer, step.amount),
        };
      case "repay": {
        const byShares = (mode === "close" || repayAll) && view.position;
        return {
          ...base,
          action: "repay",
          token: "USDC",
          amount: usdUnits(step.amount),
          to: "Morpho",
          prepare: () =>
            prepareRepay(
              signer,
              byShares && view.position
                ? { allShares: BigInt(view.position.borrowShares) }
                : { usd: step.amount },
            ),
        };
      }
      case "withdraw":
        return {
          ...base,
          action: "borrow-withdraw",
          token: "WHBAR",
          amount: hbarUnits(step.amount),
          to: "Morpho",
          prepare: () => prepareWithdrawCollateral(signer, step.amount),
        };
      case "unwrap-limit":
        return {
          ...base,
          action: "spending-limit",
          token: "WHBAR",
          amount: hbarUnits(step.amount),
          to: "WhbarHelper",
          prepare: () => prepareUnwrapLimit(signer, step.amount),
        };
      case "unwrap":
        return {
          ...base,
          action: "unwrap",
          token: "WHBAR",
          amount: hbarUnits(step.amount),
          prepare: () => prepareUnwrap(signer, step.amount),
        };
    }
  };

  const sign = async () => {
    if (!holdings) return;
    const steps = stepsFor(mode, change, holdings, position);
    let lastTx: string | null = null;
    for (let i = 0; i < steps.length; i++) {
      setRun({ steps, at: i, done: false });
      const step = steps[i] as Step;
      const last = i === steps.length - 1;
      const end = await flow.run(specOf(step), {
        done: M.done[mode],
        doneBody:
          last && after.health !== null
            ? M.healthAfter(F.health(after.health), liq(after.liquidationPrice))
            : undefined,
        quietDone: !last,
        failed: M.failed,
      });
      if (end.phase !== "done") {
        if (mode === "repay" || mode === "add")
          voiceActionDone(mode === "repay" ? "repay" : "top-up", { state: "failed", result: M.failed });
        return;
      }
      lastTx = end.txId;
    }
    setRun({ steps, at: steps.length, done: true });
    if (mode === "repay" || mode === "add")
      voiceActionDone(mode === "repay" ? "repay" : "top-up", {
        result: M.done[mode],
        href: lastTx ? hashscanTx(network, lastTx) : null,
      });
    // The relay answers reads from the mirror node, a few seconds behind consensus: read now and again shortly.
    void queryClient.invalidateQueries({ queryKey: ["borrow", network] });
    setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["borrow", network] }), MIRROR_LAG_MS);
  };

  const liq = (p: number | null) => (p ? F.price(p) : "—");
  const readBack = (() => {
    const h = F.health(after.health);
    const l = liq(after.liquidationPrice);
    switch (mode) {
      case "open":
        return M.readBack.open(F.hbar(hbar), F.usd(usd), h, l, F.pct(market.borrowApr));
      case "add":
        return M.readBack.add(F.hbar(hbar), h, l);
      case "borrow":
        return M.readBack.borrow(F.usd(usd), h, l);
      case "repay":
        return M.readBack.repay(F.usd(repayAll ? debt : usd), h, l);
      case "withdraw":
        return M.readBack.withdraw(F.hbar(hbar), h, l);
      case "close":
        return M.readBack.close(F.usd(debt), F.hbar(position?.collateralHbar ?? 0));
    }
  })();

  const borrowMax = previewOf(position, { hbarIn: mode === "open" ? hbar : 0 }, usdPerHbar, lltv).roomUsd;
  const withdrawMax = position ? maxWithdrawHbar(position, usdPerHbar, lltv) : 0;
  const busy = flow.busy;
  const finished = run?.done === true;
  const holdings = snapshot
    ? { whbarHeld, takesUsdc: canReceive(snapshot, "USDC"), takesWhbar: canReceive(snapshot, "WHBAR") }
    : null;
  const planned = holdings && !empty ? stepsFor(mode, change, holdings, position) : [];

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={M.titles[mode]}
    >
      <div className="flex flex-col gap-4">
        {finished ? (
          <div className="flex flex-col gap-3 rounded-16 bg-surface2 p-4">
            <span className="flex items-center gap-2 text-subheading-2 text-success">
              <Check className="size-5" /> {M.done[mode]}
            </span>
            {after.health !== null ? (
              <p className="text-body-3 text-neutral2">
                {M.healthAfter(F.health(after.health), liq(after.liquidationPrice))}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            {mode === "open" || mode === "add" ? (
              <AmountField
                id={hbarId}
                label={M.supply}
                token="HBAR"
                text={hbarText}
                onText={setHbarText}
                max={Math.floor((freeHbar + whbarHeld) * 100) / 100}
                hint={M.supplyHint(F.hbar(freeHbar + whbarHeld))}
                disabled={busy}
                autoFocus={seed?.edit === true && mode === "add"}
              />
            ) : null}
            {mode === "open" || mode === "borrow" ? (
              <AmountField
                id={usdId}
                label={M.borrow}
                token="USDC"
                text={usdText}
                onText={setUsdText}
                max={Math.min(borrowMax, market.liquidityUsd)}
                hint={M.borrowHint(F.usd(Math.min(borrowMax, market.liquidityUsd)))}
                disabled={busy}
              />
            ) : null}
            {mode === "repay" ? (
              <AmountField
                id={usdId}
                label={M.repay}
                token="USDC"
                text={repayAll ? debt.toFixed(2) : usdText}
                onText={(t) => {
                  setRepayAll(false);
                  setUsdText(t);
                }}
                max={null}
                onMax={() => setRepayAll(true)}
                maxLabel={M.repayAll}
                hint={M.repayHint(F.usd(debt), F.usd(usdcHeld))}
                disabled={busy}
                autoFocus={seed?.edit === true}
              />
            ) : null}
            {mode === "withdraw" ? (
              <AmountField
                id={hbarId}
                label={M.withdraw}
                token="HBAR"
                text={hbarText}
                onText={setHbarText}
                max={withdrawMax}
                hint={M.withdrawHint(F.hbar(withdrawMax))}
                disabled={busy}
              />
            ) : null}

            <Compare before={before} after={after} showBefore={mode !== "open"} />

            {check.condition ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-16 bg-critical-secondary px-4 py-3 text-body-3 text-critical">
                <span className="flex items-center gap-2">
                  <CircleAlert className="size-4 shrink-0" /> {check.condition.copy}
                </span>
                {check.condition.fix?.kind === "step" && check.condition.fixCopy ? (
                  <Button
                    variant="critical"
                    emphasis="text"
                    size="xsmall"
                    onClick={() => {
                      const arg =
                        check.condition?.fix?.kind === "step" ? (check.condition.fix.arg ?? "") : "";
                      const n = String(parseFloat(arg.replace(/[^0-9.]/g, "")) || 0);
                      if (mode === "withdraw") setHbarText(n);
                      else setUsdText(n);
                    }}
                  >
                    {check.condition.fixCopy}
                  </Button>
                ) : null}
              </div>
            ) : check.short ? (
              <p className="flex items-center gap-2 rounded-16 bg-warning-secondary px-4 py-3 text-body-3 text-warning-ink">
                <CircleAlert className="size-4 shrink-0" />
                {check.short === "hbar" ? M.noHbar(F.hbar(freeHbar + whbarHeld)) : M.noUsdc(F.usd(usdcHeld))}
              </p>
            ) : !empty ? (
              <p className="text-body-3 text-neutral1">{readBack}</p>
            ) : null}
            <p className="text-body-4 text-neutral2">{M.estimate}</p>
          </>
        )}

        {run ? (
          <StepList steps={run.steps} at={run.at} done={run.done} moving={busy} />
        ) : planned.length > 0 && !blocked ? (
          <StepList steps={planned} at={-1} done={false} moving={false} />
        ) : null}

        {finished ? (
          <div className="flex flex-col gap-2">
            {mode === "open" && !view.guard ? (
              <ButtonLink variant="branded" size="large" fill href="/agents/new?kind=liquidation_guardian">
                <ShieldCheck /> {C.guardian.protect}
              </ButtonLink>
            ) : null}
            <Button variant="default" emphasis="secondary" size="large" fill onClick={onClose}>
              {M.close}
            </Button>
          </div>
        ) : (
          <>
            <FlowStatus phase={flow.phase} wallet={wallet} onRetry={() => void sign()} />
            <Button
              variant="branded"
              size="large"
              fill
              disabled={blocked || busy || !snapshot}
              loading={busy}
              onClick={() => void sign()}
            >
              {empty ? M.nothing : wallet ? M.sign(wallet) : M.signTest}
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}

function AmountField({
  id,
  label,
  token,
  text,
  onText,
  max,
  onMax,
  maxLabel,
  hint,
  disabled,
  autoFocus = false,
}: {
  id: string;
  label: string;
  token: "HBAR" | "USDC";
  text: string;
  onText: (text: string) => void;
  /** Fills the field with this; null when `onMax` decides. */
  max: number | null;
  onMax?: () => void;
  maxLabel?: string;
  hint: string;
  disabled: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-body-2 text-neutral1">
        {label}
      </label>
      <div className="flex items-center gap-2 rounded-16 border border-surface3 bg-surface1 px-4 focus-within:border-accent1">
        <input
          id={id}
          // biome-ignore lint/a11y/noAutofocus: opened by a voice card's Change to type a different amount
          autoFocus={autoFocus}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          disabled={disabled}
          className="w-full bg-transparent py-3 text-subheading-1 text-neutral1 tabular-nums outline-none placeholder:text-neutral3"
          value={text}
          onChange={(e) => onText(e.target.value.replace(/[^0-9.]/g, ""))}
        />
        <Button
          variant="branded"
          emphasis="text"
          size="xsmall"
          disabled={disabled}
          onClick={() => (onMax ? onMax() : onText(String(max ?? 0)))}
        >
          {maxLabel ?? M.max}
        </Button>
        <span className="flex shrink-0 items-center gap-1.5 text-body-2 text-neutral1">
          <TokenLogo symbol={token} className="size-5" /> {token}
        </span>
      </div>
      <span className="text-body-4 text-neutral2">{hint}</span>
    </div>
  );
}

function Compare({
  before,
  after,
  showBefore,
}: {
  before: ReturnType<typeof previewOf>;
  after: ReturnType<typeof previewOf>;
  showBefore: boolean;
}) {
  const rows = [
    { label: M.healthNow, a: F.health(before.health), b: F.health(after.health) },
    {
      label: M.liquidationNow,
      a: before.liquidationPrice ? F.price(before.liquidationPrice) : "—",
      b: after.liquidationPrice ? F.price(after.liquidationPrice) : "—",
    },
    { label: M.collateralNow, a: F.hbar(before.collateralHbar), b: F.hbar(after.collateralHbar) },
    { label: M.debtNow, a: F.usd(before.debtUsd), b: F.usd(after.debtUsd) },
  ];
  return (
    <div className="flex flex-col gap-3 rounded-16 bg-surface2 p-4">
      <span className="text-body-3 text-neutral2">{M.after}</span>
      <HealthBar health={after.health} />
      <dl className="flex flex-col gap-1.5 pt-1 text-body-3">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <dt className="text-neutral2">{row.label}</dt>
            <dd className="flex items-center gap-1.5 text-neutral1 tabular-nums">
              {showBefore && row.a !== row.b ? (
                <>
                  <span className="text-neutral2">{row.a}</span>
                  <ArrowRight className="size-3.5 text-neutral3" />
                </>
              ) : null}
              {row.b}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function StepList({
  steps,
  at,
  done,
  moving,
}: {
  steps: Step[];
  at: number;
  done: boolean;
  moving: boolean;
}) {
  const name = (step: Step) => {
    const entry = M.stepNames[step.id];
    if (typeof entry === "string") return entry;
    if (!entry) return step.id;
    const amount = step.id === "borrow" || step.id === "repay" ? F.usd(step.amount) : F.hbar(step.amount);
    return entry(amount);
  };
  return (
    <div className="flex flex-col gap-2">
      <span className="text-body-3 text-neutral2">
        {M.steps}
        {at >= 0 ? ` · ${done ? steps.length : at + 1}/${steps.length}` : ""}
      </span>
      <ol className="flex flex-col gap-1.5">
        {steps.map((step, i) => {
          const state = done || i < at ? "done" : i === at ? "now" : "next";
          return (
            <li
              key={step.id}
              className={cn(
                "flex items-center gap-2 text-body-3",
                state === "next" ? "text-neutral3" : "text-neutral1",
              )}
            >
              {state === "done" ? (
                <Check className="size-4 text-success" />
              ) : state === "now" && moving ? (
                <LoaderCircle className="size-4 animate-spin text-accent1-ink" />
              ) : (
                <span className="flex size-4 items-center justify-center text-body-4">{i + 1}</span>
              )}
              {name(step)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
