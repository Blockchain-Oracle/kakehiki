"use client";

import { type CancelBy, type EntityId, TREASURY, type TreasuryOwner } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, KeyRound, LoaderCircle, Plus, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { TREASURY_COPY as T } from "@/copy/treasury";
import { PORTFOLIO } from "@/copy/web";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatHbar, toUnits } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { RowsSkeleton } from "@/kit/states";
import { useDeviceSettings } from "@/settings/store";
import { useShell } from "@/shell/shell-state";
import { useAccountSnapshot } from "@/wallet/active-account";
import { checkOwner, listTreasury } from "./api";
import { prepareCreateTreasury } from "./sign";
import { useTreasurySigner } from "./use-signer";

const N = T.new;
const KEEP_HBAR = 1;
const DEFAULT_FUND_HBAR = "1";

type Seat =
  | { id: string; state: "checking" }
  | { id: string; state: "ok"; owner: TreasuryOwner }
  | { id: string; state: "bad"; why: string };

interface Draft {
  step: number;
  name: string;
  /** Others besides you, as typed and checked. */
  others: string[];
  threshold: number;
  cancelBy: CancelBy;
  fund: string;
}

const EMPTY: Draft = {
  step: 0,
  name: "",
  others: [],
  threshold: 2,
  cancelBy: "app",
  fund: DEFAULT_FUND_HBAR,
};
const draftKey = (net: string) => `kakehiki.treasury-draft.${net}`;

/** `/treasury/new`: name, owners (each checked as typed), threshold, cancel key, review → one signature. */
export function CreateTreasury() {
  const { network } = useDeviceSettings();
  const { active, restoring, signer, wallet } = useTreasurySigner(network);
  const { openPanel } = useShell();
  const router = useRouter();
  const queryClient = useQueryClient();
  const snapshot = useAccountSnapshot(active);
  const flow = useMoneyAction({ network, accountId: active?.accountId ?? null, action: "treasury-create" });
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [seats, setSeats] = useState<Record<string, Seat>>({});
  const [you, setYou] = useState<Seat | null>(null);
  const [typed, setTyped] = useState("");
  const [listing, setListing] = useState<"idle" | "busy" | { error: string } | { id: EntityId }>("idle");
  const nameId = useId();
  const ownerId = useId();
  const fundId = useId();

  // The draft lives in this browser until it's created.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(draftKey(network));
      if (saved) setDraft({ ...EMPTY, ...(JSON.parse(saved) as Draft) });
    } catch {}
  }, [network]);
  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey(network), JSON.stringify(draft));
    } catch {}
  }, [draft, network]);

  // Your own seat, and every other owner's, checked against the mirror.
  const me = active?.accountId ?? null;
  useEffect(() => {
    if (!me) return;
    setYou({ id: me, state: "checking" });
    void checkOwner(network, me).then((c) =>
      setYou(
        c.ok
          ? { id: me, state: "ok", owner: c.owner }
          : { id: me, state: "bad", why: N.ownerWhy[c.why] ?? c.why },
      ),
    );
  }, [me, network]);
  useEffect(() => {
    for (const id of draft.others) {
      if (seats[id]) continue;
      setSeats((s) => ({ ...s, [id]: { id, state: "checking" } }));
      void checkOwner(network, id)
        .then((c) =>
          setSeats((s) => ({
            ...s,
            [id]: c.ok
              ? { id, state: "ok", owner: c.owner }
              : { id, state: "bad", why: N.ownerWhy[c.why] ?? c.why },
          })),
        )
        .catch(() => setSeats((s) => ({ ...s, [id]: { id, state: "bad", why: T.page.readFailed } })));
    }
  }, [draft.others, network, seats]);

  if (restoring) return <RowsSkeleton label={N.title} count={4} />;
  if (!active || !signer) {
    return (
      <Shell step={0}>
        <div className="flex flex-col items-start gap-3 rounded-20 border border-surface3 p-6">
          <span className="flex flex-col gap-1">
            <p className="text-subheading-1 text-neutral1">{N.visitor}</p>
            <p className="text-body-3 text-neutral2">{N.visitorBody}</p>
          </span>
          <Button variant="branded" onClick={() => openPanel()}>
            {PORTFOLIO.getStarted}
          </Button>
        </div>
      </Shell>
    );
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const others = draft.others.map((id) => seats[id] ?? ({ id, state: "checking" } as Seat));
  const all = [you, ...others].filter((s): s is Seat => s !== null);
  const owners = all.flatMap((s) => (s.state === "ok" ? [s.owner] : []));
  const n = all.length;
  const threshold = Math.min(Math.max(1, draft.threshold), Math.max(1, n));
  const nameOk = draft.name.trim().length >= TREASURY.nameMin && draft.name.trim().length <= TREASURY.nameMax;
  const ownersOk = n >= TREASURY.minOwners && owners.length === n;
  const fundUnits = toUnits(draft.fund || "0", 8);
  const free = snapshot.data ? Number(snapshot.data.tinybars) / 1e8 - KEEP_HBAR : null;
  const fundOk = fundUnits !== null && (free === null || Number(fundUnits) / 1e8 <= Math.max(0, free));
  const cancelOk = draft.cancelBy === "app" || owners.some((o) => o.accountId === draft.cancelBy);
  const stepOk = [nameOk, ownersOk, true, cancelOk, nameOk && ownersOk && cancelOk && fundOk];

  const addOwner = () => {
    const id = typed.trim();
    if (!/^0\.0\.\d+$/.test(id)) {
      setSeats((s) => ({ ...s, [id || "_"]: { id, state: "bad", why: N.ownerWhy.format as string } }));
      return;
    }
    if (id === me || draft.others.includes(id)) return;
    set({ others: [...draft.others, id], threshold: Math.max(draft.threshold, 2) });
    setTyped("");
  };

  const create = async () => {
    if (!signer.native) return;
    const end = await flow.run(
      {
        action: "treasury-create",
        network,
        account: active,
        token: "HBAR",
        amount: fundUnits ?? 0n,
        to: draft.name.trim(),
        prepare: () =>
          prepareCreateTreasury(signer, {
            owners,
            threshold,
            name: draft.name.trim(),
            initialTinybars: fundUnits ?? 0n,
          }),
      },
      { done: N.done, failed: N.failed, quietDone: true },
    );
    if (end.phase !== "done") return;
    setListing("busy");
    const listed = await listTreasury({
      net: network,
      txId: end.txId,
      name: draft.name.trim(),
      owners: owners.map((o) => o.accountId),
      threshold,
      cancelBy: draft.cancelBy,
    });
    if (!listed.ok) {
      setListing({ error: listed.detail ? `${listed.error} · ${listed.detail}` : listed.error });
      return;
    }
    setListing({ id: listed.accountId });
    sessionStorage.removeItem(draftKey(network));
    void queryClient.invalidateQueries({ queryKey: ["treasuries", network] });
    router.push(`/treasury/${listed.accountId}`);
  };

  const step = draft.step;
  const busy = flow.busy || listing === "busy";

  return (
    <Shell step={step}>
      {!signer.native ? (
        <div className="flex flex-wrap items-center gap-3 rounded-16 bg-warning-secondary px-4 py-3 text-body-3 text-neutral1">
          <CircleAlert className="size-4 shrink-0 text-warning-ink" />
          <span className="min-w-0 flex-1">{N.nativeOnly}</span>
          <Button size="small" emphasis="secondary" onClick={() => openPanel()}>
            {N.nativeFix}
          </Button>
        </div>
      ) : null}

      {step === 0 ? (
        <Field id={nameId} label={N.name} hint={N.nameHint}>
          <div className="flex items-center gap-3">
            <AccountAvatar seed={draft.name.trim() || "treasury"} size={44} />
            <input
              id={nameId}
              value={draft.name}
              maxLength={TREASURY.nameMax}
              placeholder={N.namePlaceholder}
              onChange={(e) => set({ name: e.target.value })}
              className="h-12 min-w-0 flex-1 rounded-16 border border-surface3 bg-surface1 px-4 text-body-1 text-neutral1 outline-none focus:border-accent1"
            />
          </div>
        </Field>
      ) : null}

      {step === 1 ? (
        <Field id={ownerId} label={N.owners} hint={N.ownersHint}>
          <ul className="flex flex-col gap-2">
            {all.map((seat) => (
              <SeatRow
                key={seat.id}
                seat={seat}
                you={seat.id === me}
                onRemove={
                  seat.id === me
                    ? undefined
                    : () => set({ others: draft.others.filter((o) => o !== seat.id) })
                }
              />
            ))}
          </ul>
          {n < TREASURY.maxOwners ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addOwner();
              }}
            >
              <input
                id={ownerId}
                value={typed}
                inputMode="decimal"
                placeholder={N.ownerPlaceholder}
                onChange={(e) => setTyped(e.target.value)}
                className="h-11 min-w-0 flex-1 rounded-16 border border-surface3 bg-surface1 px-4 text-body-2 text-neutral1 tabular-nums outline-none focus:border-accent1"
              />
              <Button type="submit" emphasis="secondary" disabled={!typed.trim()}>
                <Plus className="size-4" /> {N.addOwner}
              </Button>
            </form>
          ) : null}
          {seats[typed.trim() || "_"]?.state === "bad" ? (
            <p className="text-body-3 text-critical">{(seats[typed.trim() || "_"] as { why: string }).why}</p>
          ) : null}
          {n < TREASURY.minOwners ? <p className="text-body-3 text-neutral2">{N.minOwners}</p> : null}
        </Field>
      ) : null}

      {step === 2 ? (
        <Field label={N.threshold} hint={N.thresholdHint}>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">{N.threshold}</legend>
            {Array.from({ length: n }, (_, i) => i + 1).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={threshold === t}
                onClick={() => set({ threshold: t })}
                className={cn(
                  "h-11 rounded-16 border px-4 text-button-2 tabular-nums transition-colors",
                  threshold === t
                    ? "border-accent1 bg-accent2 text-accent1-ink"
                    : "border-surface3 text-neutral1 hover:bg-surface2",
                )}
              >
                {N.thresholdChip(t, n)}
              </button>
            ))}
          </fieldset>
          {threshold === 1 ? (
            <Warn text={N.oneOfWarning} />
          ) : threshold === n ? (
            <Warn text={N.allOfWarning} />
          ) : null}
        </Field>
      ) : null}

      {step === 3 ? (
        <Field label={N.cancel} hint={N.cancelHint}>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{N.cancel}</legend>
            <Choice
              checked={draft.cancelBy === "app"}
              onPick={() => set({ cancelBy: "app" })}
              title={N.cancelApp}
              hint={N.cancelAppHint}
              icon={<ShieldCheck className="size-5 text-accent1-ink" />}
            />
            {owners.map((o) => (
              <Choice
                key={o.accountId}
                checked={draft.cancelBy === o.accountId}
                onPick={() => set({ cancelBy: o.accountId })}
                title={o.accountId === me ? `${o.accountId} · ${N.you}` : o.accountId}
                hint={N.cancelOwnerHint}
                icon={<AccountAvatar seed={o.accountId} size={24} />}
              />
            ))}
          </fieldset>
        </Field>
      ) : null}

      {step === 4 ? (
        <div className="flex flex-col gap-4">
          <Field id={fundId} label={N.fund} hint={N.fundHint}>
            <div className="flex items-center gap-2">
              <input
                id={fundId}
                value={draft.fund}
                inputMode="decimal"
                onChange={(e) => set({ fund: e.target.value })}
                className="h-11 w-40 rounded-16 border border-surface3 bg-surface1 px-4 text-body-2 text-neutral1 tabular-nums outline-none focus:border-accent1"
              />
              <span className="text-body-2 text-neutral2">HBAR</span>
              {free !== null ? (
                <span className="text-body-3 text-neutral2">
                  {T.propose.available(`${formatHbar(BigInt(Math.max(0, Math.floor(free * 1e8))))} HBAR`)}
                </span>
              ) : null}
            </div>
            {!fundOk ? <p className="text-body-3 text-critical">{T.propose.errors.tooMuch}</p> : null}
          </Field>
          <section className="flex flex-col gap-3 rounded-20 bg-surface2 p-5">
            <h2 className="text-subheading-2 text-neutral1">{N.review}</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-3">
              <dt className="text-neutral2">{N.reviewRows.name}</dt>
              <dd className="text-neutral1">{draft.name.trim()}</dd>
              <dt className="text-neutral2">{N.reviewRows.owners}</dt>
              <dd className="text-neutral1 tabular-nums">{owners.map((o) => o.accountId).join(", ")}</dd>
              <dt className="text-neutral2">{N.reviewRows.threshold}</dt>
              <dd className="text-neutral1">{N.thresholdChip(threshold, n)}</dd>
              <dt className="text-neutral2">{N.reviewRows.cancel}</dt>
              <dd className="text-neutral1">{draft.cancelBy === "app" ? N.cancelApp : draft.cancelBy}</dd>
              <dt className="text-neutral2">{N.reviewRows.fund}</dt>
              <dd className="text-neutral1 tabular-nums">{draft.fund || "0"} HBAR</dd>
            </dl>
            <p className="flex items-center gap-2 text-body-3 text-neutral1">
              <KeyRound className="size-4 text-neutral2" /> {N.reviewLine(threshold, n)}
            </p>
          </section>
          <FlowStatus phase={flow.phase} wallet={wallet} onRetry={() => void create()} />
          {listing === "busy" ? (
            <p className="flex items-center gap-2 text-body-3 text-neutral2">
              <LoaderCircle className="size-4 animate-spin" /> {N.listing}
            </p>
          ) : typeof listing === "object" && "error" in listing ? (
            <p className="text-body-3 text-critical">{N.listFailed(listing.error)}</p>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 pt-2">
        {step > 0 ? (
          <Button emphasis="secondary" disabled={busy} onClick={() => set({ step: step - 1 })}>
            {N.back}
          </Button>
        ) : (
          <Link href="/treasury" className="text-body-2 text-neutral2 hover:text-neutral1">
            {N.back}
          </Link>
        )}
        {step < 4 ? (
          <Button variant="branded" disabled={!stepOk[step]} onClick={() => set({ step: step + 1 })}>
            {N.next}
          </Button>
        ) : (
          <Button
            variant="branded"
            loading={busy}
            disabled={!stepOk[4] || !signer.native}
            onClick={() => void create()}
          >
            {N.sign}
          </Button>
        )}
      </div>
    </Shell>
  );
}

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link href="/treasury" className="text-body-3 text-neutral2 hover:text-neutral1">
          {T.title}
        </Link>
        <h1 className="text-heading-2 text-neutral1">{N.title}</h1>
        <ol className="flex flex-wrap gap-x-4 gap-y-1 text-body-3">
          {N.steps.map((label, i) => (
            <li
              key={label}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5",
                i === step ? "text-neutral1" : i < step ? "text-success" : "text-neutral2",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full text-button-4",
                  i === step ? "bg-accent1 text-white" : i < step ? "bg-success-secondary" : "bg-surface3",
                )}
              >
                {i < step ? <Check className="size-3" /> : i + 1}
              </span>
              {label}
            </li>
          ))}
        </ol>
      </header>
      {children}
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="text-subheading-2 text-neutral1">
          {label}
        </label>
        {hint ? <p className="text-body-3 text-neutral2">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function Warn({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 rounded-12 bg-warning-secondary px-3 py-2 text-body-3 text-neutral1">
      <CircleAlert className="size-4 shrink-0 text-warning-ink" /> {text}
    </p>
  );
}

function SeatRow({ seat, you, onRemove }: { seat: Seat; you: boolean; onRemove?: () => void }) {
  return (
    <li className="flex items-center gap-3 rounded-16 border border-surface3 px-3 py-2.5">
      <AccountAvatar seed={seat.id} size={32} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body-2 text-neutral1 tabular-nums">
          {seat.id}
          {you ? <span className="text-neutral2"> · {N.you}</span> : null}
        </span>
        <span
          className={cn(
            "flex items-center gap-1 text-body-4",
            seat.state === "ok" ? "text-success" : seat.state === "bad" ? "text-critical" : "text-neutral2",
          )}
        >
          {seat.state === "checking" ? (
            <>
              <LoaderCircle className="size-3 animate-spin" /> {N.checking}
            </>
          ) : seat.state === "ok" ? (
            <>
              <Check className="size-3" /> {N.ownerOk(seat.owner.keyType)}
            </>
          ) : (
            seat.why
          )}
        </span>
      </span>
      {onRemove ? (
        <button
          type="button"
          aria-label={`${N.remove} ${seat.id}`}
          onClick={onRemove}
          className="rounded-full p-1.5 text-neutral2 hover:bg-surface2 hover:text-neutral1"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </li>
  );
}

function Choice({
  checked,
  onPick,
  title,
  hint,
  icon,
}: {
  checked: boolean;
  onPick: () => void;
  title: string;
  hint: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onPick}
      className={cn(
        "flex items-center gap-3 rounded-16 border px-4 py-3 text-left transition-colors",
        checked ? "border-accent1 bg-accent2" : "border-surface3 hover:bg-surface2",
      )}
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body-2 text-neutral1 tabular-nums">{title}</span>
        <span className="text-body-4 text-neutral2">{hint}</span>
      </span>
      {checked ? <Check className="size-4 text-accent1-ink" /> : null}
    </button>
  );
}
