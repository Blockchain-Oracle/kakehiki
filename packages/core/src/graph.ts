/**
 * The availability graph's conditions (PLAN §UX, `context/product-fidelity/capability-graph.yaml`): every reason
 * something can't be done, in one line of copy that reads the same on every surface, with the fix that resolves it.
 * Screens never write their own refusal text; they render `condition(id, vars)`, and the server refuses with the same
 * id. Placeholders (`{amount}`) are filled from live state; a `{testnet: A | mainnet: B}` choice by the network.
 */
import { currentDeployment } from "./deployments";
import type { Network } from "./networks";

export interface ConditionSpec {
  /** A condition that allows the action anyway, or asks someone first; absent for a plain refusal. */
  readonly verdict?: "available" | "needs_approval";
  readonly copy: string;
  /** `place:<route>`, `step:<flow step>`, `connect`, or `null` when nothing the person can do fixes it. */
  readonly fix?: string | null;
  readonly fixCopy?: string | null;
  readonly entry?: string;
  readonly approver?: string;
}

export const CONDITIONS = {
  // Account and readiness
  "no-account": { copy: "Connect a wallet or use a test account", fix: "connect", fixCopy: "Get started" }, // (owner asks.md:16; C16)
  "forget-agents-live": {
    copy: "Delete your agents first: {names} still {verb}",
    fix: "place:/agents?tab=yours",
    fixCopy: "Open your agents",
  }, // (flows/money.md §7: active agents must be deleted first)
  "api-key-needed": {
    copy: "Drafting needs an API key for {network} · make one in Settings → Developers",
    fix: "place:/?panel=developers",
    fixCopy: "Make a key",
  }, // (A3: draft endpoints need a key, scoped to one network)
  "api-key-other-network": {
    copy: "This key is for {keyNetwork} · this call is on {network}",
    fix: "place:/?panel=developers",
    fixCopy: "Make a {network} key",
  }, // (A3)

  "mainnet-needs-wallet": {
    copy: "Mainnet uses real money · connect your own wallet",
    fix: "connect",
    fixCopy: "Connect wallet",
  }, // (D6)
  "wallet-wrong-network": {
    copy: "Your wallet is on {walletNetwork} · this page is {network}",
    fix: "step:switch-wallet-network",
    fixCopy: "Switch to {network}",
  }, // (R06 §4.5: switch at action time)
  "hashpack-reconnect": {
    copy: "HashPack connected without Hedera signing · reconnect with the QR code",
    fix: "step:reconnect-walletconnect",
    fixCopy: "Reconnect",
  }, // (R05 §4, issue #670)
  "account-not-created": {
    copy: "No account at this address yet · HBAR sent to it makes one",
    fix: "step:get-hbar",
    fixCopy: "{testnet: Get test HBAR | mainnet: Receive HBAR}",
  }, // an EVM address with no account; a transfer creates it (hollow), then account-not-active
  "account-not-active": {
    copy: "This account is new · your first transaction activates it",
    fix: "step:activate",
    fixCopy: "Activate",
  }, // hollow (R03 §6.3)
  "no-hbar-fees": {
    copy: "You need about {hbar} HBAR for network fees",
    fix: "step:get-hbar",
    fixCopy: "{testnet: Get test HBAR | mainnet: Add HBAR}",
  }, // (R03 §6.1)
  "usdc-not-allowed": {
    copy: "Your account can't hold USDC yet · one-time, about $0.05",
    fix: "step:associate",
    fixCopy: "Allow USDC",
  }, // (R03 §6.3)
  "spend-limit-short": {
    copy: "Allow the Kakehiki vault to use up to {amount} USDC",
    fix: "step:approve",
    fixCopy: "Allow in wallet",
  }, // (D4)
  "balance-short": {
    copy: "Not enough USDC · you have {balance}",
    fix: "step:add-usdc",
    fixCopy: "{testnet: Get test USDC | mainnet: Add USDC}",
  },
  "test-funds-wait": { copy: "Test funds: one top-up a day · next at {time}", fix: null, fixCopy: null }, // (R03 §6.1 faucet limits)
  "test-funds-out": {
    copy: "Test funds are out for now · we're refilling them",
    fix: "connect",
    fixCopy: "Connect a wallet",
  }, // D55 decision 15: said truthfully, with a way in that doesn't need our stock (no promised time)
  "test-account-limit": {
    copy: "One test account per browser · this one is yours",
    fix: "place:/portfolio",
    fixCopy: "Open it",
  }, // (R05 §3 "One test wallet per visitor")
  "test-account-ip-limit": {
    copy: "Test accounts from your network are used up today · connect a wallet instead",
    fix: "connect",
    fixCopy: "Connect a wallet",
  }, // TEST_ACCOUNT.perIpPerDay; a judge code lifts it
  "session-restoring": { copy: "Reconnecting your wallet…", fix: null, fixCopy: null }, // shown, never an error
  "readiness-unknown": { copy: "Couldn't read your account · Retry", fix: "step:retry", fixCopy: "Retry" }, // D55: the mirror node didn't answer; never guessed
  "ed25519-native": {
    verdict: "available",
    copy: "Signed as a Hedera transaction in HashPack",
    entry: "review",
  }, // D55: Ed25519 accounts send ContractExecute, not EVM
  "network-not-live": {
    copy: "Mainnet markets open once the vault is funded",
    fix: "step:switch-network:testnet",
    fixCopy: "Switch to Testnet",
  }, // D55, until S09
  "hbar-pay-testnet": {
    copy: "Paying with HBAR works on mainnet · on testnet, use test USDC",
    fix: "step:add-usdc",
    fixCopy: "Get test USDC",
  }, // (R03 §6.2: no testnet pool)

  // Rounds
  "round-next-closed": {
    copy: "The {time} round starts in under 10 s · entries closed",
    fix: "place:/markets/{asset}/{cadence}?round=next",
    fixCopy: "Go to the {nextTime} round",
  }, // (R01 §6.2 lane A)
  "round-live-not-open": {
    copy: "Live entries open once the opening price is final · about {s} s",
    fix: null,
    fixCopy: null,
  }, // (R01 §6.4, D36)
  "round-live-closed": {
    copy: "Entries close 60 s before the end · next round in {mmss}",
    fix: "place:/markets/{asset}/{cadence}?round=next",
    fixCopy: "Go to the {nextTime} round",
  },
  "round-ended": { copy: "Waiting for the {time} price", fix: null, fixCopy: null },
  "round-refunded": { copy: "No oracle price at {time} · every amount refunded", fix: null, fixCopy: null }, // (R01 §6.4 void)
  "below-min": { copy: "The minimum is {min}", fix: "step:set-amount:min", fixCopy: "Use {min}" }, // {min} read from the vault (D52, D55: $0.30 today)
  "over-per-trade": {
    copy: "The most per trade is {cap} on {network}",
    fix: "step:set-amount:{cap}",
    fixCopy: "Use {cap}",
  }, // 2% of vault (R01 §6.4)
  "house-side-full": {
    copy: "The House can take {left} more {side} this round",
    fix: "step:set-amount:{left}",
    fixCopy: "Use {left}",
  }, // 4% of vault
  "house-at-limit": {
    copy: "The House is at its open-risk limit · next round in {mmss}",
    fix: "place:/markets?round=next",
    fixCopy: "See next rounds",
  }, // 10% of vault
  "oracle-stale": { copy: "Prices paused: the oracle is {age} s old", fix: null, fixCopy: null }, // circuit breaker (R01 §6.4)
  "oracle-diverged": {
    copy: "Prices paused: the oracle and Chainlink differ by {bps} bps",
    fix: null,
    fixCopy: null,
  }, // (R08 §10.2 PriceGate)
  "house-paused": {
    copy: "Markets paused: the House is down 20% today · back at {time}",
    fix: null,
    fixCopy: null,
  }, // (R01 §6.4)
  "house-holding": {
    copy: "The House has stopped taking new trades for now · open positions still settle, pay and sell back",
    fix: "place:/house",
    fixCopy: "See why",
  }, // HouseVault.houseHold, its reason on the House's HCS topic (A9, D49)
  "quote-moved": {
    copy: "Price moved · now {now}¢ (was {was}¢)",
    fix: "step:requote",
    fixCopy: "Use new price",
  },
  "not-filled": {
    copy: "Not filled: the price moved past your limit · your stake is back in your wallet",
    fix: "step:requote",
    fixCopy: "Try again",
  }, // commit-then-price (R01 §6.2)
  "request-expired": {
    copy: "Nobody filled it in 20 s · your stake is back in your wallet",
    fix: "step:requote",
    fixCopy: "Try again",
  }, // (D37)
  "request-waiting": {
    copy: "Still waiting for the House",
    fix: "step:fill-myself",
    fixCopy: "Fill it myself",
  }, // after 8 s (D37)
  "sell-back-closed": { copy: "Selling back closes 60 s before the end", fix: null, fixCopy: null },
  "not-sold": {
    copy: "Not sold: the price fell more than 2¢ before the House bought · you keep your position",
    fix: "step:requote",
    fixCopy: "Try again",
  }, // the sale's minimum is its held price − 2¢ (D53)
  "sell-expired": {
    copy: "Nobody bought it back in 20 s · you keep your position",
    fix: "step:requote",
    fixCopy: "Try again",
  }, // expireSellBack (D37)
  "nothing-to-collect": {
    copy: "Nothing to collect · winnings were paid to your wallet",
    fix: "place:/portfolio/activity",
    fixCopy: "See payment",
  },
  "round-voided-unrefunded": {
    copy: "Round voided · the refund of {amount} runs after {time}",
    fix: "step:refund",
    fixCopy: "Get my stake back now",
  }, // D25, D40, D55
  "payout-unassociated": {
    copy: "Payment waiting · your account doesn't accept USDC yet",
    fix: "step:collect-to",
    fixCopy: "Collect to another address",
  }, // HTS 184 (D31, D41, D55)
  "payout-frozen": {
    copy: "Payment waiting · USDC is frozen on your account",
    fix: "step:collect-to",
    fixCopy: "Collect to another address",
  }, // HTS 165 (D31, D41, D55)

  // Agents
  "agent-not-owner": {
    copy: "Only {owner} can change this agent",
    fix: "step:copy-agent",
    fixCopy: "Copy it",
  }, // A6
  "agent-limit-day": {
    copy: "{agent} used today's {limit} · resets {time}",
    fix: "place:/agents/{id}?tab=rules#limits",
    fixCopy: "Change limits",
  },
  "agent-limit-trade": {
    copy: "{agent} can spend at most {limit} a trade",
    fix: "place:/agents/{id}?tab=rules#limits",
    fixCopy: "Change limits",
  },
  "agent-budget-used": {
    copy: "{agent}'s budget is used: {used} of {budget}",
    fix: "step:budget",
    fixCopy: "Add budget",
  }, // HIP-336 total (R03 §5.1)
  "agent-no-hbar": {
    copy: "{agent} needs HBAR for fees · about {hbar} HBAR",
    fix: "step:fund-agent-hbar",
    fixCopy: "Add {hbar} HBAR",
  }, // spender pays fees (R04 §4.3)
  "agent-paused": { copy: "{agent} is paused", fix: "step:resume", fixCopy: "Resume" },
  "agent-loss-streak": {
    copy: "{agent} stopped after {limit} lost calls in a row · resume it to start counting again",
    fix: "step:resume",
    fixCopy: "Resume",
  },
  "agent-watch-only": {
    copy: "{agent} only watches · let it ask you first to act",
    fix: "place:/agents/{id}#autonomy",
    fixCopy: "Change",
  },
  "agent-brain-budget": {
    copy: "{agent} has used today's thinking budget · back at 00:00 UTC",
    fix: null,
    fixCopy: null,
  }, // model cost cap (decision in plan)
  "agent-max-count": {
    copy: "Up to {n} agents per account on {network} · delete one to add another",
    fix: "place:/agents?tab=yours",
    fixCopy: "Your agents",
  },
  "agent-name-taken": { copy: "That name is taken on {network}", fix: null, fixCopy: null },
  "agent-picture-size": {
    copy: "Pictures up to 5 MB · we store a 256 px copy on Hedera",
    fix: null,
    fixCopy: null,
  }, // HCS-1 (R04 §2.2)
  "agent-test-read-failed": {
    copy: "The test read couldn't reach {source}",
    fix: "step:retry",
    fixCopy: "Try again",
  },
  "agent-asks-first": {
    verdict: "needs_approval",
    copy: "{agent} wants to {action} · approve?",
    approver: "owner",
  }, // D8
  "erc8004-mainnet": {
    copy: "ERC-8004 has no mainnet registry yet · this agent's ID is its HCS-14 ID",
    fix: null,
    fixCopy: null,
  }, // (R04 §1.3)
  "season-unranked": {
    copy: "Ranked after {min} decisions this season · {n} so far",
    fix: null,
    fixCopy: null,
  }, // (R04 §5.2)
  "kind-treasury-autonomy": {
    copy: "Treasury agents only propose · owners sign every move",
    fix: null,
    fixCopy: null,
  }, // (R03 §4.4)

  // DeFi jobs
  "order-filled": { copy: "This order already filled · nothing to cancel", fix: null, fixCopy: null },
  "order-cancel-pending": {
    copy: "Cancel sent · SaucerSwap confirms in a few seconds",
    fix: null,
    fixCopy: null,
  }, // async cancel (R03 §2.1)
  "orderbook-testnet": {
    copy: "SaucerSwap's order book isn't on testnet · orders use the order vault",
    fix: null,
    fixCopy: null,
  }, // (R03 §2.2, 503)
  "pool-oracle-gap": {
    copy: "Pool price is {bps} bps from the oracle · order held for safety",
    fix: null,
    fixCopy: null,
  }, // vault guard (R03 §2.3)
  "borrow-over-limit": {
    copy: "That goes past the {lltv}% limit · borrow at most {max}",
    fix: "step:set-amount:{max}",
    fixCopy: "Use {max}",
  },
  "borrow-no-liquidity": {
    copy: "The market can lend {available} right now",
    fix: "step:set-amount:{available}",
    fixCopy: "Use {available}",
  },
  "withdraw-over-health": {
    copy: "Withdrawing that would leave health at {health} · keep at least 1.10",
    fix: "step:set-amount:{max}",
    fixCopy: "Use {max}",
  },
  "guardian-no-position": {
    copy: "You have no borrow position to protect",
    fix: "place:/borrow",
    fixCopy: "Open one",
  },
  "guardian-cant-act": {
    copy: "Health {health} is under your trigger and the guardian has nothing to act with · add USDC, WHBAR or budget",
    fix: "step:budget",
    fixCopy: "Add budget",
  },
  "guardian-topup-short": {
    copy: "A top-up needs {need} · the guardian's budget has {left}",
    fix: "step:budget",
    fixCopy: "Add budget",
  },
  "treasury-not-owner": { copy: "Only this treasury's owners can sign", fix: null, fixCopy: null },
  "treasury-signed": { copy: "You signed · waiting for {n} more", fix: null, fixCopy: null },
  "treasury-evm-wallet": {
    copy: "MetaMask can approve proposals, not create a treasury or propose · use HashPack, Kabila or a test account",
    fix: "connect",
    fixCopy: "Connect HashPack",
  }, // (R03 §4.2) approving works by HIP-755 (proven 6 Dec); AccountCreate and ScheduleCreate are native only
  "proposal-expired": { copy: "This proposal expired on {date} · nothing moved", fix: null, fixCopy: null },
  "proposal-executed": { copy: "Executed {time}", fix: "place:{hashscan}", fixCopy: "View on HashScan" },
  "proposal-cancel-key": { copy: "Only {holder} can cancel this proposal", fix: null, fixCopy: null }, // HashPack refuses ScheduleDelete (R03 §4)

  // Voice
  "voice-mic-blocked": {
    copy: "Microphone blocked · allow it in this site's settings",
    fix: null,
    fixCopy: null,
  },
  "voice-unsupported": {
    copy: "Voice needs a browser with WebRTC · type instead",
    fix: "step:focus-chat",
    fixCopy: "Type",
  },
  "voice-daily": {
    copy: "Voice: today's {minutes} minutes are used · back at 00:00 UTC",
    fix: "connect",
    fixCopy: "Connect wallet for more",
  }, // $0.05/min (R05 §1.1)
  "voice-down": {
    copy: "Voice isn't answering right now · type instead",
    fix: "step:focus-chat",
    fixCopy: "Type",
  },
  "voice-confirm-on-screen": { verdict: "available", copy: "It's on screen · press Confirm", entry: "card" }, // D10

  // Providers
  "provider-down": {
    copy: "{provider} isn't answering · showing values from {age} ago",
    fix: "step:retry",
    fixCopy: "Retry",
  },
  "rate-limited": { copy: "Too many requests · try again in {s} s", fix: null, fixCopy: null }, // never "invalid key"

  // The page itself (web.md §System pages)
  offline: { copy: "You're offline · prices paused", fix: null, fixCopy: null },
  maintenance: { copy: "Markets paused for an update · positions settle as usual", fix: null, fixCopy: null },
  "link-other-network": {
    copy: "This link is for {testnet: Mainnet | mainnet: Testnet}",
    fix: "step:switch-network:{testnet: mainnet | mainnet: testnet}",
    fixCopy: "Switch to {testnet: Mainnet | mainnet: Testnet}",
  }, // a shared link carries `?network=`; the page never switches on its own
} as const satisfies Record<string, ConditionSpec>;

export type ConditionId = keyof typeof CONDITIONS;

/** What a fix does: open a page, run a step of the flow the condition sits in, or connect a wallet. */
export type Fix =
  | { kind: "place"; href: string }
  | { kind: "step"; step: string; arg?: string }
  | { kind: "connect" };

export interface Condition {
  id: ConditionId;
  copy: string;
  fix: Fix | null;
  fixCopy: string | null;
}

/** The `{name}` placeholders in a string, leaving out per-network choices (`{testnet: … | mainnet: …}`). */
type Placeholders<S> = S extends `${string}{${infer K}}${infer Rest}`
  ? (K extends `${string}:${string}` ? never : K) | Placeholders<Rest>
  : never;
type Spec<Id extends ConditionId> = (typeof CONDITIONS)[Id];
type Field<Id extends ConditionId, F extends string> =
  Spec<Id> extends { readonly [K in F]: infer V } ? V : never;
/** The live values a condition needs; `network` is always filled from the network itself. */
export type ConditionVars<Id extends ConditionId> = Exclude<
  Placeholders<Field<Id, "copy">> | Placeholders<Field<Id, "fix">> | Placeholders<Field<Id, "fixCopy">>,
  "network"
>;
type VarsArg<Id extends ConditionId> = [ConditionVars<Id>] extends [never]
  ? [vars?: Record<string, never>]
  : [vars: Record<ConditionVars<Id>, string | number>];

export const NETWORK_NAMES: Record<Network, string> = { testnet: "Testnet", mainnet: "Mainnet" };

function fill(template: string, vars: Record<string, string | number>, network: Network): string {
  return template.replace(/\{([^{}]+)\}/g, (whole, inner: string) => {
    if (inner.includes(":")) {
      // `{testnet: Get test HBAR | mainnet: Add HBAR}`
      for (const branch of inner.split("|")) {
        const [name, ...text] = branch.split(":");
        if (name?.trim() === network) return text.join(":").trim();
      }
      throw new Error(`No ${network} branch in ${whole}`);
    }
    const value = inner === "network" ? (vars.network ?? NETWORK_NAMES[network]) : vars[inner];
    if (value === undefined) throw new Error(`Missing {${inner}}`);
    return String(value);
  });
}

function parseFix(raw: string): Fix {
  if (raw === "connect") return { kind: "connect" };
  if (raw.startsWith("place:")) return { kind: "place", href: raw.slice("place:".length) };
  if (raw.startsWith("step:")) {
    const [step = "", ...arg] = raw.slice("step:".length).split(":");
    return arg.length > 0 ? { kind: "step", step, arg: arg.join(":") } : { kind: "step", step };
  }
  throw new Error(`Unknown fix ${raw}`);
}

/** A condition with its copy and fix filled from live values, as every surface renders it. */
export function condition<Id extends ConditionId>(
  id: Id,
  network: Network,
  ...[vars = {}]: VarsArg<Id>
): Condition {
  const spec: ConditionSpec = CONDITIONS[id];
  const values = vars as Record<string, string | number>;
  return {
    id,
    copy: fill(spec.copy, values, network),
    fix: spec.fix ? parseFix(fill(spec.fix, values, network)) : null,
    fixCopy: spec.fixCopy ? fill(spec.fixCopy, values, network) : null,
  };
}

/**
 * Whether a network's markets take trades: it has a deployed market (S09 deploys Mainnet). Until then a Mainnet
 * visitor sees prices and charts, and every trade reads `network-not-live`.
 */
export function marketLive(network: Network): boolean {
  return currentDeployment(network) !== null;
}
