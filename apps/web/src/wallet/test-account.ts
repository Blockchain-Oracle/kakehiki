/**
 * The test account (Testnet only, D6; flows/money.md §2): a Hedera account whose key is made and kept in this
 * browser, funded by our funder. Three steps, each ticking with its transaction:
 * 1. "Making your key in this browser": an ECDSA key, stored in IndexedDB; only its public half is ever sent;
 * 2. "Creating your Hedera account": the funder sends the HBAR grant to the key's EVM address, which makes it;
 * 3. "Adding test HBAR and USDC": this key associates USDC (its first signature, which also completes the account),
 *    then the funder sends the USDC grant.
 * Closing the tab at any point and coming back resumes where it stopped, with the same key and the same account.
 */
import { type ConditionId, type EntityId, NETWORK_CONFIG, TEST_ACCOUNT } from "@kakehiki/core";
import { outcomeOf } from "@kakehiki/hedera/outcome";
import type { Hex } from "viem";
import { browserId } from "./browser-id";
import { idbDelete, idbGet, idbSet } from "./idb";
import type { TestAccountAnswer, TestAccountView } from "./test-account-api";

const NET = "testnet" as const;
const KEY_SLOT = "test-account:testnet";
const JUDGE = "kakehiki.judge";
/** Set when someone logs out of the test account; "Use a test account" brings the same one back. */
const SIGNED_OUT = "kakehiki.test.signed-out";
const POLL_MS = 1_000;

/** What IndexedDB keeps. The private key stays here; Export key is the only way it is shown. */
interface StoredKey {
  privateKey: string;
  publicKey: string;
  evmAddress: Hex;
  /** Written before the association is sent, so a reopened tab checks it instead of signing twice. */
  associateTxId?: string;
  createdAt: number;
}

export type TestStepId = "key" | "account" | "funds";
/** Why a new test account can't be made; none of these carries values. */
export type RefusalId = "test-funds-out" | "test-account-limit" | "test-account-ip-limit";
const REFUSALS: readonly string[] = ["test-funds-out", "test-account-limit", "test-account-ip-limit"];
function refusal(id: ConditionId | undefined): RefusalId {
  return id && REFUSALS.includes(id) ? (id as RefusalId) : "test-funds-out";
}
export type StepState = "waiting" | "active" | "done" | "failed";

export interface TestAccountState {
  /** `none`: no key here; `checking`: reading what the server has; `creating`: the steps are running. */
  status: "none" | "checking" | "creating" | "ready" | "refused" | "failed";
  steps: Record<TestStepId, { state: StepState; txId?: string | null }>;
  accountId: EntityId | null;
  evmAddress: Hex | null;
  /** Why a new account can't be made (`test-funds-out`, `test-account-limit`, `test-account-ip-limit`). */
  condition: RefusalId | null;
  /** Set when the USDC grant couldn't be sent: the account works, with HBAR only, and can take Circle's USDC. */
  usdcMissing: boolean;
  /** True once, right after the steps finish, for the "You're funded" card. */
  justFunded: boolean;
  /** Logged out in this browser: kept (same key, same account) but not listed as connected. */
  signedOut: boolean;
  error: string | null;
}

const WAITING = { state: "waiting" } as const;
const INITIAL: TestAccountState = {
  status: "none",
  steps: { key: WAITING, account: WAITING, funds: WAITING },
  accountId: null,
  evmAddress: null,
  condition: null,
  usdcMissing: false,
  justFunded: false,
  signedOut: false,
  error: null,
};

let state: TestAccountState = INITIAL;
const listeners = new Set<() => void>();

function update(next: Partial<TestAccountState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function step(id: TestStepId, value: TestAccountState["steps"][TestStepId]) {
  update({ steps: { ...state.steps, [id]: value } });
}

export const testAccountStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot: (): TestAccountState => state,
  getServerSnapshot: (): TestAccountState => INITIAL,
};

/** A `?judge=` code from the link that opened the app, kept for this tab. */
export function rememberJudgeCode(): void {
  const code = new URLSearchParams(window.location.search).get("judge");
  if (code) sessionStorage.setItem(JUDGE, code);
}

async function sdk() {
  return import("@hiero-ledger/sdk");
}

async function loadOrMakeKey(): Promise<StoredKey> {
  const stored = await idbGet<StoredKey>(KEY_SLOT);
  if (stored) return stored;
  const { PrivateKey } = await sdk();
  const key = PrivateKey.generateECDSA();
  const made: StoredKey = {
    privateKey: key.toStringRaw(),
    publicKey: key.publicKey.toStringRaw(),
    evmAddress: `0x${key.publicKey.toEvmAddress()}` as Hex,
    createdAt: Date.now(),
  };
  await idbSet(KEY_SLOT, made);
  return made;
}

async function api(path: string, init?: RequestInit): Promise<TestAccountAnswer> {
  const response = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await response.json().catch(() => null)) as TestAccountAnswer | null;
  if (!body || (!response.ok && !body.condition))
    throw new Error(`Kakehiki's server answered ${response.status}`);
  return body;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls the server until the account leaves `from` (or the funder is too slow to say). */
async function until(publicKey: string, done: (view: TestAccountView) => boolean): Promise<TestAccountView> {
  const deadline = Date.now() + TEST_ACCOUNT.createTimeoutS * 1000;
  for (;;) {
    const { account } = await api(`/api/test-account?publicKey=${publicKey}`);
    if (account && done(account)) return account;
    if (Date.now() > deadline) throw new Error("The funder didn't answer in time");
    await sleep(POLL_MS);
  }
}

/** The key's first signature: USDC association, which also completes the hollow account. Written ahead. */
async function associate(key: StoredKey, accountId: EntityId): Promise<string> {
  if (key.associateTxId) {
    // A resumed run: what became of the association it sent? A mirror node that hasn't caught up proves nothing, so
    // wait until it has (at most the transaction's valid window); send again only if it never ran or it failed.
    const sent = { account: accountId, txId: key.associateTxId, sentAt: Date.now() / 1000, evm: null };
    let outcome = await outcomeOf(NET, sent);
    while (outcome.state === "unknown") {
      await sleep(POLL_MS);
      outcome = await outcomeOf(NET, sent);
    }
    if (outcome.state === "done") return key.associateTxId;
    if (outcome.state === "failed" && outcome.result === "TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT")
      return key.associateTxId;
  }
  const { AccountId, Client, PrivateKey, TokenAssociateTransaction, TokenId, TransactionId } = await sdk();
  const client = Client.forTestnet();
  try {
    const transactionId = TransactionId.generate(AccountId.fromString(accountId));
    const txId = transactionId.toString();
    await idbSet(KEY_SLOT, { ...key, associateTxId: txId } satisfies StoredKey);
    const tx = await new TokenAssociateTransaction()
      .setAccountId(AccountId.fromString(accountId))
      .setTokenIds([TokenId.fromString(NETWORK_CONFIG[NET].usdc)])
      .setTransactionId(transactionId)
      .freezeWith(client)
      .sign(PrivateKey.fromStringECDSA(key.privateKey));
    try {
      await (await tx.execute(client)).getReceipt(client);
    } catch (error) {
      // Already associated (a resumed run whose first send landed) is the outcome we wanted.
      if (!String(error).includes("TOKEN_ALREADY_ASSOCIATED")) throw error;
    }
    return txId;
  } finally {
    client.close();
  }
}

let running: Promise<void> | null = null;

/**
 * Makes (or resumes) this browser's test account. Safe to call twice: a run in progress is joined. A refusal sets
 * `condition`; nothing is created then.
 */
export function createTestAccount(): Promise<void> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run(): Promise<void> {
  update({ status: "creating", condition: null, error: null, justFunded: false });
  try {
    step("key", { state: "active" });
    const key = await loadOrMakeKey();
    update({ evmAddress: key.evmAddress });
    step("key", { state: "done" });

    step("account", { state: "active" });
    let answer = await api("/api/test-account", {
      method: "POST",
      body: JSON.stringify({
        publicKey: key.publicKey,
        browserId: browserId(),
        judge: sessionStorage.getItem(JUDGE),
      }),
    });
    if (!answer.account) {
      step("account", { state: "failed" });
      update({ status: "refused", condition: refusal(answer.condition) });
      return;
    }
    let view = answer.account;
    if (view.state === "requested") view = await until(key.publicKey, (v) => v.state !== "requested");
    if (view.state === "out" || view.state === "failed") {
      step("account", { state: "failed" });
      update(
        view.state === "out"
          ? { status: "refused", condition: "test-funds-out" }
          : { status: "failed", error: view.failure ?? "The account wasn't made" },
      );
      return;
    }
    const accountId = view.accountId as EntityId;
    update({ accountId });
    step("account", { state: "done", txId: view.createTxId });

    step("funds", { state: "active" });
    if (view.state === "created") {
      const txId = await associate(key, accountId);
      answer = await api("/api/test-account/associated", {
        method: "POST",
        body: JSON.stringify({ publicKey: key.publicKey, txId }),
      });
      view = answer.account ?? view;
    }
    if (view.state !== "funded") {
      view = await until(
        key.publicKey,
        (v) => v.state === "funded" || v.state === "out" || v.state === "failed",
      );
    }
    step("funds", { state: "done", txId: view.fundTxId });
    update({ status: "ready", usdcMissing: view.state !== "funded", justFunded: true });
  } catch (error) {
    const active = (Object.keys(state.steps) as TestStepId[]).find(
      (id) => state.steps[id].state === "active",
    );
    if (active) step(active, { state: "failed" });
    update({ status: "failed", error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * On load: what this browser already has. A finished account is ready at once; one that stopped halfway carries on
 * by itself (the panel shows its steps if opened).
 */
export async function restoreTestAccount(): Promise<void> {
  if (state.status !== "none") return;
  update({ signedOut: localStorage.getItem(SIGNED_OUT) === "1" });
  const key = await idbGet<StoredKey>(KEY_SLOT).catch(() => undefined);
  if (!key) return;
  update({ status: "checking", evmAddress: key.evmAddress });
  try {
    const { account } = await api(`/api/test-account?publicKey=${key.publicKey}`);
    if (account?.state === "funded" && account.accountId) {
      update({
        status: "ready",
        accountId: account.accountId as EntityId,
        steps: {
          key: { state: "done" },
          account: { state: "done", txId: account.createTxId },
          funds: { state: "done", txId: account.fundTxId },
        },
      });
      return;
    }
    if (account && account.state !== "out" && account.state !== "failed") {
      void createTestAccount();
      return;
    }
    // A key the server never funded: keep it (a retry uses it) but show no account.
    update({ status: "none" });
  } catch (error) {
    update({ status: "failed", error: error instanceof Error ? error.message : String(error) });
  }
}

/** Log out of the test account here: it stays in this browser and comes back with "Use a test account". */
export function signOutTestAccount(): void {
  localStorage.setItem(SIGNED_OUT, "1");
  update({ signedOut: true });
}

/** "Use a test account": the one this browser already has, or a new one. */
export function resumeTestAccount(): boolean {
  localStorage.removeItem(SIGNED_OUT);
  update({ signedOut: false });
  return state.status === "ready";
}

/** The "You're funded" card has shown. */
export function acknowledgeFunded(): void {
  if (state.justFunded) update({ justFunded: false });
}

/** For Export key and signing: the key, read from IndexedDB each time (never held in page state). */
export async function testPrivateKey(): Promise<{ raw: string; der: string } | null> {
  const key = await idbGet<StoredKey>(KEY_SLOT);
  if (!key) return null;
  const { PrivateKey } = await sdk();
  const parsed = PrivateKey.fromStringECDSA(key.privateKey);
  return { raw: `0x${key.privateKey}`, der: parsed.toStringDer() };
}

/**
 * Forget the test account in this browser (Settings → Data → Forget me, S08). Its funds stay on Hedera under the key;
 * without an export, nobody can move them again.
 */
export async function forgetTestAccount(): Promise<void> {
  await idbDelete(KEY_SLOT);
  update({ ...INITIAL });
}
