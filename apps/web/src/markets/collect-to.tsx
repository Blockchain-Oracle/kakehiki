"use client";

import { type EntityId, entityIdToEvmAddress } from "@kakehiki/core";
import { useState } from "react";
import type { Hex } from "viem";
import { CALLS, REVIEW } from "@/copy/web";
import { Button } from "@/kit/button";
import { Modal } from "@/kit/sheet";
import { formatUsdc } from "./format";

const ACCOUNT_ID = /^0\.0\.(\d{1,12})$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;

/** The address the vault pays: an EVM address as given, or an account ID's long-zero form (HTS credits that account). */
export function payeeOf(text: string): { to: Hex; label: string } | null {
  const value = text.trim();
  if (ACCOUNT_ID.test(value)) return { to: entityIdToEvmAddress(value as EntityId), label: value };
  if (EVM.test(value))
    return { to: value.toLowerCase() as Hex, label: `${value.slice(0, 6)}…${value.slice(-4)}` };
  return null;
}

/**
 * Collect to another address (D31, D41): a payment the vault kept because your account didn't take USDC (not
 * associated, or frozen) goes to an account you name. The vault's `claim` reverts if that account can't take it
 * either, so the dry run says so before any wallet is asked; nothing moves until the transfer succeeds.
 */
export function CollectTo({
  owed,
  busy,
  onClose,
  onCollect,
}: {
  owed: bigint | null;
  busy: boolean;
  onClose: () => void;
  onCollect: (to: Hex, label: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const payee = payeeOf(text);
  const invalid = touched && text.trim() !== "" && payee === null;

  return (
    <Modal
      open={owed !== null}
      onOpenChange={(open) => {
        if (open) return;
        setText("");
        setTouched(false);
        onClose();
      }}
      title={CALLS.to.title}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setTouched(true);
          if (!payee || owed === null) return;
          if (await onCollect(payee.to, payee.label)) {
            setText("");
            setTouched(false);
            onClose();
          }
        }}
      >
        <p className="text-body-2 text-neutral2">{CALLS.to.body(formatUsdc(owed ?? BigInt(0)))}</p>
        <label className="flex flex-col gap-1.5">
          <span className="text-body-3 text-neutral2">{CALLS.to.label}</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder={CALLS.to.placeholder}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={invalid}
            aria-describedby={invalid ? "collect-to-error" : undefined}
            className="h-12 rounded-16 border border-surface3 bg-surface2 px-4 font-mono text-body-2 text-neutral1 outline-none placeholder:text-neutral3 focus:border-accent1"
          />
          {invalid ? (
            <span id="collect-to-error" role="alert" className="text-body-3 text-critical">
              {CALLS.to.invalid}
            </span>
          ) : null}
        </label>
        <Button type="submit" variant="branded" size="large" fill loading={busy} disabled={busy || !payee}>
          {busy ? REVIEW.checking : CALLS.to.button(formatUsdc(owed ?? BigInt(0)))}
        </Button>
      </form>
    </Modal>
  );
}
