"use client";

import {
  AGENT_FLOAT,
  AGENT_KINDS,
  AGENT_RULES,
  type AgentDraft,
  ASSETS,
  BUILT_KINDS,
  NEWS_SOURCES,
  type Network,
} from "@kakehiki/core";
import { Check, ChevronRight, Dices, LogIn, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { AGENTS, AUTONOMY_COPY, CREATE, ENFORCER, KIND, PERSONA_COPY, personaCopy } from "@/copy/agents";
import { DCA_COPY, fmt, GUARDIAN_COPY, ORDERS_COPY } from "@/copy/jobs";
import { formatUsd } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Modal } from "@/kit/sheet";
import { useLive } from "@/live/stream";
import { AssetLogo } from "@/markets/asset-logo";
import { freshStatus } from "@/markets/series-now";
import { limitsOf } from "@/markets/ticket-model";
import { useBoard } from "@/markets/use-board";
import { useDeviceSettings } from "@/settings/store";
import { notify } from "@/shell/alerts";
import { useShell } from "@/shell/shell-state";
import { useConnections, useSpendingLimit } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import {
  AgentRefusal,
  type AgentView,
  createAgent,
  nameFree,
  startTestRead,
  type TestReadResult,
  useAgent,
  useTestRead,
} from "./api";
import {
  GuardianBudgetStep,
  GuardianInputsStep,
  GuardianLimitsStep,
  type GuardianTestRead,
  GuardianTestResult,
} from "./create-guardian";
import {
  DcaBudgetStep,
  DcaInputsStep,
  DcaLimitsStep,
  type JobTestRead,
  JobTestResult,
  OrdersBudgetStep,
  OrdersInputsStep,
  OrdersLimitsStep,
} from "./create-jobs";
import {
  TreasuryAutonomy,
  TreasuryBudgetStep,
  TreasuryInputsStep,
  TreasuryLimitsStep,
  type TreasuryTestRead,
  TreasuryTestResult,
} from "./create-treasury";
import { cutPicture, faceUrl, STEPS, type Step, stepProblem, useDraft } from "./draft";
import { Enforcer, Field, INPUT, MoneyInput, Toggle } from "./form";
import { utcDay } from "./policy";
import { PublishProgress } from "./publish-progress";

const STEP_TITLE: Record<Step, string> = CREATE.steps;

/**
 * Create agent (flows/agents.md §1): a sticky rail of seven steps beside one card per step, finished steps collapsed
 * to a line with Edit, the draft kept in this browser. Signing in (once) proves the agent is yours; the test read runs
 * it once on live data with nothing sent; Publish writes it and follows the worker and your wallet step by step.
 */
export function CreateAgent({
  copy,
  startKind = null,
}: {
  copy: { draft: Partial<AgentDraft>; name: string } | null;
  /** From `?kind=`: the kind a link asked for (the Borrow page's Protect it), chosen once on arrival. */
  startKind?: AgentDraft["kind"] | null;
}) {
  const { network: net } = useDeviceSettings();
  const { state, update, go, reset } = useDraft(net, copy);
  const { active } = useConnections();
  const owner = useOwner(active, net);
  const chose = useRef(false);
  useEffect(() => {
    if (!state || chose.current || !startKind || copy) return;
    chose.current = true;
    // A link that names the kind (the Borrow page's Protect it) opens on step 2 with it chosen.
    if (state.draft.kind !== startKind)
      update(startKind === "treasury" ? { kind: startKind, autonomy: "ask" } : { kind: startKind });
    if (state.at === 0) go(1);
  }, [state, startKind, copy, update, go]);

  if (!state) return <CreateSkeleton />;
  const { draft, at, reached } = state;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-body-3 text-neutral2">
          <Link href="/agents" className="hover:text-neutral1">
            {CREATE.crumb}
          </Link>
          <ChevronRight aria-hidden className="size-4 text-neutral3" />
          <span aria-current="page" className="text-neutral1">
            {CREATE.title}
          </span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-heading-3 text-neutral1">{CREATE.title}</h1>
            <p className="text-body-3 text-neutral2">
              {state.copiedName ? CREATE.copiedFrom(state.copiedName) : CREATE.saved}
            </p>
          </div>
          <Button emphasis="text" size="small" onClick={reset}>
            {CREATE.discard}
          </Button>
        </div>
      </header>

      {/* Phones: a progress line over the cards in place of the rail. */}
      <div className="flex items-center gap-1 md:hidden" aria-hidden>
        {STEPS.map((step, i) => (
          <span
            key={step}
            className={cn("h-1 flex-1 rounded-full", i <= reached ? "bg-accent1" : "bg-surface3")}
          />
        ))}
      </div>

      <div className="grid gap-8 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)]">
        <Rail at={at} reached={reached} onGo={go} />
        <div className="flex min-w-0 flex-col gap-4">
          <SignInCard net={net} account={active} owner={owner} />
          {STEPS.map((step, i) => (
            <StepCard
              key={step}
              n={i + 1}
              title={STEP_TITLE[step]}
              open={at === i}
              done={i < reached && at !== i}
              future={i > reached}
              summary={summaryOf(step, draft)}
              onEdit={() => go(i)}
            >
              <StepBody
                step={step}
                net={net}
                draft={draft}
                update={update}
                ownerId={owner.signedIn ? (active?.accountId ?? null) : null}
                onNext={() => go(Math.min(i + 1, STEPS.length - 1))}
                onBack={i > 0 ? () => go(i - 1) : undefined}
                onPublished={reset}
              />
            </StepCard>
          ))}
        </div>
      </div>
    </div>
  );
}

function CreateSkeleton() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-6">
      <span className="sr-only">{CREATE.title}</span>
      <span className="h-8 w-48 animate-pulse rounded-12 bg-skeleton" />
      <div className="grid gap-8 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)]">
        <span className="hidden h-80 animate-pulse rounded-20 bg-skeleton md:block" />
        <span className="h-96 animate-pulse rounded-20 bg-skeleton" />
      </div>
    </div>
  );
}

function Rail({ at, reached, onGo }: { at: number; reached: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label={CREATE.title} className="hidden md:block">
      <ol className="sticky top-24 flex flex-col gap-1">
        {STEPS.map((step, i) => {
          const done = i < reached && i !== at;
          return (
            <li key={step}>
              <button
                type="button"
                disabled={i > reached}
                onClick={() => onGo(i)}
                aria-current={at === i ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-16 p-2 text-left transition-colors",
                  at === i ? "bg-surface2" : "hover:bg-surface1-hovered disabled:hover:bg-transparent",
                )}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full text-button-3 tabular-nums",
                    at === i
                      ? "bg-accent1 text-white"
                      : done
                        ? "bg-success text-on-fill"
                        : "bg-surface3 text-neutral2",
                  )}
                >
                  {done ? <Check aria-hidden className="size-4" strokeWidth={3} /> : i + 1}
                </span>
                <span className="flex flex-col">
                  <span className="text-body-4 text-neutral2">{CREATE.step(i + 1)}</span>
                  <span className={cn("text-body-2", i > reached ? "text-neutral3" : "text-neutral1")}>
                    {STEP_TITLE[step]}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StepCard({
  n,
  title,
  open,
  done,
  future,
  summary,
  onEdit,
  children,
}: {
  n: number;
  title: string;
  open: boolean;
  done: boolean;
  future: boolean;
  summary: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open && n > 1) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open, n]);
  if (future) return null;
  return (
    <section
      ref={ref}
      aria-labelledby={`step-${n}`}
      className={cn("scroll-mt-24 rounded-20 border border-surface3", open ? "p-5 sm:p-6" : "px-5 py-4")}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-body-4 text-neutral2 md:hidden">{CREATE.step(n)}</span>
          <h2 id={`step-${n}`} className={cn(open ? "text-subheading-1" : "text-body-2", "text-neutral1")}>
            {title}
          </h2>
          {done ? <span className="truncate text-body-3 text-neutral2">{summary}</span> : null}
        </div>
        {done ? (
          <Button emphasis="text" size="xsmall" onClick={onEdit}>
            {CREATE.edit}
          </Button>
        ) : null}
      </div>
      {open ? <div className="pt-5">{children}</div> : null}
    </section>
  );
}

function summaryOf(step: Step, d: AgentDraft): string {
  switch (step) {
    case "kind":
      return KIND[d.kind].name;
    case "identity":
      return [d.name, personaCopy(d.kind, d.persona).label].filter(Boolean).join(" · ");
    case "inputs":
      if (d.kind === "smart_dca" && d.dca)
        return `${formatUsd(d.dca.baseUsd)} · ${DCA_COPY.inputs.periods[d.dca.period]} · ${d.inputs.sources.length} sources`;
      if (d.kind === "order_manager" && d.orders)
        return `${d.orders.sides.map((x) => ORDERS_COPY.inputs.side[x]).join(", ")} · ${d.inputs.sources.length} sources`;
      if (d.kind === "liquidation_guardian" && d.guardian)
        return `Under ${d.guardian.trigger.toFixed(2)} → ${d.guardian.target.toFixed(2)} · ${GUARDIAN_COPY.inputs.sources[d.guardian.source]}`;
      if (d.kind === "treasury" && d.treasury)
        return `${d.treasury.account} · ${d.treasury.targetUsdcPct}% USDC ± ${d.treasury.driftPct}`;
      return `${d.inputs.assets.join(", ")} · ${d.inputs.cadences.join(", ")} · ${d.inputs.sources.length} sources`;
    case "limits":
      if (d.kind === "smart_dca" && d.dca)
        return `${fmt.mul(d.dca.minMul)}–${fmt.mul(d.dca.maxMul)} · skips under ${formatUsd(d.dca.floorUsd)}`;
      if (d.kind === "order_manager" && d.orders) return `${formatUsd(d.orders.sizeUsd)} an order`;
      if (d.kind === "liquidation_guardian") return `${formatUsd(d.limits.perTradeUsd)} an action`;
      if (d.kind === "treasury" && d.treasury)
        return `${formatUsd(d.treasury.maxMoveUsd)} a proposal · ${formatUsd(d.limits.perDayUsd)} a day`;
      return `${formatUsd(d.limits.perTradeUsd)} a call · ${formatUsd(d.limits.perDayUsd)} a day`;
    case "budget":
      return formatUsd(d.limits.budgetUsd);
    case "test":
      return "";
    case "publish":
      return AUTONOMY_COPY[d.autonomy].label;
  }
}

export function SignInCard({
  net,
  account,
  owner,
}: {
  net: Network;
  account: ReturnType<typeof useConnections>["active"];
  owner: ReturnType<typeof useOwner>;
}) {
  const { openPanel } = useShell();
  if (owner.signedIn) return null;
  if (!account?.accountId)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-20 bg-surface2 p-4">
        <p className="text-body-3 text-neutral1">{CREATE.signIn.connect}</p>
        <Button size="small" variant="branded" onClick={() => openPanel("main")}>
          {CREATE.signIn.connectButton}
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col gap-3 rounded-20 bg-surface2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-body-2 text-neutral1">{CREATE.signIn.title}</p>
          <p className="text-body-3 text-neutral2">{CREATE.signIn.body(account.accountId)}</p>
        </div>
        <Button
          size="small"
          variant="branded"
          loading={owner.pending || owner.checking}
          onClick={() => void owner.signIn()}
        >
          <LogIn aria-hidden />
          {CREATE.signIn.button}
        </Button>
      </div>
      {owner.error ? (
        <p role="alert" className="text-body-3 text-critical">
          {CREATE.signIn.failed} · {owner.error}
        </p>
      ) : null}
      {net === "mainnet" ? null : null}
    </div>
  );
}

function StepBody({
  step,
  net,
  draft,
  update,
  ownerId,
  onNext,
  onBack,
  onPublished,
}: {
  step: Step;
  net: Network;
  draft: AgentDraft;
  update: (patch: Partial<AgentDraft>) => void;
  ownerId: string | null;
  onNext: () => void;
  onBack?: () => void;
  onPublished: () => void;
}) {
  const problem = stepProblem(step, draft);
  const [nameState, setNameState] = useState<"idle" | "checking" | "free" | "taken">("idle");
  const nav = (extra?: ReactNode, blocked = false) => (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-6">
      {onBack ? (
        <Button emphasis="text" size="small" onClick={onBack}>
          {CREATE.back}
        </Button>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-3">
        {problem ? <span className="text-body-3 text-neutral2">{problem}</span> : null}
        {extra}
        <Button variant="branded" size="medium" disabled={problem !== null || blocked} onClick={onNext}>
          {CREATE.next}
        </Button>
      </div>
    </div>
  );
  switch (step) {
    case "kind":
      return (
        <>
          <KindStep draft={draft} update={update} />
          {nav()}
        </>
      );
    case "identity":
      return (
        <>
          <IdentityStep net={net} draft={draft} update={update} onName={setNameState} />
          {nav(undefined, nameState === "taken" || nameState === "checking")}
        </>
      );
    case "inputs":
      return (
        <>
          {draft.kind === "smart_dca" ? (
            <DcaInputsStep draft={draft} update={update} />
          ) : draft.kind === "order_manager" ? (
            <OrdersInputsStep net={net} draft={draft} update={update} />
          ) : draft.kind === "liquidation_guardian" ? (
            <GuardianInputsStep net={net} draft={draft} update={update} />
          ) : draft.kind === "treasury" ? (
            <TreasuryInputsStep net={net} draft={draft} update={update} />
          ) : (
            <InputsStep draft={draft} update={update} />
          )}
          {nav()}
        </>
      );
    case "limits":
      return (
        <>
          {draft.kind === "smart_dca" ? (
            <DcaLimitsStep draft={draft} update={update} />
          ) : draft.kind === "order_manager" ? (
            <OrdersLimitsStep draft={draft} update={update} />
          ) : draft.kind === "liquidation_guardian" ? (
            <GuardianLimitsStep net={net} draft={draft} update={update} />
          ) : draft.kind === "treasury" ? (
            <TreasuryLimitsStep draft={draft} update={update} />
          ) : (
            <LimitsStep net={net} draft={draft} update={update} />
          )}
          {nav()}
        </>
      );
    case "budget":
      return (
        <>
          {draft.kind === "smart_dca" ? (
            <DcaBudgetStep net={net} draft={draft} update={update} ownerId={ownerId} />
          ) : draft.kind === "order_manager" ? (
            <OrdersBudgetStep net={net} draft={draft} update={update} ownerId={ownerId} />
          ) : draft.kind === "liquidation_guardian" ? (
            <GuardianBudgetStep net={net} draft={draft} update={update} />
          ) : draft.kind === "treasury" ? (
            <TreasuryBudgetStep net={net} draft={draft} update={update} />
          ) : (
            <BudgetStep net={net} draft={draft} update={update} ownerId={ownerId} />
          )}
          {nav()}
        </>
      );
    case "test":
      return (
        <>
          <TestStep net={net} draft={draft} ownerId={ownerId} />
          {nav()}
        </>
      );
    case "publish":
      return (
        <PublishStep
          net={net}
          draft={draft}
          update={update}
          ownerId={ownerId}
          onBack={onBack}
          onPublished={onPublished}
        />
      );
  }
}

function KindStep({ draft, update }: { draft: AgentDraft; update: (patch: Partial<AgentDraft>) => void }) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="sr-only">{CREATE.steps.kind}</legend>
      {AGENT_KINDS.map((kind) => {
        const built = BUILT_KINDS.includes(kind);
        const chosen = draft.kind === kind;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={chosen}
            disabled={!built}
            // A Treasury agent only proposes: its autonomy is fixed at asking (the owners' signatures).
            onClick={() => update(kind === "treasury" ? { kind, autonomy: "ask" } : { kind })}
            className={cn(
              "flex flex-col gap-1 rounded-16 border p-4 text-left transition-colors",
              chosen ? "border-accent1 bg-accent2" : "border-surface3 hover:bg-surface1-hovered",
              !built && "cursor-not-allowed opacity-60 hover:bg-transparent",
            )}
          >
            <span className="flex items-center justify-between gap-2 text-body-1 text-neutral1">
              {KIND[kind].name}
              {built ? null : (
                <span className="rounded-8 bg-surface3 px-1.5 py-0.5 text-button-4 text-neutral2">
                  {CREATE.kind.soon}
                </span>
              )}
            </span>
            <span className="text-body-3 text-neutral2">{KIND[kind].line}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

function IdentityStep({
  net,
  draft,
  update,
  onName,
}: {
  net: Network;
  draft: AgentDraft;
  update: (patch: Partial<AgentDraft>) => void;
  onName: (state: "idle" | "checking" | "free" | "taken") => void;
}) {
  const ids = { name: useId(), bio: useId(), instructions: useId(), file: useId() };
  const [name, setName] = useState<"idle" | "checking" | "free" | "taken">("idle");
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(
    draft.picture.kind === "upload" ? `data:${draft.picture.mime};base64,${draft.picture.base64}` : null,
  );
  const trimmed = draft.name.trim();
  useEffect(() => {
    if (trimmed.length < AGENT_RULES.nameMin) {
      setName("idle");
      onName("idle");
      return;
    }
    setName("checking");
    onName("checking");
    const timer = window.setTimeout(() => {
      nameFree(net, trimmed)
        .then((free) => {
          setName(free ? "free" : "taken");
          onName(free ? "free" : "taken");
        })
        .catch(() => {
          setName("idle");
          onName("idle");
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [net, trimmed, onName]);

  const pick = async (file: File | undefined) => {
    setPictureError(null);
    if (!file) return;
    if (file.size > AGENT_RULES.pictureMaxBytes) {
      setPictureError(CREATE.identity.tooBig);
      return;
    }
    try {
      const cut = await cutPicture(file);
      update({ picture: { kind: "upload", mime: cut.mime, base64: cut.base64 } });
      setPreview(`data:${cut.mime};base64,${cut.base64}`);
    } catch {
      setPictureError(CREATE.identity.badFile);
    }
  };
  const roll = draft.picture.kind === "face" ? draft.picture.roll : 0;
  const src = draft.picture.kind === "upload" && preview ? preview : faceUrl(draft.name, roll);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex flex-col items-center gap-2">
          {/* biome-ignore lint/performance/noImgElement: a generated SVG or the owner's own data URI */}
          <img src={src} alt="" className="size-24 rounded-full bg-surface2 object-cover" />
          <div className="flex gap-1">
            <Button
              emphasis="tertiary"
              size="xsmall"
              onClick={() => {
                setPreview(null);
                update({ picture: { kind: "face", roll: draft.picture.kind === "face" ? roll + 1 : 0 } });
              }}
            >
              <Dices aria-hidden />
              {draft.picture.kind === "face" ? CREATE.identity.reroll : CREATE.identity.generate}
            </Button>
            <label
              htmlFor={ids.file}
              className="inline-flex cursor-pointer items-center gap-1 rounded-12 border border-surface3 px-3 py-2 text-button-4 text-neutral1 hover:bg-surface1-hovered [&_svg]:size-4"
            >
              <Upload aria-hidden />
              {CREATE.identity.upload}
            </label>
            <input
              id={ids.file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
          </div>
          {pictureError ? (
            <p role="alert" className="max-w-48 text-center text-body-4 text-critical">
              {pictureError}
            </p>
          ) : (
            <p className="max-w-48 text-center text-body-4 text-neutral2">{CREATE.identity.uploadHint}</p>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <Field
            label={CREATE.identity.name}
            htmlFor={ids.name}
            hint={
              name === "taken" ? (
                <span className="text-critical">{CREATE.identity.nameTaken}</span>
              ) : name === "free" ? (
                <span className="text-success">{CREATE.identity.nameFree}</span>
              ) : (
                CREATE.identity.nameHint(AGENT_RULES.nameMin, AGENT_RULES.nameMax)
              )
            }
          >
            <input
              id={ids.name}
              className={INPUT}
              value={draft.name}
              maxLength={AGENT_RULES.nameMax}
              autoComplete="off"
              onChange={(e) => update({ name: e.target.value })}
            />
          </Field>
          <Field label={CREATE.identity.bio} htmlFor={ids.bio} hint={CREATE.identity.bioHint}>
            <input
              id={ids.bio}
              className={INPUT}
              value={draft.bio}
              maxLength={AGENT_RULES.bioMax}
              onChange={(e) => update({ bio: e.target.value })}
            />
          </Field>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-body-2 text-neutral1">{CREATE.identity.persona}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(PERSONA_COPY) as (keyof typeof PERSONA_COPY)[]).map((p) => (
            <label
              key={p}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-16 border p-3",
                draft.persona === p
                  ? "border-accent1 bg-accent2"
                  : "border-surface3 hover:bg-surface1-hovered",
              )}
            >
              <input
                type="radio"
                name="persona"
                className="sr-only"
                checked={draft.persona === p}
                onChange={() => update({ persona: p })}
              />
              <span className="text-body-2 text-neutral1">{personaCopy(draft.kind, p).label}</span>
              <span className="text-body-4 text-neutral2">{personaCopy(draft.kind, p).line}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        label={CREATE.identity.instructions}
        htmlFor={ids.instructions}
        hint={CREATE.identity.instructionsHint}
      >
        <textarea
          id={ids.instructions}
          className={cn(INPUT, "min-h-24 resize-y")}
          value={draft.instructions}
          maxLength={600}
          onChange={(e) => update({ instructions: e.target.value })}
        />
      </Field>
    </div>
  );
}

const toggled = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...new Set([...list, item])] : list.filter((x) => x !== item);

function InputsStep({ draft, update }: { draft: AgentDraft; update: (patch: Partial<AgentDraft>) => void }) {
  const inputs = draft.inputs;
  const set = (patch: Partial<AgentDraft["inputs"]>) => update({ inputs: { ...inputs, ...patch } });
  const moveId = useId();
  return (
    <div className="flex flex-col gap-6">
      <Field label={CREATE.inputs.assets}>
        <div className="flex flex-wrap gap-2">
          {ASSETS.map((asset) => (
            <Toggle
              key={asset}
              on={inputs.assets.includes(asset)}
              onChange={(on) => set({ assets: toggled(inputs.assets, asset, on) })}
            >
              <AssetLogo asset={asset} className="size-5" />
              {asset}
            </Toggle>
          ))}
        </div>
      </Field>
      <Field label={CREATE.inputs.cadences}>
        <div className="flex flex-wrap gap-2">
          {(["5m", "15m"] as const).map((c) => (
            <Toggle
              key={c}
              on={inputs.cadences.includes(c)}
              onChange={(on) => set({ cadences: toggled(inputs.cadences, c, on) })}
            >
              {CREATE.inputs.cadence[c]}
            </Toggle>
          ))}
        </div>
      </Field>
      <Field label={CREATE.inputs.sources} hint={CREATE.inputs.sourcesHint}>
        <div className="flex flex-wrap gap-2">
          {NEWS_SOURCES.map((s) => (
            <Toggle
              key={s.id}
              on={inputs.sources.includes(s.id)}
              onChange={(on) => set({ sources: toggled(inputs.sources, s.id, on) })}
            >
              {s.name}
            </Toggle>
          ))}
        </div>
      </Field>
      <OwnerFeeds feeds={inputs.feeds ?? []} onChange={(feeds) => set({ feeds })} />
      <Field label={CREATE.inputs.move} htmlFor={moveId} hint={CREATE.inputs.moveHint(inputs.moveBps)}>
        <input
          id={moveId}
          type="range"
          min={5}
          max={200}
          step={5}
          value={inputs.moveBps}
          onChange={(e) => set({ moveBps: Number(e.target.value) })}
          className="w-full accent-[var(--accent1)]"
        />
      </Field>
    </div>
  );
}

/** Its owner's own RSS or Atom feeds: each checked by our server (public https only) before it is added. */
function OwnerFeeds({ feeds, onChange }: { feeds: string[]; onChange: (feeds: string[]) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "checking" } | { kind: "error"; message: string }>({
    kind: "idle",
  });
  const [checked, setChecked] = useState<Record<string, string>>({});
  const add = async () => {
    const url = text.trim();
    if (!url) return;
    if (feeds.length >= 3) return setState({ kind: "error", message: CREATE.inputs.feedMax });
    if (feeds.includes(url)) return setText("");
    setState({ kind: "checking" });
    try {
      const res = await fetch(`/api/agents/feed?url=${encodeURIComponent(url)}`);
      const body = (await res.json()) as {
        error?: string;
        items?: number;
        newest?: { title: string } | null;
      };
      if (!res.ok || body.error) {
        const message =
          CREATE.inputs.feedRefused[body.error ?? ""] ?? CREATE.inputs.feedRefused["feed-unreachable"];
        return setState({ kind: "error", message: message as string });
      }
      setChecked((c) => ({ ...c, [url]: CREATE.inputs.feedOk(body.items ?? 0, body.newest?.title ?? "") }));
      onChange([...feeds, url]);
      setText("");
      setState({ kind: "idle" });
    } catch {
      setState({ kind: "error", message: CREATE.inputs.feedRefused["feed-unreachable"] as string });
    }
  };
  return (
    <Field label={CREATE.inputs.feed} htmlFor={id} hint={CREATE.inputs.feedHint}>
      <div className="flex flex-col gap-2">
        {feeds.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {feeds.map((f) => {
              const host = new URL(f).host;
              return (
                <li
                  key={f}
                  className="flex items-center gap-2 rounded-12 border border-surface3 px-3 py-2 text-body-3"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-neutral1">{host}</span>
                    {checked[f] ? <span className="truncate text-neutral2">{checked[f]}</span> : null}
                  </span>
                  <button
                    type="button"
                    aria-label={CREATE.inputs.feedRemove(host)}
                    onClick={() => onChange(feeds.filter((x) => x !== f))}
                    className="rounded-8 p-1 text-neutral2 hover:bg-surface2 hover:text-neutral1"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="flex gap-2">
          <input
            id={id}
            type="url"
            inputMode="url"
            placeholder={CREATE.inputs.feedPlaceholder}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (state.kind === "error") setState({ kind: "idle" });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void add();
              }
            }}
            className="min-w-0 flex-1 rounded-16 border border-surface3 bg-surface1 px-4 py-3 text-body-2 text-neutral1 outline-none focus:border-accent1"
          />
          <Button
            emphasis="secondary"
            size="medium"
            disabled={!text.trim() || state.kind === "checking"}
            onClick={() => void add()}
          >
            {state.kind === "checking" ? CREATE.inputs.feedChecking : CREATE.inputs.feedAdd}
          </Button>
        </div>
        {state.kind === "error" ? (
          <p role="alert" className="text-body-3 text-critical">
            {state.message}
          </p>
        ) : null}
      </div>
    </Field>
  );
}

function useHouseCap(net: Network): number | null {
  const { board } = useBoard(net, null);
  const view = useLive(net);
  const status = board ? freshStatus(board, view) : null;
  return limitsOf(status)?.perTrade ?? null;
}

/** The two limits its gate keeps (flows/agents.md step 4): ask first above a stake, stop after losses in a row. */
export function AgentSideLimits({
  value,
  onChange,
}: {
  value: { askAboveUsd?: number | null; stopAfterLosses?: number | null };
  onChange: (patch: { askAboveUsd?: number | null; stopAfterLosses?: number | null }) => void;
}) {
  const ids = { ask: useId(), stop: useId() };
  const ask = value.askAboveUsd ?? null;
  const stop = value.stopAfterLosses ?? null;
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        label={CREATE.limits.askAbove}
        htmlFor={ids.ask}
        hint={
          <span className="flex flex-col gap-1">
            <span>{CREATE.limits.askAboveHint}</span>
            <Enforcer who={["gate"]} />
          </span>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Toggle on={ask === null} onChange={() => onChange({ askAboveUsd: null })}>
              {CREATE.limits.off}
            </Toggle>
            <Toggle on={ask !== null} onChange={() => onChange({ askAboveUsd: ask ?? 0.5 })}>
              {CREATE.limits.on}
            </Toggle>
          </div>
          {ask !== null ? (
            <MoneyInput id={ids.ask} value={ask} max={100} onChange={(v) => onChange({ askAboveUsd: v })} />
          ) : null}
        </div>
      </Field>
      <Field
        label={CREATE.limits.stopAfter}
        htmlFor={ids.stop}
        hint={
          <span className="flex flex-col gap-1">
            <span>{CREATE.limits.stopAfterHint}</span>
            <Enforcer who={["gate"]} />
          </span>
        }
      >
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Toggle on={stop === null} onChange={() => onChange({ stopAfterLosses: null })}>
              {CREATE.limits.off}
            </Toggle>
            <Toggle on={stop !== null} onChange={() => onChange({ stopAfterLosses: stop ?? 3 })}>
              {CREATE.limits.on}
            </Toggle>
          </div>
          {stop !== null ? (
            <div className="flex items-center gap-3">
              <input
                id={ids.stop}
                type="number"
                min={1}
                max={50}
                inputMode="numeric"
                className="w-24 rounded-16 border border-surface3 bg-surface1 px-4 py-3 text-body-1 text-neutral1 tabular-nums outline-none focus:border-accent1"
                value={stop}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (Number.isFinite(n) && n >= 1) onChange({ stopAfterLosses: Math.min(n, 50) });
                }}
              />
              <span className="text-body-3 text-neutral2">{CREATE.limits.losses(stop)}</span>
            </div>
          ) : null}
        </div>
      </Field>
    </div>
  );
}

function LimitsStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: (patch: Partial<AgentDraft>) => void;
}) {
  const limits = draft.limits;
  const set = (patch: Partial<AgentDraft["limits"]>) => update({ limits: { ...limits, ...patch } });
  const cap = useHouseCap(net);
  const ids = { trade: useId(), day: useId() };
  const today = utcDay();
  const expiry = limits.expiresDay === 0 ? "never" : limits.expiresDay - today <= 8 ? "week" : "month";
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={CREATE.limits.perTrade}
          htmlFor={ids.trade}
          hint={
            <span className="flex flex-col gap-1">
              <span>{CREATE.limits.perTradeHint}</span>
              <Enforcer who={["contract", "gate"]} />
              {cap !== null ? (
                <span className={limits.perTradeUsd > cap ? "text-warning-ink" : undefined}>
                  {limits.perTradeUsd > cap
                    ? CREATE.limits.overHouse(formatUsd(cap))
                    : CREATE.limits.houseCap(formatUsd(cap))}
                </span>
              ) : null}
            </span>
          }
        >
          <MoneyInput
            id={ids.trade}
            value={limits.perTradeUsd}
            max={100}
            onChange={(v) => set({ perTradeUsd: v })}
          />
        </Field>
        <Field
          label={CREATE.limits.perDay}
          htmlFor={ids.day}
          hint={
            <span className="flex flex-col gap-1">
              <span>{CREATE.limits.perDayHint}</span>
              <Enforcer who={["contract", "gate"]} />
            </span>
          }
        >
          <MoneyInput
            id={ids.day}
            value={limits.perDayUsd}
            max={1000}
            onChange={(v) => set({ perDayUsd: v })}
          />
        </Field>
      </div>
      <AgentSideLimits value={limits} onChange={set} />
      <Field label={CREATE.limits.assets} hint={<Enforcer who={["contract", "gate"]} />}>
        <p className="text-body-2 text-neutral1">
          {draft.inputs.assets.join(", ")} ·{" "}
          {draft.inputs.cadences.map((c) => CREATE.inputs.cadence[c]).join(", ")}
        </p>
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-body-2 text-neutral1">{CREATE.limits.expiry}</legend>
        <div className="flex flex-wrap gap-2">
          {(["never", "week", "month"] as const).map((e) => (
            <Toggle
              key={e}
              on={expiry === e}
              onChange={() => set({ expiresDay: e === "never" ? 0 : today + (e === "week" ? 7 : 30) })}
            >
              {CREATE.limits.expiries[e]}
            </Toggle>
          ))}
        </div>
        <span className="text-body-4 text-neutral2">
          <Enforcer who={["contract"]} />
        </span>
      </fieldset>
    </div>
  );
}

function BudgetStep({
  net,
  draft,
  update,
  ownerId,
}: {
  net: Network;
  draft: AgentDraft;
  update: (patch: Partial<AgentDraft>) => void;
  ownerId: string | null;
}) {
  const id = useId();
  const limit = useSpendingLimit(ownerId as never);
  const nowUsd = limit.data !== undefined ? Number(limit.data) / 1e6 : null;
  const limits = draft.limits;
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={CREATE.budget.total}
        htmlFor={id}
        hint={
          <span className="flex flex-col gap-1">
            <span>{CREATE.budget.totalHint}</span>
            <Enforcer who={["hedera"]} />
          </span>
        }
      >
        <MoneyInput
          id={id}
          value={limits.budgetUsd}
          max={10_000}
          onChange={(v) => update({ limits: { ...limits, budgetUsd: v } })}
        />
      </Field>
      <section aria-label={CREATE.budget.receipt} className="flex flex-col gap-3 rounded-16 bg-surface2 p-4">
        <h3 className="text-body-2 text-neutral1">{CREATE.budget.receipt}</h3>
        <dl className="grid gap-2 text-body-3 sm:grid-cols-[160px_minmax(0,1fr)]">
          <dt className="text-neutral2">{CREATE.budget.spender}</dt>
          <dd className="text-neutral1">{CREATE.budget.spenderValue}</dd>
          <dt className="text-neutral2">{CREATE.budget.token}</dt>
          <dd className="text-neutral1">
            USDC · {formatUsd(limits.budgetUsd)}
            {nowUsd !== null ? (
              <span className="block text-body-4 text-neutral2">
                {CREATE.budget.raises(
                  formatUsd(nowUsd),
                  formatUsd(nowUsd >= limits.budgetUsd ? nowUsd : nowUsd + limits.budgetUsd),
                )}
              </span>
            ) : null}
          </dd>
          <dt className="text-neutral2">{CREATE.budget.limits}</dt>
          <dd className="text-neutral1">
            {formatUsd(limits.perTradeUsd)} a call · {formatUsd(limits.perDayUsd)} a day ·{" "}
            {draft.inputs.assets.join(", ")}
          </dd>
          <dt className="text-neutral2">{CREATE.budget.fees}</dt>
          <dd className="text-neutral1">{CREATE.budget.feesValue(AGENT_FLOAT.startHbar)}</dd>
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <span className="text-body-3 text-success">{CREATE.budget.can}</span>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1">
              {CREATE.budget.canItems.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-body-3 text-critical">{CREATE.budget.never}</span>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1">
              {CREATE.budget.neverItems.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      {net === "mainnet" ? null : null}
    </div>
  );
}

function TestStep({ net, draft, ownerId }: { net: Network; draft: AgentDraft; ownerId: string | null }) {
  const [readId, setReadId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const read = useTestRead(net, readId);
  const run = async () => {
    if (!ownerId) return;
    setStartError(null);
    setStarting(true);
    try {
      const { id } = await startTestRead(net, ownerId, draft);
      setReadId(id);
    } catch (error) {
      setStartError(
        error instanceof AgentRefusal ? (CREATE.errors[error.code] ?? error.code) : CREATE.test.failed,
      );
    } finally {
      setStarting(false);
    }
  };
  const state = read.data?.state;
  const busy = starting || state === "waiting" || state === "running";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-xl flex-col gap-1">
          <p className="text-body-2 text-neutral1">{CREATE.test.title}</p>
          <p className="text-body-3 text-neutral2">{CREATE.test.body}</p>
        </div>
        <Button
          emphasis="secondary"
          size="medium"
          disabled={!ownerId || busy}
          loading={busy}
          onClick={() => void run()}
        >
          {readId ? CREATE.test.again : CREATE.test.run}
        </Button>
      </div>
      {!ownerId ? <p className="text-body-3 text-neutral2">{CREATE.signIn.title}</p> : null}
      {busy ? (
        <p role="status" className="text-body-3 text-neutral2">
          {state === "waiting" ? CREATE.test.waiting : CREATE.test.running}
        </p>
      ) : null}
      {startError || state === "failed" ? (
        <p role="alert" className="rounded-12 bg-critical-secondary p-3 text-body-3 text-critical">
          {startError ?? `${CREATE.test.failed} · ${read.data?.error ?? ""}`}
        </p>
      ) : null}
      {state === "done" && read.data?.result ? (
        (read.data.result as { job?: string }).job === "treasury" ? (
          <TreasuryTestResult
            result={read.data.result as unknown as TreasuryTestRead}
            costUsd={read.data.costUsd}
          />
        ) : (read.data.result as { job?: string }).job === "liquidation_guardian" ? (
          <GuardianTestResult
            result={read.data.result as unknown as GuardianTestRead}
            costUsd={read.data.costUsd}
          />
        ) : "job" in read.data.result ? (
          <JobTestResult result={read.data.result as unknown as JobTestRead} costUsd={read.data.costUsd} />
        ) : (
          <TestResult result={read.data.result} costUsd={read.data.costUsd} />
        )
      ) : null}
    </div>
  );
}

const OUTCOME_TONE = {
  act: "bg-success-secondary text-success",
  hold: "bg-surface3 text-neutral1",
  blocked: "bg-warning-secondary text-warning-ink",
  asked: "bg-accent2 text-accent1-ink",
} as const;

export function TestResult({ result, costUsd }: { result: TestReadResult; costUsd: number | null }) {
  const { verdict, ruling, saw } = result;
  const call = ruling.call;
  return (
    <div className="flex flex-col gap-4 rounded-16 border border-surface3 p-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-body-2 text-neutral1">{CREATE.test.would}</h3>
          <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", OUTCOME_TONE[ruling.outcome])}>
            {CREATE.test.outcome[ruling.outcome]}
          </span>
        </div>
        <p className="text-body-1 text-neutral1">
          {call
            ? CREATE.test.call(
                call.side === "up" ? "Up" : "Down",
                call.asset,
                call.cadence,
                formatUsd(call.stakeUsd),
              )
            : CREATE.test.hold}
        </p>
        <p className="text-body-3 text-neutral2">{verdict.why}</p>
        <p className="text-body-4 text-neutral2">{CREATE.test.chance(Math.round(verdict.chance * 100))}</p>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-body-2 text-neutral1">{CREATE.test.saw}</h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body-3 tabular-nums">
          {saw.assets.map((a) => (
            <li key={a.asset} className="text-neutral1">
              {a.asset} {a.price.toLocaleString("en-US", { maximumFractionDigits: a.price < 1 ? 5 : 2 })}{" "}
              <span className={a.move15mBps >= 0 ? "text-success" : "text-critical"}>
                {(a.move15mBps / 100).toFixed(2)}% 15m
              </span>{" "}
              <span className="text-neutral3">{new Date(a.ms).toISOString().slice(11, 19)} UTC</span>
            </li>
          ))}
        </ul>
        {saw.headlines.length === 0 ? (
          <p className="text-body-3 text-neutral2">{CREATE.test.noHeadlines}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-body-3">
            {saw.headlines.slice(0, 6).map((h) => (
              <li key={h.id} className="flex gap-2">
                <span className="shrink-0 text-neutral2">
                  {NEWS_SOURCES.find((s) => s.id === h.source)?.name ?? h.source}
                </span>
                <a href={h.link} target="_blank" rel="noreferrer" className="text-neutral1 hover:underline">
                  {h.title}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-body-2 text-neutral1">{CREATE.test.checks}</h3>
        <ul className="flex flex-col gap-1 rounded-12 bg-surface2 p-3 text-body-4">
          {ruling.checks.map((c) => (
            <li key={c.name} className="flex flex-wrap justify-between gap-x-3 tabular-nums">
              <span className="text-neutral2">
                {c.name} · {ENFORCER[c.enforcer]}
              </span>
              <span className={c.pass ? "text-neutral1" : "text-critical"}>
                {c.value} <span className="text-neutral2">({c.limit})</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-body-4 text-neutral2">
        {CREATE.test.cost(`$${(costUsd ?? result.usage.costUsd).toFixed(4)}`, result.usage.model)}
      </p>
    </div>
  );
}

function PublishStep({
  net,
  draft,
  update,
  ownerId,
  onBack,
  onPublished,
}: {
  net: Network;
  draft: AgentDraft;
  update: (patch: Partial<AgentDraft>) => void;
  ownerId: string | null;
  onBack?: () => void;
  onPublished: () => void;
}) {
  const router = useRouter();
  const [agentId, setAgentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState(false);
  const ready = useMemo(() => STEPS.every((s) => stepProblem(s, draft) === null), [draft]);
  const publish = async () => {
    if (!ownerId) return;
    setError(null);
    setSending(true);
    try {
      const { id } = await createAgent(net, ownerId, draft);
      setAgentId(id);
      setOpen(true);
      onPublished();
    } catch (e) {
      setError(e instanceof AgentRefusal ? (CREATE.errors[e.code] ?? e.code) : CREATE.publish.failed);
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-body-2 text-neutral1">{CREATE.publish.autonomy}</legend>
        {draft.kind === "treasury" ? <TreasuryAutonomy /> : null}
        <div className={cn("grid gap-2 sm:grid-cols-3", draft.kind === "treasury" && "hidden")}>
          {(["watch", "ask", "auto"] as const).map((a) => {
            const disabled = a === "auto";
            return (
              <label
                key={a}
                className={cn(
                  "flex flex-col gap-1 rounded-16 border p-3",
                  draft.autonomy === a ? "border-accent1 bg-accent2" : "border-surface3",
                  disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-surface1-hovered",
                )}
              >
                <input
                  type="radio"
                  name="autonomy"
                  className="sr-only"
                  disabled={disabled}
                  checked={draft.autonomy === a}
                  onChange={() => update({ autonomy: a })}
                />
                <span className="text-body-2 text-neutral1">{AUTONOMY_COPY[a].label}</span>
                <span className="text-body-4 text-neutral2">
                  {disabled
                    ? CREATE.publish.autoNeeds(AGENT_RULES.autoNeedsDecisions)
                    : AUTONOMY_COPY[a].line}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="text-body-3 text-neutral2">{CREATE.publish.cost}</p>
      {error ? (
        <p role="alert" className="rounded-12 bg-critical-secondary p-3 text-body-3 text-critical">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {onBack ? (
          <Button emphasis="text" size="small" onClick={onBack}>
            {CREATE.back}
          </Button>
        ) : (
          <span />
        )}
        <Button
          variant="branded"
          size="large"
          disabled={!ready || !ownerId || sending}
          loading={sending}
          onClick={() => void publish()}
        >
          {CREATE.publish.button}
        </Button>
      </div>
      {agentId ? (
        <PublishModal
          id={agentId}
          name={draft.name.trim()}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) router.push(`/agents/${agentId}`);
          }}
          onLive={() => {
            notify({
              title: CREATE.publish.live(draft.name.trim()),
              body: CREATE.publish.liveBodies[draft.kind] ?? CREATE.publish.liveBody,
            });
            router.push(`/agents/${agentId}`);
          }}
        />
      ) : null}
    </div>
  );
}

function PublishModal({
  id,
  name,
  open,
  onOpenChange,
  onLive,
}: {
  id: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLive: () => void;
}) {
  const agent = useAgent(id);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={CREATE.publish.reviewTitle(name)}
      description={CREATE.publish.reviewBodies[agent.data?.agent.kind ?? ""] ?? CREATE.publish.reviewBody}
    >
      {agent.data ? (
        <PublishProgress agent={agent.data.agent as AgentView} onLive={onLive} />
      ) : (
        <p className="text-body-3 text-neutral2">{AGENTS.status.publishing(1, 8)}</p>
      )}
    </Modal>
  );
}
