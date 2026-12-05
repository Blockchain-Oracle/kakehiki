"use client";

import { condition, TEST_ACCOUNT, TEST_FAUCETS } from "@kakehiki/core";
import { Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { ACCOUNT, TEST_ACCOUNT_COPY } from "@/copy/web";
import { formatHbar, formatUsdc } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { LOGO_DATA } from "@/kit/logo-data";
import { Modal } from "@/kit/sheet";
import { TokenLogo } from "@/kit/token-logo";
import { markFresh, setActiveSource, useAccountSnapshot } from "@/wallet/active-account";
import { hashscanTx } from "@/wallet/sign";
import {
  acknowledgeFunded,
  createTestAccount,
  type StepState,
  type TestStepId,
  testAccountStore,
} from "@/wallet/test-account";
import { TEST_WALLET } from "@/wallet/wallets";
import { useShell } from "../shell-state";
import { LegalLine } from "./legal-line";

/** How long "You're funded" stays before the modal closes by itself. */
const FUNDED_MS = 8_000;
const STEPS: readonly TestStepId[] = ["key", "account", "funds"];

/**
 * The test account, in one modal that never closes between its steps (Testnet only, D6): the offer, then "Making your
 * key in this browser" → "Creating your Hedera account" → "Adding test HBAR and USDC", each ticking with its HashScan
 * link, then "You're funded" for eight seconds. A refusal names its reason and offers a wallet instead.
 */
export function TestAccountModal() {
  const { testAccountOpen, setTestAccountOpen, openPanel, resume, clearResume } = useShell();
  const router = useRouter();
  const state = useSyncExternalStore(
    testAccountStore.subscribe,
    testAccountStore.getSnapshot,
    testAccountStore.getServerSnapshot,
  );
  const funded = state.status === "ready" && state.justFunded;

  // Closing the funded card goes on with what the person came to do (the ticket's call), when there was something.
  const carryOn = useCallback(() => {
    acknowledgeFunded();
    setTestAccountOpen(false);
    if (!resume) return false;
    resume.run();
    clearResume();
    return true;
  }, [resume, clearResume, setTestAccountOpen]);

  // The account it just made becomes the one the app acts as.
  useEffect(() => {
    if (!funded) return;
    setActiveSource("test");
    markFresh("test");
    const timer = window.setTimeout(carryOn, FUNDED_MS);
    return () => window.clearTimeout(timer);
  }, [funded, carryOn]);

  const close = (open: boolean) => {
    if (open) return;
    // Dismissed: the page stays as it was, and nothing goes on by itself.
    if (funded) acknowledgeFunded();
    clearResume();
    setTestAccountOpen(false);
  };
  const toWallet = () => {
    setTestAccountOpen(false);
    openPanel("main", resume ?? undefined);
  };

  const title = funded
    ? TEST_ACCOUNT_COPY.fundedTitle
    : state.status === "creating"
      ? TEST_ACCOUNT_COPY.creatingTitle
      : state.status === "failed"
        ? TEST_ACCOUNT_COPY.failedTitle
        : state.status === "refused" && state.condition
          ? TEST_ACCOUNT_COPY.refusedTitles[state.condition]
          : TEST_ACCOUNT_COPY.offerTitle;

  return (
    <Modal open={testAccountOpen} onOpenChange={close} title={title}>
      {funded ? (
        <Funded
          usdcMissing={state.usdcMissing}
          next={resume?.label ?? TEST_ACCOUNT_COPY.callFirst}
          onNext={() => {
            if (!carryOn()) router.push("/");
          }}
        />
      ) : state.status === "creating" || state.status === "failed" ? (
        <div>
          <ol className="flex flex-col gap-1">
            {STEPS.map((id) => (
              <Step key={id} id={id} state={state.steps[id].state} txId={state.steps[id].txId ?? null} />
            ))}
          </ol>
          {state.status === "failed" ? (
            <>
              <p role="alert" className="pt-3 text-body-3 text-critical">
                {state.error}
              </p>
              <div className="mt-4 flex gap-2">
                <Button emphasis="secondary" fill onClick={toWallet}>
                  {TEST_ACCOUNT_COPY.connectInstead}
                </Button>
                <Button variant="branded" fill onClick={() => void createTestAccount()}>
                  {TEST_ACCOUNT_COPY.retry}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : state.status === "refused" && state.condition ? (
        <div>
          <p className="text-body-2 text-neutral1">{condition(state.condition, "testnet").copy}</p>
          <Button variant="branded" fill className="mt-4" onClick={toWallet}>
            {condition(state.condition, "testnet").fixCopy}
          </Button>
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-2 gap-2">
            <Grant amount={TEST_ACCOUNT.grant.hbar} symbol="HBAR" />
            <Grant amount={TEST_ACCOUNT.grant.usdc} symbol="USDC" />
          </div>
          <p className="pt-3 text-body-3 text-neutral2">{TEST_ACCOUNT_COPY.offerLine}</p>
          <div className="mt-5 flex gap-2">
            <Button emphasis="secondary" fill onClick={toWallet}>
              {TEST_ACCOUNT_COPY.connectInstead}
            </Button>
            <Button
              variant="branded"
              fill
              loading={state.status === "checking"}
              onClick={() => void createTestAccount()}
            >
              {TEST_ACCOUNT_COPY.create}
            </Button>
          </div>
          <p className="pt-3 text-center text-body-4 text-neutral2">
            <LegalLine template={TEST_ACCOUNT_COPY.legal} />
          </p>
        </div>
      )}
    </Modal>
  );
}

/** One token the test account starts with: its logo and the amount, the way a balance row shows it. */
function Grant({ amount, symbol }: { amount: number; symbol: string }) {
  return (
    <div className="flex items-center gap-3 rounded-16 bg-surface2 p-3">
      <TokenLogo symbol={symbol} className="size-8" />
      <span className="text-body-2 text-neutral1 tabular-nums">
        {TEST_ACCOUNT_COPY.grant(amount, symbol)}
      </span>
    </div>
  );
}

function Step({ id, state, txId }: { id: TestStepId; state: StepState; txId: string | null }) {
  return (
    <li className="flex min-h-12 items-center gap-3">
      <span
        aria-hidden
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full border [&_svg]:size-3.5",
          state === "done" && "border-transparent bg-success text-white",
          state === "failed" && "border-transparent bg-critical text-white",
          state === "active" && "border-accent1",
          state === "waiting" && "border-surface3",
        )}
      >
        {state === "done" ? <Check strokeWidth={3} /> : null}
        {state === "failed" ? <X strokeWidth={3} /> : null}
        {state === "active" ? (
          <span className="size-3.5 animate-spin rounded-full border-2 border-accent1 border-r-transparent" />
        ) : null}
      </span>
      <span className={cn("flex-1 text-body-2", state === "waiting" ? "text-neutral2" : "text-neutral1")}>
        {TEST_ACCOUNT_COPY.steps[id]}
      </span>
      {txId ? (
        <HashscanLink href={hashscanTx("testnet", txId)} quiet className="rounded-8 px-1.5 py-1 text-body-4">
          HashScan
        </HashscanLink>
      ) : null}
    </li>
  );
}

/** "You're funded": the new account, what it holds, and the way on: back to the call it was made for, or a first round. */
function Funded({ usdcMissing, next, onNext }: { usdcMissing: boolean; next: string; onNext: () => void }) {
  const state = testAccountStore.getSnapshot();
  const snapshot = useAccountSnapshot(
    state.accountId
      ? {
          key: "test",
          source: "test",
          wallet: TEST_WALLET,
          accountId: state.accountId,
          evmAddress: state.evmAddress,
          walletNetwork: "testnet",
        }
      : null,
  );
  return (
    <div>
      <div className="rounded-16 bg-surface2 p-4">
        <p className="text-body-3 text-neutral2">{ACCOUNT.testBadge}</p>
        <p className="text-heading-3 text-neutral1">{state.accountId}</p>
        <div className="mt-3 flex gap-4">
          <Amount
            logo={LOGO_DATA.hbar}
            text={snapshot.data ? `${formatHbar(snapshot.data.tinybars)} HBAR` : null}
            invert
          />
          <Amount
            logo={LOGO_DATA.usdc}
            text={snapshot.data?.usdc != null ? `${formatUsdc(snapshot.data.usdc)} USDC` : null}
          />
        </div>
      </div>
      {usdcMissing ? (
        <p className="pt-3 text-body-3 text-neutral2">
          {TEST_ACCOUNT_COPY.usdcMissing}{" "}
          <a href={TEST_FAUCETS.usdc} target="_blank" rel="noopener" className="text-accent1-ink">
            {TEST_ACCOUNT_COPY.circleFaucet}
          </a>
        </p>
      ) : null}
      <Button variant="branded" fill className="mt-4" onClick={onNext}>
        {next}
      </Button>
    </div>
  );
}

function Amount({ logo, text, invert = false }: { logo: string; text: string | null; invert?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      {/* biome-ignore lint/performance/noImgElement: small static token logos */}
      <img
        src={logo}
        alt=""
        width={24}
        height={24}
        className={cn("size-6 rounded-full", invert && "dark:invert")}
      />
      {text ? (
        <span className="text-body-2 text-neutral1 tabular-nums">{text}</span>
      ) : (
        <span aria-hidden className="h-5 w-16 animate-pulse rounded-8 bg-surface3" />
      )}
    </span>
  );
}
