"use client";

import {
  type EntityId,
  NETWORK_CONFIG,
  type ProposalMove,
  TREASURY,
  type TreasuryOwner,
} from "@kakehiki/core";
import { swapMinOut } from "@kakehiki/hedera/treasury-moves";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, LoaderCircle, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { TREASURY_COPY as T } from "@/copy/treasury";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatHbar, formatUsdc, toUnits } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Modal } from "@/kit/sheet";
import type { Signer } from "@/wallet/account-actions";
import { readUsdcAllowance } from "@/wallet/mirror";
import { checkOwner, listProposal, type TreasuryView } from "./api";
import { FMT, moveLine } from "./model";
import { preparePropose } from "./sign";

const M = T.propose;
type Kind = keyof typeof M.kinds;
const KINDS = Object.keys(M.kinds) as Kind[];

type Built =
  | { move: Exclude<ProposalMove, { kind: "unknown" }>; newOwners: TreasuryOwner[] }
  | { error: string };

/** Propose a move by hand: a send, a swap either way (min out fixed from Chainlink less 1%), or an owner change. */
export function ProposeModal({
  view,
  signer,
  onClose,
}: {
  view: TreasuryView;
  signer: Signer;
  onClose: () => void;
}) {
  const network = view.net;
  const queryClient = useQueryClient();
  const flow = useMoneyAction({ network, accountId: signer.account.accountId, action: "treasury-propose" });
  const [kind, setKind] = useState<Kind>("hbar");
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const [expiry, setExpiry] = useState<number>(TREASURY.expiry.defaultS);
  const [owners, setOwners] = useState<TreasuryOwner[]>(view.owners);
  const [threshold, setThreshold] = useState(view.threshold);
  const [typed, setTyped] = useState("");
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [listing, setListing] = useState<"idle" | "busy" | "done" | { error: string }>("idle");
  const amountId = useId();
  const toId = useId();
  const config = NETWORK_CONFIG[network];
  const router = config.saucerswap.v2SwapRouter;
  const allowance = useQuery({
    queryKey: ["treasury-allowance", network, view.accountId],
    queryFn: () => readUsdcAllowance(network, view.accountId, router),
    enabled: kind === "swap-usdc",
  });

  const you = signer.account.accountId as EntityId;
  const proposer = view.owners.find((o) => o.accountId === you);
  const tinybars = BigInt(view.balances.tinybars);
  const usdcUnits = BigInt(view.balances.usdcUnits ?? "0");
  const keep = BigInt(TREASURY.keepHbar * 1e8);
  const spendableHbar = tinybars > keep ? tinybars - keep : 0n;
  const price = view.balances.usdPerHbar;
  const expiresAtS = Math.floor(Date.now() / 1000) + expiry;

  const build = (): Built => {
    if (kind === "owners") {
      if (owners.length < TREASURY.minOwners) return { error: T.new.minOwners };
      const same =
        threshold === view.threshold &&
        owners.length === view.owners.length &&
        owners.every((o) => view.owners.some((c) => c.accountId === o.accountId));
      if (same) return { error: M.errors.same };
      return {
        move: {
          kind: "owners",
          keys: owners.map((o) => o.key),
          threshold: Math.min(threshold, owners.length),
        },
        newOwners: owners.filter((o) => !view.owners.some((c) => c.accountId === o.accountId)),
      };
    }
    const hbarIn = kind === "hbar" || kind === "swap-hbar";
    const units = toUnits(amount, hbarIn ? 8 : 6);
    if (!units || units <= 0n) return { error: M.errors.amount };
    if (units > (hbarIn ? spendableHbar : usdcUnits)) return { error: M.errors.tooMuch };
    if (kind === "hbar" || kind === "usdc") {
      if (!/^0\.0\.\d+$/.test(to.trim())) return { error: M.errors.to };
      if (to.trim() === view.accountId) return { error: M.errors.self };
      const dest = to.trim() as EntityId;
      return kind === "hbar"
        ? { move: { kind: "hbar", to: dest, tinybars: units.toString() }, newOwners: [] }
        : { move: { kind: "usdc", to: dest, units: units.toString() }, newOwners: [] };
    }
    if (price === null) return { error: M.errors.noPrice };
    const from = kind === "swap-hbar" ? "HBAR" : "USDC";
    // Selling USDC needs the treasury's allowance to the router first: that is proposed on its own.
    if (from === "USDC" && (allowance.data ?? 0n) < units) {
      const cap = BigInt(Math.max(TREASURY.defaultAllowanceUsd * 1e6, Number(units)));
      return { move: { kind: "allowance", spender: router, units: cap.toString() }, newOwners: [] };
    }
    return {
      move: {
        kind: "swap",
        from,
        amountIn: units.toString(),
        minOut: swapMinOut(from, units, price).toString(),
        deadlineS: expiresAtS,
      },
      newOwners: [],
    };
  };

  const built = build();
  const ready = "move" in built;
  const fee =
    ready && built.move.kind === "swap" ? TREASURY.fees.scheduleCallHbar : TREASURY.fees.scheduleHbar;
  const more = Math.max(0, view.threshold - 1);
  const busy = flow.busy || listing === "busy";

  const addOwner = async () => {
    const id = typed.trim();
    setOwnerError(null);
    if (!/^0\.0\.\d+$/.test(id)) return setOwnerError(T.new.ownerWhy.format as string);
    if (owners.some((o) => o.accountId === id)) return setOwnerError(T.new.ownerWhy.duplicate as string);
    setChecking(true);
    const c = await checkOwner(network, id).catch(() => null);
    setChecking(false);
    if (!c) return setOwnerError(T.page.readFailed);
    if (!c.ok) return setOwnerError(T.new.ownerWhy[c.why] ?? c.why);
    setOwners((o) => [...o, c.owner]);
    setTyped("");
  };

  const propose = async () => {
    if (!ready || !proposer) return;
    const { move, newOwners } = built;
    const line = moveLine(move);
    const end = await flow.run(
      {
        action: "treasury-propose",
        network,
        account: signer.account,
        to: view.name,
        ...(move.kind === "hbar" ? { token: "HBAR", amount: BigInt(move.tinybars) } : {}),
        ...(move.kind === "usdc" ? { token: "USDC", amount: BigInt(move.units) } : {}),
        prepare: () =>
          preparePropose(signer, {
            treasury: view.accountId,
            move,
            owners: [...view.owners, ...newOwners],
            proposer,
            cancelBy: view.cancelBy,
            expiresAtS,
            memo: `Kakehiki · ${line}`,
          }),
      },
      { done: M.done, failed: M.failed, quietDone: true },
    );
    if (end.phase !== "done") return;
    setListing("busy");
    const listed = await listProposal(
      network,
      view.accountId,
      end.txId,
      newOwners.map((o) => o.accountId),
    );
    if (!listed.ok) {
      setListing({ error: listed.detail ? `${listed.error} · ${listed.detail}` : listed.error });
      return;
    }
    setListing("done");
    await queryClient.invalidateQueries({ queryKey: ["treasury", network, view.accountId] });
    onClose();
  };

  const swapNote = (() => {
    if (!ready || price === null) return null;
    if (built.move.kind === "allowance") return M.allowanceFirst(formatUsdc(BigInt(built.move.units)));
    if (built.move.kind !== "swap") return null;
    return M.price(FMT.price(price));
  })();

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={M.title}
    >
      <div className="flex flex-col gap-4">
        <div role="tablist" aria-label={M.title} className="flex flex-wrap gap-1.5">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              disabled={busy}
              onClick={() => setKind(k)}
              className={cn(
                "h-9 rounded-12 px-3 text-button-3 transition-colors",
                kind === k
                  ? "bg-accent2 text-accent1-ink"
                  : "text-neutral2 hover:bg-surface2 hover:text-neutral1",
              )}
            >
              {M.kinds[k]}
            </button>
          ))}
        </div>

        {kind === "owners" ? (
          <div className="flex flex-col gap-3">
            <span className="text-subheading-2 text-neutral1">{M.newOwners}</span>
            <ul className="flex flex-col gap-2">
              {owners.map((o) => (
                <li
                  key={o.accountId}
                  className="flex items-center gap-3 rounded-16 border border-surface3 px-3 py-2"
                >
                  <AccountAvatar seed={o.accountId} size={28} />
                  <span className="flex-1 text-body-2 text-neutral1 tabular-nums">
                    {o.accountId}
                    {!view.owners.some((c) => c.accountId === o.accountId) ? (
                      <span className="text-success"> · new</span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    aria-label={`${T.new.remove} ${o.accountId}`}
                    onClick={() => setOwners((all) => all.filter((x) => x.accountId !== o.accountId))}
                    className="rounded-full p-1.5 text-neutral2 hover:bg-surface2 hover:text-neutral1"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            {owners.length < TREASURY.maxOwners ? (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addOwner();
                }}
              >
                <input
                  aria-label={M.addOwner}
                  value={typed}
                  placeholder={T.new.ownerPlaceholder}
                  onChange={(e) => setTyped(e.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-12 border border-surface3 bg-surface1 px-3 text-body-2 tabular-nums outline-none focus:border-accent1"
                />
                <Button type="submit" size="small" emphasis="secondary" loading={checking}>
                  <Plus className="size-4" /> {M.addOwner}
                </Button>
              </form>
            ) : null}
            {ownerError ? <p className="text-body-3 text-critical">{ownerError}</p> : null}
            <span className="text-subheading-2 text-neutral1">{M.newThreshold}</span>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: owners.length }, (_, i) => i + 1).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={threshold === t}
                  onClick={() => setThreshold(t)}
                  className={cn(
                    "h-9 rounded-12 border px-3 text-button-3 tabular-nums",
                    threshold === t
                      ? "border-accent1 bg-accent2 text-accent1-ink"
                      : "border-surface3 text-neutral1",
                  )}
                >
                  {T.new.thresholdChip(t, owners.length)}
                </button>
              ))}
            </div>
            <p className="text-body-4 text-neutral2">{M.ownersNote}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {kind === "hbar" || kind === "usdc" ? (
              <label htmlFor={toId} className="flex flex-col gap-1.5">
                <span className="text-body-3 text-neutral2">{M.to}</span>
                <input
                  id={toId}
                  value={to}
                  placeholder={M.toPlaceholder}
                  onChange={(e) => setTo(e.target.value)}
                  disabled={busy}
                  className="h-11 rounded-12 border border-surface3 bg-surface1 px-3 text-body-2 tabular-nums outline-none focus:border-accent1"
                />
              </label>
            ) : null}
            <label htmlFor={amountId} className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between text-body-3 text-neutral2">
                {M.amount}
                <button
                  type="button"
                  className="text-accent1-ink hover:underline"
                  onClick={() =>
                    setAmount(
                      kind === "hbar" || kind === "swap-hbar"
                        ? formatHbar(spendableHbar).replace(/,/g, "")
                        : formatUsdc(usdcUnits).replace(/,/g, ""),
                    )
                  }
                >
                  {M.max}
                </button>
              </span>
              <span className="flex items-center gap-2 rounded-12 border border-surface3 px-3 focus-within:border-accent1">
                <input
                  id={amountId}
                  value={amount}
                  inputMode="decimal"
                  placeholder="0"
                  disabled={busy}
                  onChange={(e) => setAmount(e.target.value)}
                  className="h-11 min-w-0 flex-1 bg-transparent text-body-1 tabular-nums outline-none"
                />
                <span className="text-body-2 text-neutral2">
                  {kind === "hbar" || kind === "swap-hbar" ? "HBAR" : "USDC"}
                </span>
              </span>
              <span className="text-body-4 text-neutral2">
                {kind === "hbar" || kind === "swap-hbar"
                  ? `${M.available(`${formatHbar(tinybars)} HBAR`)} · ${M.keepHbar(TREASURY.keepHbar)}`
                  : M.available(`${formatUsdc(usdcUnits)} USDC`)}
              </span>
            </label>
            {ready && built.move.kind === "swap" ? (
              <div className="flex items-center justify-between rounded-12 bg-surface2 px-3 py-2 text-body-3">
                <span className="text-neutral2">{M.minOut}</span>
                <span className="text-neutral1 tabular-nums">
                  {built.move.from === "HBAR"
                    ? `${formatUsdc(BigInt(built.move.minOut))} USDC`
                    : `${formatHbar(BigInt(built.move.minOut))} HBAR`}
                </span>
              </div>
            ) : null}
            {swapNote ? <p className="text-body-4 text-neutral2">{swapNote}</p> : null}
            {kind === "swap-usdc" && allowance.isPending ? (
              <p className="flex items-center gap-2 text-body-4 text-neutral2">
                <LoaderCircle className="size-3 animate-spin" />
              </p>
            ) : null}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-body-3 text-neutral2">{M.expiry}</span>
          <div className="flex flex-wrap gap-1.5">
            {M.expiries.map((e) => (
              <button
                key={e.seconds}
                type="button"
                aria-pressed={expiry === e.seconds}
                onClick={() => setExpiry(e.seconds)}
                className={cn(
                  "h-8 rounded-12 border px-3 text-button-4",
                  expiry === e.seconds
                    ? "border-accent1 bg-accent2 text-accent1-ink"
                    : "border-surface3 text-neutral1",
                )}
              >
                {e.label}
              </button>
            ))}
          </div>
        </div>

        <section className="flex flex-col gap-2 rounded-16 bg-surface2 p-4 text-body-3">
          <span className="text-subheading-2 text-neutral1">{M.review}</span>
          {ready ? (
            <>
              <span className="text-body-2 text-neutral1">{moveLine(built.move)}</span>
              <span className="text-neutral2">{M.fee(fee)}</span>
              <span className="flex items-center gap-1.5 text-neutral1">
                <Check className="size-4 text-success" /> {M.youSign(more)}
              </span>
            </>
          ) : (
            <span className="flex items-center gap-1.5 text-neutral2">
              <CircleAlert className="size-4" /> {built.error}
            </span>
          )}
        </section>

        <FlowStatus
          phase={flow.phase}
          wallet={signer.account.source === "test" ? null : signer.account.wallet.name}
        />
        {listing === "busy" ? (
          <p className="flex items-center gap-2 text-body-3 text-neutral2">
            <LoaderCircle className="size-4 animate-spin" /> {M.listing}
          </p>
        ) : typeof listing === "object" ? (
          <p className="text-body-3 text-critical">{T.new.listFailed(listing.error)}</p>
        ) : null}

        <Button
          variant="branded"
          fill
          loading={busy}
          disabled={!ready || !proposer}
          onClick={() => void propose()}
        >
          {M.sign}
        </Button>
      </div>
    </Modal>
  );
}
