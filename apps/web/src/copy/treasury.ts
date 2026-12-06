import { CONDITIONS, TREASURY } from "@kakehiki/core";

/**
 * The Treasury place's words (surfaces/web.md §Treasury, flows/defi-jobs.md §4). A proposal's sentence is written
 * from what the chain says it does (`decodeMove`), never from what its proposer typed.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const TREASURY_COPY = {
  title: "Treasury",
  sub: "Shared money that moves only when enough of its owners sign, each move a scheduled transaction on Hedera.",
  create: "Create treasury",
  list: {
    heading: "Your treasuries",
    columns: { name: "Treasury", balance: "Balance", owners: "Signers", waiting: "Waiting" },
    of: (threshold: number, owners: number) => `${threshold} of ${owners}`,
    waiting: (n: number) => (n === 0 ? "Nothing waiting" : `${n} waiting`),
    needsYou: (n: number) => `${n} need${n === 1 ? "s" : ""} you`,
    empty: "No treasuries yet",
    emptyBody:
      "Make one with the people you share money with: a Hedera account whose key is a threshold of yours, so no one moves it alone.",
    readFailed: "Couldn't read your treasuries",
  },
  visitor: {
    title: "Get started to make one or see yours",
    body: "Treasuries you hold a seat in show here. A test account works too.",
    recent: "On Kakehiki",
    none: "None listed yet on this network",
  },
  /** Create stepper (`/treasury/new`). */
  new: {
    title: "Create a treasury",
    visitor: "Connect to create a treasury",
    visitorBody: "You hold the first seat and pay the fee to make it; a test account works too.",
    steps: ["Name", "Owners", "Threshold", "Cancel key", "Review"] as const,
    back: "Back",
    next: "Continue",
    name: "Name",
    namePlaceholder: "Team fund",
    nameHint: `${TREASURY.nameMin}–${TREASURY.nameMax} characters · only you and the owners see it`,
    owners: "Owners",
    ownersHint: `You plus up to ${TREASURY.maxOwners - 1} others, by Hedera account ID`,
    you: "You",
    addOwner: "Add owner",
    ownerPlaceholder: "0.0.1234567",
    checking: "Checking…",
    remove: "Remove",
    ownerOk: (keyType: string) => `Can sign · ${keyType === "ED25519" ? "Ed25519" : "ECDSA"} key`,
    ownerWhy: {
      "not-found": "No account with this ID on this network",
      "key-list": "Its key is a list of keys: a treasury needs each owner's own key",
      hollow: "Not active yet: it has never signed anything, so its key isn't known",
      "other-key": "Its key isn't ECDSA or Ed25519",
      duplicate: "Already an owner",
      format: "An account ID looks like 0.0.1234567",
    } as Record<string, string>,
    minOwners: `A treasury needs at least ${TREASURY.minOwners} owners`,
    threshold: "Signatures needed",
    thresholdHint: "How many owners must sign before anything moves",
    thresholdChip: (t: number, n: number) => `${t} of ${n}`,
    oneOfWarning: "One owner can move funds alone",
    allOfWarning: "Every owner must sign: if one loses their key, nothing can move",
    cancel: "Who can cancel a proposal",
    cancelHint:
      "Besides whoever proposed it. HashPack can't sign a cancel, so pick an owner who uses Kabila or a test account, or let the app do it for any signed-in owner.",
    cancelApp: "The app, for any signed-in owner",
    cancelAppHint: "Kakehiki's worker signs the cancel when an owner asks; it can't move money",
    cancelOwner: (id: string) => `${id}`,
    cancelOwnerHint: "Signs the cancel in Kabila or a test account",
    fund: "First HBAR in it",
    fundHint: "From your account; anyone can send more later",
    review: "Review",
    reviewLine: (t: number, n: number) =>
      `Creates a Hedera account with a ${t}-of-${n} key · about $${TREASURY.fees.createUsd.toFixed(2)}`,
    reviewRows: {
      name: "Name",
      owners: "Owners",
      threshold: "Signatures",
      cancel: "Cancel",
      fund: "Funded with",
    },
    sign: "Create treasury",
    done: "Treasury created",
    failed: "Treasury wasn't created",
    listing: "Checking the new account's key on Hedera…",
    listFailed: (why: string) => `Created on Hedera, but it couldn't be listed: ${why}`,
    open: "Open treasury",
    nativeOnly: CONDITIONS["treasury-evm-wallet"].copy,
    nativeFix: CONDITIONS["treasury-evm-wallet"].fixCopy as string,
  },
  page: {
    notFound: "No treasury with this account here",
    notFoundBody: "It may be on the other network, or it wasn't made here.",
    readFailed: "Couldn't read this treasury",
    balances: "Balances",
    total: "Total",
    receive: "Receive",
    /** A visitor funds someone else's treasury: the same QR sheet, in their words. */
    sendTo: "Send to it",
    propose: "Propose",
    proposals: "Proposals",
    waitingCount: (n: number) => plural(n, "waiting", "waiting"),
    noProposals: "Nothing waiting",
    noProposalsBody: "Propose a send or a swap; it runs on Hedera once enough owners sign.",
    owners: "Owners",
    threshold: (t: number, n: number) => `${t} of ${n} must sign`,
    cancelHolder: (holder: string) => `The proposer or ${holder} can cancel`,
    theApp: "Kakehiki",
    history: "History",
    noHistory: "Nothing has run yet",
    account: "Account",
    created: (date: string) => `Created ${date}`,
    viewer: (t: number, n: number) => `Shared money: it moves only when ${t} of its ${n} owners sign.`,
    makeOwn: "Make your own",
    agent: {
      title: "Treasury agent",
      none: "None yet",
      noneBody: "Proposes swaps toward the owners' target mix; never moves funds alone.",
      make: "Make a Treasury agent",
      open: "Open",
      line: (target: number, drift: number) => `Keeps USDC near ${target}% · proposes past ±${drift} points`,
    },
    mix: (usdcPct: number) => `${Math.round(usdcPct)}% USDC`,
  },
  receive: {
    title: "Receive",
    body: "Send HBAR or USDC on Hedera to this account. USDC arrives without any setup.",
    only: (network: string) => `Hedera ${network} only`,
  },
  /** The move in one sentence. */
  move: {
    hbar: (amount: string, to: string) => `Send ${amount} HBAR to ${to}`,
    usdc: (amount: string, to: string) => `Send ${amount} USDC to ${to}`,
    swapHbar: (amount: string, min: string) => `Swap ${amount} HBAR to USDC on SaucerSwap · min ${min} USDC`,
    swapUsdc: (amount: string, min: string) => `Swap ${amount} USDC to HBAR on SaucerSwap · min ${min} HBAR`,
    allowance: (amount: string) => `Let SaucerSwap's router spend up to ${amount} USDC`,
    owners: (n: number, t: number) =>
      `Change the owners to ${plural(n, "account", "accounts")} · ${t} of ${n}`,
    unknown: "Unrecognised move · don't sign",
  },
  proposal: {
    by: (who: string) => `Proposed by ${who}`,
    byAgent: (name: string, n: number) => `Proposed by ${name} · decision #${n}`,
    reasons: "Its reasons",
    /** One count everywhere: signatures out of the owners, with the threshold named while it waits. */
    signatures: (signed: number, owners: number, threshold: number, state: string) =>
      state === "executed"
        ? `Executed with ${signed} of ${owners}`
        : state === "waiting"
          ? `Signed by ${signed} of ${owners} · ${threshold} needed`
          : `Signed by ${signed} of ${owners}`,
    expires: (when: string) => `Expires ${when}`,
    approve: "Approve",
    approving: "Approving",
    cancel: "Cancel",
    signed: (n: number) => CONDITIONS["treasury-signed"].copy.replace("{n}", String(n)),
    notOwner: CONDITIONS["treasury-not-owner"].copy,
    cancelKey: (holder: string) => CONDITIONS["proposal-cancel-key"].copy.replace("{holder}", holder),
    expired: (date: string) => CONDITIONS["proposal-expired"].copy.replace("{date}", date),
    executed: (time: string) => CONDITIONS["proposal-executed"].copy.replace("{time}", time),
    got: (what: string) => `got ${what}`,
    failed: (reason: string) => `Signed, but the move failed: ${reason} · nothing moved`,
    cancelled: (holder: string) => `Cancelled by ${holder}`,
    cancelAsked: "Cancel asked · the app deletes it in a few seconds",
    alreadyExecuted: "Already executed · your signature wasn't needed",
    unknownWhy: (why: string) => `${why}. Only moves made here can be approved here.`,
    schedule: "Schedule",
    /** The executed move's HashScan link, named for what it opens. */
    executedTx: (kind: string) =>
      kind === "swap"
        ? "Swap on HashScan"
        : kind === "owners"
          ? "Key change on HashScan"
          : kind === "allowance"
            ? "Allowance on HashScan"
            : "Transfer on HashScan",
    created: "Proposed",
    owner: "Owner",
    signedAt: (time: string) => `Signed ${time}`,
    notYet: "Not yet",
    /** An owner who didn't sign a proposal that has run (theirs wasn't needed) or ended without running. */
    notNeeded: "Not needed",
    didntSign: "Didn't sign",
    viaEvm: "From an EVM wallet",
    minNote: (price: string, time: string) => `Minimum fixed from ${price} (Chainlink) at ${time}, less 1%`,
    open: "Open proposal",
    back: "Back to the treasury",
    notFound: "No such proposal on this treasury",
    signDone: "Approved",
    signFailed: "Approval didn't go through",
    cancelDone: "Proposal cancelled",
    cancelFailed: "Cancel didn't go through",
    signIn: "Sign in as this owner to ask the app to cancel",
    cancelErrors: {
      settled: "It has already run, expired or been cancelled",
      "not-app": "The app doesn't hold this treasury's cancel key",
      "not-owner": "Only this treasury's owners can ask",
      "sign-in": "Sign in as this owner first",
      "no-proposal": "No such proposal on this treasury",
    } as Record<string, string>,
  },
  states: {
    waiting: "Waiting",
    executed: "Executed",
    failed: "Failed",
    expired: "Expired",
    cancelled: "Cancelled",
  } as const,
  /** Propose modal. */
  propose: {
    title: "Propose a move",
    kinds: {
      hbar: "Send HBAR",
      usdc: "Send USDC",
      "swap-hbar": "HBAR → USDC",
      "swap-usdc": "USDC → HBAR",
      owners: "Owners",
    } as const,
    to: "To",
    toPlaceholder: "0.0.1234567",
    amount: "Amount",
    max: "Max",
    available: (amount: string) => `In the treasury: ${amount}`,
    keepHbar: (hbar: number) => `${hbar} HBAR stays for the fees of what owners sign`,
    minOut: "You get at least",
    price: (price: string) => `At ${price} per HBAR (Chainlink) less 1%`,
    poolGap: (pct: string) => `The pool is ${pct} under Chainlink: this may fail when it runs`,
    allowanceFirst: (amount: string) =>
      `The treasury hasn't let the router spend its USDC yet: this proposes that first (up to ${amount} USDC), then the swap.`,
    expiry: "Waits for signatures",
    expiries: [
      { label: "1 hour", seconds: 3_600 },
      { label: "24 hours", seconds: 86_400 },
      { label: "3 days", seconds: 3 * 86_400 },
      { label: "7 days", seconds: 7 * 86_400 },
    ],
    newOwners: "Owners after the change",
    addOwner: "Add owner",
    newThreshold: "Signatures needed after",
    ownersNote: "It needs the current owners' signatures and the new key's: incoming owners may approve too.",
    fee: (hbar: number) =>
      `You pay ${hbar} HBAR to propose · the treasury pays the move's own fee when it runs`,
    youSign: (more: number) => `You sign it as you propose · needs ${more} more`,
    review: "Review",
    sign: "Propose",
    proposing: "Proposing",
    listing: "Reading the proposal back from Hedera…",
    done: "Proposed",
    failed: "Proposal didn't go through",
    errors: {
      amount: "Enter an amount",
      tooMuch: "More than the treasury holds",
      to: "An account ID looks like 0.0.1234567",
      self: "That's the treasury itself",
      noPrice: "Couldn't read the HBAR price: swaps wait for it",
      owners: "Fix the owners above first",
      same: "That's the same owners and threshold as now",
    },
  },
} as const;

export const TREASURY_FMT = {
  hbar: (hbar: number) => `${hbar.toLocaleString("en-US", { maximumFractionDigits: hbar < 1 ? 4 : 2 })}`,
  usd: (usd: number) =>
    `$${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  price: (usd: number) => `$${usd.toFixed(4)}`,
};
