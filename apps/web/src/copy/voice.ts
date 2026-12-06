import {
  type Asset,
  type Autonomy,
  type Cadence,
  type ExplainTopic,
  type Network,
  VOICE,
  type VoiceIntent,
} from "@kakehiki/core";
import { AGENTS, KIND } from "./agents";
import { BORROW_COPY, BORROW_FMT } from "./borrow";
import { TREASURY_COPY } from "./treasury";
import { HOUSE, NETWORK } from "./web";

/** Words of the voice panel and of what voice says (flows/voice.md). Numbers come from the same formatters as the screens. */

const NET: Record<Network, string> = { testnet: " on testnet", mainnet: "" };
const usd = (n: number) => `$${n.toFixed(2)}`;
const AUTONOMY_WORD: Record<Autonomy, string> = {
  watch: "Watch only",
  ask: "Ask me first",
  auto: "On its own",
};

export const VOICE_COPY = {
  orb: "Talk",
  orbTitle: "Talk to Kakehiki",
  talkTo: (name: string) => `Talk to ${name}`,
  title: "Voice",
  idle: "Ask anything about rounds, your agents or your money",
  typeHere: "Type a question",
  send: "Send",
  start: "Start talking",
  startAgain: "Start again",
  hangUp: "End call",
  mute: "Mute",
  unmute: "Unmute",
  close: "Close",
  you: "You",
  kakehiki: "Kakehiki",
  states: {
    connecting: "Connecting…",
    listening: "Listening",
    muted: "Muted · tap to talk",
    thinking: "Thinking…",
    speaking: "Speaking",
    stillThere: "Still there?",
    imHere: "I'm here",
    ended: "Call ended",
    endedWhy: {
      hangup: "You ended the call",
      silence: `Ended after ${VOICE.silenceAskS + VOICE.silenceEndS} s of quiet`,
      limit: "Ended at the day's limit",
      max: "Ended after 10 minutes",
      error: "The call dropped",
      replaced: "Moved to your other tab",
    } as Record<string, string>,
    minutesLeft: (m: number) => `${m} min left today`,
    timeLeft: (mss: string) => `${mss} left today`,
  },
  /**
   * The suggestion chips, by page and by who is asking: a connected person gets their own money and agents; a visitor
   * gets what voice answers without an account (prices and how things work), so no first offer ends in "Connect".
   */
  chips: {
    home: ["What's BTC doing?", "Call BTC up for a dollar", "What are my calls?"],
    markets: ["What's BTC doing?", "Call ETH down for a dollar", "What are my calls?"],
    series: (asset: Asset, cadence: Cadence) => [
      `What's ${asset} doing?`,
      `Call ${asset} up for a dollar`,
      `What is a ${cadence === "15m" ? "15" : "5"}-minute round?`,
    ],
    agents: ["How are my agents doing?", "Why did my agent skip?", "Pause my agent"],
    agent: (name: string) => [`Why did ${name} skip today?`, `What did ${name} do last?`, `Pause ${name}`],
    borrow: ["How's my guardian?", "Repay three dollars", "What's my balance?"],
    treasury: ["What's waiting for me to sign?", "What's my balance?", "What's HBAR doing?"],
    portfolio: ["What are my calls?", "What's my balance?", "How's my guardian?"],
  },
  /** Under "Talk to {name}" the chips speak to the agent, the way its page's Ask box does. */
  talkChips: {
    owner: ["What did you do last?", "Why did you skip today?", "Pause for now"],
    house: ["What did you do last?", "Why did you skip today?", "How do records work?"],
  },
  visitorChips: {
    home: ["What's BTC doing?", "What is a 5-minute round?", "What is the House?"],
    markets: ["What's ETH doing?", "How does a round work?", "How do records work?"],
    series: (asset: Asset, cadence: Cadence) => [
      `What's ${asset} doing?`,
      `What is a ${cadence === "15m" ? "15" : "5"}-minute round?`,
      "What is the House?",
    ],
    agents: ["How do agents work?", "How do records work?", "What's HBAR doing?"],
    /** The House's agents answer anyone; someone else's agent only its owner. */
    houseAgent: (name: string) => [
      `What did ${name} do last?`,
      `Why did ${name} skip today?`,
      "How do records work?",
    ],
    borrow: ["How does the guardian work?", "What's HBAR doing?", "What is the House?"],
    treasury: ["How does the Treasury work?", "What's HBAR doing?", "How do records work?"],
    portfolio: ["What's BTC doing?", "How does a round work?", "What is testnet?"],
  },
  /** What the panel shows while a turn works (the tool in words). */
  labels: {
    price: (asset: Asset) => `Checking ${asset}'s price…`,
    balance: "Checking your balance…",
    positions: "Checking your positions…",
    guardian: "Checking your loan and its guardian…",
    agentStatus: "Checking your agent…",
    agentLast: "Reading its last decision…",
    ask: "Asking your agent…",
    card: "Putting it on screen…",
    act: "Doing it…",
    help: "Thinking…",
    explain: "Looking it up…",
  },
  cards: {
    confirm: "Confirm",
    change: "Change",
    dismiss: "Not now",
    done: "Done",
    cancelled: "Cancelled",
    failed: "Didn't go through",
    otherTab: "Confirmed on your other tab",
    networkCancelled: (net: string) => `Switched to ${net} · nothing was sent`,
    open: "Open",
    transaction: "Transaction",
    toast: "Voice put a card on screen",
    call: (
      asset: Asset | null,
      side: "up" | "down" | null,
      amount: number | null,
      cadence: Cadence | null,
      net: Network,
    ) =>
      `Call ${asset ?? "a market"} ${side ?? "up or down"}${amount ? ` for ${usd(amount)}` : ""} on the next ${
        cadence === "15m" ? "15-minute" : "5-minute"
      } round${NET[net]}`,
    callMissing: "Pick what's missing on the ticket",
    repay: (amount: number | null, all: boolean, net: Network, hidden = false) =>
      all
        ? `Repay your whole loan${amount !== null && !hidden ? `, ${BORROW_FMT.usd(amount)},` : ""}${NET[net]}`
        : `Repay ${amount ? BORROW_FMT.usd(amount) : "part"} of your loan${NET[net]}`,
    topUp: (hbar: number | null, net: Network) =>
      `Add ${hbar ? `${hbar} HBAR` : "HBAR"} to your loan's collateral${NET[net]}`,
    budget: (name: string, amount: number | null) =>
      `Set ${name}'s budget${amount ? ` to ${usd(amount)}` : ""} · your wallet signs its new limits`,
    autonomy: (name: string, a: Autonomy | null) =>
      `Change ${name} to ${a ? AUTONOMY_WORD[a] : "another mode"}`,
    delete: (name: string) => `Delete ${name} · its records stay on Hedera`,
    mainnet: "Switch to Mainnet · real money, your own wallet",
    treasurySign: (name: string, what: string) => `Sign ${name}'s proposal: ${what}`,
    approveAsk: (name: string, what: string) => `Approve ${name}'s ask: ${what}`,
    resume: (name: string) => `Resume ${name} · it acts within its limits again`,
    signs: "Your wallet signs it",
    noSign: "No signature needed",
  },
  /** What voice says. */
  said: {
    onScreen: "It's on screen · press Confirm",
    done: "Done · it's in your activity · anything else?",
    paused: (name: string) => `${name} is paused. It won't act until you resume it.`,
    checking: (name: string) =>
      `${name} is checking now. Its decision lands on its Hedera topic in a moment.`,
    taught: (name: string) => `${name} will remember that from its next decision.`,
    declined: (name: string) => `Declined. ${name} won't send it.`,
    noAsk: (name: string) => `${name} has nothing waiting for you.`,
    testnet: "Switched to testnet · nothing was sent",
    alreadyTestnet: "You're on testnet already.",
    alreadyMainnet: "You're on Mainnet already.",
    noAgents: "You have no agents yet. Make one from Agents.",
    notYours: (name: string) => `${name} isn't yours, so I can only answer questions about it.`,
    nothingToSign: "Nothing is waiting for your signature.",
    noLoan: (net: Network) => `You have no loan to repay${NET[net]}.`,
    repayCapped: (owed: number) => `You owe ${BORROW_FMT.usd(owed)}, so that repays all of it.`,
    help: "I can tell you prices, your balance, your calls, your loan and its guardian, and what your agents decided and why. Ask me to make a call or repay and I'll put a card on screen for you to confirm.",
    hidden: "Amounts are hidden in your settings, so I won't say them.",
    stillThere: "Still there? I'll hang up if you're done.",
    notCaught: "Sorry, I didn't catch that. Could you say it again?",
    failed: "I couldn't get that just now. Try again, or type it.",
    alert: "Your borrow position needs attention.",
  },
  /** How the product works, said in the words its screens use (each line is the screen's own copy). */
  explain: {
    round: (cadence: Cadence | null) =>
      `${
        cadence === "15m"
          ? "A 15-minute round runs from one quarter hour to the next"
          : cadence === "5m"
            ? "A 5-minute round runs from one five-minute mark on the clock to the next"
            : "A round runs 5 or 15 minutes on the clock"
      } and asks one thing: does the price end at or above where it started? A right side pays $1 a share.`,
    guardian: BORROW_COPY.guardian.noneBody,
    treasury: `${TREASURY_COPY.sub} The ${KIND.treasury.name} ${KIND.treasury.line.toLowerCase()}.`,
    records:
      "Every decision an agent makes is written to its public Hedera topic before it acts, with what it saw and why. Each round's prices have a proof you can verify against Hedera from your browser.",
    network: `Testnet: ${NETWORK.badgeBody.charAt(0).toLowerCase()}${NETWORK.badgeBody.slice(1)} Mainnet: ${NETWORK.mainnetBlurb.charAt(0).toLowerCase()}${NETWORK.mainnetBlurb.slice(1)}.`,
    house: `The House ${HOUSE.line.charAt(0).toLowerCase()}${HOUSE.line.slice(1)}.`,
    agents: AGENTS.description,
  } satisfies Record<ExplainTopic, string | ((cadence: Cadence | null) => string)>,
  /** One quiet link under an answer, to where its subject lives. */
  links: {
    round: "How a round works",
    guardian: "Borrow and its guardian",
    treasury: "Treasury",
    records: "The House's decisions on Hedera",
    network: "Network",
    house: "The House",
    agents: "Agents",
    price: (asset: Asset) => `${asset} rounds`,
    balance: "Portfolio",
    positions: "Your calls",
    loan: "Your loan",
    agent: (name: string) => name,
  },
  offline: "No connection · it didn't send",
  retry: "Retry",
  stillThereLine: (s: number) => `Still there? · ends in ${s} s`,
  errors: {
    "voice-down": "Voice isn't answering right now · type instead",
    "rate-limited": "Too many questions · try again in a minute",
    "bad-request": "That didn't work · try again",
  } as Record<string, string>,
  settings: {
    title: "Voice",
    voice: "Voice",
    startMuted: "Start muted",
    startMutedLine: "The mic stays off until you tap it",
    voices: {
      marin: "Marin",
      cedar: "Cedar",
      coral: "Coral",
      sage: "Sage",
      verse: "Verse",
      ash: "Ash",
    } as Record<string, string>,
  },
} as const;

/** What the panel shows while a turn works: the tool in words ("Checking your positions…"). */
export function voiceLabel(intent: VoiceIntent): string {
  const L = VOICE_COPY.labels;
  switch (intent.type) {
    case "fact":
      switch (intent.fact.kind) {
        case "price":
          return L.price(intent.fact.asset);
        case "balance":
          return L.balance;
        case "positions":
          return L.positions;
        case "guardian":
          return L.guardian;
        case "agent-status":
          return L.agentStatus;
        case "agent-last":
          return L.agentLast;
        case "explain":
          return L.explain;
      }
      return L.help;
    case "write":
      return L.card;
    case "act":
      return L.act;
    case "ask":
      return L.ask;
  }
}
