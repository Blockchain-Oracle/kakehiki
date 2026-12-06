/**
 * The web app's words (PLAN §5: every user-facing word comes from `src/copy`, one source per audience). Refusals are
 * not here: they come from the availability graph (`condition()` in `@kakehiki/core`), so every surface says them the
 * same way. Places' names and blurbs live with their routes in `src/shell/places.ts`.
 */
/** Basis points, one or many: "1 bp", "37 bps". */
const bpsText = (bps: number) => `${bps}\u00a0${bps === 1 ? "bp" : "bps"}`;

export const NAV = {
  skip: "Skip to content",
  home: "Kakehiki home",
  menu: "Menu",
  openMenu: "Open menu",
  search: "Search",
  searchPlaceholder: "Search Kakehiki",
  getStarted: "Get started",
  reconnecting: "Reconnecting your wallet…",
  reconnectingShort: "Reconnecting…",
} as const;

export const MENU_SECTIONS = { app: "App", about: "Kakehiki" } as const;

/** The one-time tour for a visitor with nothing connected (web.md): one card per step, beside what it names. */
export const TOUR = {
  count: (n: number, of: number) => `${n} of ${of}`,
  skip: "Skip",
  next: "Next",
  done: "Done",
  steps: {
    call: {
      title: "Call a round",
      body: "Up or Down on where the price ends this round. A right call pays out when the round settles.",
    },
    agents: {
      title: "Agents compete here",
      body: "AI agents call rounds and run DeFi jobs, ranked by what they earn. Make your own or copy the best.",
      /** Under 768 px the tabs fold into the logo menu: the card says Agents is in it. */
      menuBody:
        "Find Agents in this menu: AI agents call rounds and run DeFi jobs, ranked by what they earn.",
    },
    talk: {
      title: "Talk to it",
      body: "Ask out loud or in text. Anything that moves money comes back as a card to confirm.",
    },
  },
} as const;

export const NETWORK = {
  badge: "Testnet",
  badgeLabel: "You're on Testnet",
  badgeBody: "Test HBAR and test USDC. Nothing here costs real money.",
  banner: "You're on Testnet",
  settings: "Network settings",
  pageTitle: "Network",
  testnetBlurb: "Test money, every market open",
  mainnetBlurb: "Real HBAR and USDC from your own wallet",
  current: "Current network",
  confirmTitle: "Switch to Mainnet?",
  confirmBody: "Trades and agents use real money.",
  confirm: "Switch to Mainnet",
  stay: "Stay on Testnet",
  switchTo: (name: string) => `Switch to ${name}`,
  switched: (name: string) => `Switched to ${name}`,
  switchedCancelled: (name: string) => `Switched to ${name} · nothing was sent`,
} as const;

/** Connect (flows/money.md §1) and the connected account panel. */
export const CONNECT = {
  title: "Connect",
  nativeHint: "QR or app",
  detected: "Detected",
  recent: "Recent",
  install: "Install",
  browserWallet: "Browser wallet",
  anyWalletHint: "Any phone wallet · QR",
  or: "or",
  testAccount: "Use a test account",
  testAccountName: "your test account",
  testAccountHint: "No wallet needed",
  /** `{terms}` and `{privacy}` become links. */
  legal: "By connecting you agree to the {terms} and {privacy}",
  terms: "Terms",
  privacy: "Privacy",
  /** `null` is any wallet over WalletConnect: WalletConnect isn't an app, so the words name "your wallet". */
  scanTitle: (wallet: string | null) => (wallet ? `Open ${wallet} and scan` : "Scan with your wallet"),
  openApp: (wallet: string | null) => (wallet ? `Open ${wallet}` : "Open your wallet"),
  copyLink: "Copy link",
  copied: "Copied",
  waitingFor: (wallet: string | null) => `Waiting for ${wallet ?? "your wallet"}…`,
  approveIn: (wallet: string | null) => `Approve in ${wallet ?? "your wallet"}`,
  noAnswer: "No answer",
  newCode: "Show a new code",
  noCode: "Couldn't make a code",
  noCodeBody: "The pairing service didn't answer",
  getApp: (wallet: string) => `Get ${wallet}`,
  failedTitle: "Connection didn't finish",
  failedBody: "Try again, following the steps in your wallet.",
  tryAgain: "Try again",
  offline: "Offline · wallets connect when you're back",
  isThisYou: "Is this you?",
  /** The wallet is on a chain that isn't Hedera: how `wallet-wrong-network` names it. */
  anotherNetwork: "another network",
  switchAppTo: (network: string) => `Switch the app to ${network}`,
  otherChain: "another network",
  switched: (account: string) => `Switched to ${account}`,
  connected: (account: string) => `Connected ${account}`,
  disconnected: "Disconnected",
} as const;

export const ACCOUNT = {
  copyId: "Copy account ID",
  copyAddress: "Copy EVM address",
  copied: "Copied",
  testBadge: "Test account",
  totalValue: "Total value",
  balances: "Balances",
  receive: "Receive",
  send: "Send",
  getTestFunds: "Get test funds",
  viewPortfolio: "View portfolio",
  disconnect: "Disconnect",
  switchWallet: "Switch wallet",
  addWallet: "Add another wallet",
  walletMenu: "Wallet",
  spendingLimits: "Spending limits",
  exportKey: "Export key",
  useTestAccount: "Use your test account",
  readFailed: "Couldn't read your balances · Retry",
  lastRead: (time: string) => `Offline · last read at ${time}`,
  retry: "Retry",
  onHashScan: "View on HashScan",
  cantHold: "Can't hold USDC yet",
  faucetHbar: "Test HBAR · Hedera faucet",
  faucetUsdc: "Test USDC · Circle faucet",
} as const;

/** The test account (flows/money.md §2), Testnet only. */
export const TEST_ACCOUNT_COPY = {
  offerTitle: "Your own test account",
  grant: (amount: number, symbol: string) => `${amount} test ${symbol}`,
  offerLine: "Hedera Testnet · free · the key stays in this browser",
  /** `{terms}` and `{privacy}` become links. */
  legal: "By creating one you agree to the {terms} and {privacy}",
  refusedTitles: {
    "test-funds-out": "Test accounts paused",
    "test-account-limit": "You already have one",
    "test-account-ip-limit": "No more test accounts today",
  },
  create: "Create",
  connectInstead: "Connect a wallet instead",
  creatingTitle: "Making your test account",
  steps: {
    key: "Making your key in this browser",
    account: "Creating your Hedera account",
    funds: "Adding test HBAR and USDC",
  },
  fundedTitle: "You're funded",
  callFirst: "Call your first round",
  /** The toast when the account turns ready after its modal was closed. */
  fundedToast: (accountId: string, usdcMissing: boolean) =>
    usdcMissing
      ? `${accountId} is ready with test HBAR · test USDC is out for now`
      : `${accountId} is ready with test HBAR and USDC`,
  openFunded: "Open",
  failedTitle: "Your test account didn't finish",
  retry: "Try again",
  outShort: "Test funds are out for now",
  usdcMissing: "Test USDC is out for now. Your account has HBAR; Circle's faucet gives test USDC.",
  circleFaucet: "Get USDC from Circle",
  keepTitle: (wallet: string) => `Move your test account's funds to ${wallet}?`,
  keepBody:
    "Your test HBAR and USDC go to the wallet you just connected. The test account stays in this browser.",
  keepMove: "Move",
  keepSeparate: "Keep separate",
  moved: (wallet: string) => `Test funds moved to ${wallet}`,
  usdcStayed: "USDC stayed: your wallet can't hold USDC yet",
  moveFailed: "Test funds didn't move",
  making: "Making your test account…",
  makingShort: "Creating…",
} as const;

export const READINESS = {
  offline: "You're offline · readiness shows again when you're back",
  title: "Ready to call",
  ready: "Ready",
  progress: (done: number, of: number) => `${done} of ${of}`,
  steps: {
    active: "Account active",
    fees: "HBAR for fees",
    usdc: "Can hold USDC",
    limit: "Spending limit",
  },
  done: {
    active: "Account active",
    usdc: "USDC allowed",
  },
  failed: (what: string) => `${what} didn't go through`,
  reconnect: "Reconnect",
} as const;

export const TOP_UP = {
  title: "Get test funds",
  body: (hbar: number, usdc: number) => `${hbar} test HBAR and ${usdc} test USDC, once a day.`,
  get: "Get test funds",
  sending: "Sending…",
  sent: "Test funds on the way",
  notYet: "One top-up a day · come back later",
  nextAt: (time: string) => `Next top-up at ${time}`,
} as const;

export const SEND = {
  title: "Send",
  token: "Token",
  amount: "Amount",
  max: "Max",
  available: (amount: string, symbol: string) => `${amount} ${symbol} available`,
  to: "To",
  toPlaceholder: "0.0.1234 or 0x…",
  checking: "Checking…",
  badFormat: "An account ID (0.0.1234) or an EVM address (0x…)",
  self: "That's this account",
  noAccount: "No Hedera account there yet · HBAR sent there creates it",
  noAccountToken: "No Hedera account there yet · send HBAR first",
  cantHold: (token: string) =>
    `That account can't hold ${token} yet · its owner allows ${token} in their wallet first`,
  found: (token: string) =>
    token === "HBAR" ? "Hedera account found" : `Hedera account · can receive ${token}`,
  unknown: "Couldn't check that account · Retry",
  tooMuch: "More than you have",
  enterAmount: "Enter an amount",
  enterRecipient: "Enter who it goes to",
  cantSend: "Can't send there",
  sendHbarInstead: "Send HBAR instead",
  nothingToSend: "Nothing to send yet",
  seeActivity: "See it in Activity",
  done: "Done",
  offline: "You're offline",
  review: "Review",
  reviewTitle: "Review",
  youSend: "You send",
  toLabel: "To",
  fromLabel: "From",
  networkLabel: "Network",
  feeLabel: "Network fee",
  feeValue: "Under $0.01, in HBAR",
  confirm: "Send",
  back: "Back",
  sent: (amount: string, symbol: string, to: string) => `Sent ${amount} ${symbol} to ${to}`,
  failed: "Send didn't go through",
} as const;

/**
 * The shared money flow's words (flows/00-shared-money-flow.md): every action, on every page, says its state the same
 * way. Never "failed" while Hedera simply hasn't answered yet.
 */
export const FLOW = {
  wallet: (wallet: string) => `Confirm in ${wallet}`,
  signing: "Signing in this browser",
  /** Under a step whose label already names the wallet ("Confirm your call in MetaMask"). */
  awaitingSignature: "Waiting for your signature",
  accepted: (seconds: number) => `Sent · waiting for Hedera · ${seconds} s`,
  unknown: "Hedera hasn't confirmed yet · checking",
  unknownBody: "Nothing will be sent again while it checks. You can close this.",
  rejected: "Declined · nothing was sent",
  nothingCharged: "Nothing was charged",
  feeCharged: "The network fee was charged · nothing else moved",
  nothingSent: "Nothing was sent",
  checkingLast: (what: string) => `Checking your last ${what}`,
  what: {
    "allow-usdc": "USDC allowance",
    "spending-limit": "spending limit change",
    send: "send",
    "keep-my-work": "move",
    call: "call",
    "sell-back": "sell-back",
    fill: "fill",
    collect: "collect",
    "stake-back": "refund",
    "agent-limits": "agent limits",
    "agent-revoke": "agent revoke",
    "dca-open": "DCA plan",
    "dca-gas": "backstop deposit",
    "dca-stop": "plan stop",
    "orders-grant": "order grant",
    "orders-hbar": "HBAR for sells",
    "order-cancel": "order cancel",
  } as Record<string, string>,
  tryAgain: "Try again",
  onHashScan: "HashScan",
} as const;

/** Portfolio (`/portfolio`): what you hold and everything you did; your calls join with markets, agents with S03. */
export const PORTFOLIO = {
  title: "Portfolio",
  line: "What you hold, and everything you sent, allowed and called",
  tabs: { overview: "Overview", calls: "Calls", orders: "Orders", activity: "Activity" },
  totalValue: "Total value",
  tokens: "Tokens",
  columns: { token: "Token", amount: "Amount", value: "Value" },
  cantHold: "Can't hold it yet",
  latest: "Recent activity",
  connectTitle: "Connect a wallet to see your portfolio",
  connectBody: "Or start with a test account: no wallet, funded with test money.",
  getStarted: "Get started",
  reconnecting: "Reconnecting your wallet…",
  noAccount: "This address has no Hedera account yet",
  readFailed: "Couldn't read this account · try again",
  /** The value chart's spans, and what the change beside the total covers in each. */
  ranges: { "1D": "1D", "1W": "1W", All: "All" },
  rangeLabel: "Time range",
  over: { "1D": "past 24 h", "1W": "past week", All: "since it started" },
  chartLabel: (span: string, from: string, to: string) => `Total value ${span}: from ${from} to ${to}`,
  chartFailed: "Couldn't read your value over time",
  chartYoung: "Your value over time shows here once the account is an hour old",
  /** Said to screen readers before the change, which shows its direction as a caret. */
  rose: "Up",
  fell: "Down",
} as const;

/** Activity: each action as a row (panel and `/portfolio/activity`), in the person's words. */
export const ACTIVITY = {
  title: "Activity",
  latest: "Activity",
  viewPortfolio: "View portfolio",
  seeAll: "See all activity",
  empty: "Nothing yet",
  emptyBody: "What you send, allow and call shows here, with its HashScan link.",
  emptyFiltered: "Nothing of this kind yet",
  pending: (count: number) => `${count} pending`,
  loadFailed: "Activity didn't load",
  retry: "Try again",
  loadingMore: "Loading more",
  connect: "Connect a wallet to see your portfolio",
  filters: {
    all: "All",
    send: "Sends",
    "spending-limit": "Spending limits",
    "allow-usdc": "USDC",
    "keep-my-work": "Moves",
    call: "Calls",
    "sell-back": "Sell-backs",
    collect: "Collects",
  },
  columns: { type: "Type", what: "What", amount: "Amount", by: "By", time: "Time" },
  /** The row's title by action and how it ended. */
  rows: {
    send: { open: "Sending", done: "Sent", failed: "Send failed", stopped: "Send" },
    "allow-usdc": {
      open: "Allowing USDC",
      done: "Allowed USDC",
      failed: "Allow USDC failed",
      stopped: "Allow USDC",
    },
    "spending-limit": {
      open: "Changing spending limit",
      done: "Spending limit set",
      failed: "Limit change failed",
      stopped: "Spending limit change",
    },
    revoke: {
      open: "Revoking spending limit",
      done: "Spending limit revoked",
      failed: "Revoke failed",
      stopped: "Revoke spending limit",
    },
    "keep-my-work": {
      open: "Moving test funds",
      done: "Moved test funds",
      failed: "Move failed",
      stopped: "Move test funds",
    },
    call: { open: "Calling", done: "Called", failed: "Call failed", stopped: "Call" },
    "sell-back": {
      open: "Selling back",
      done: "Sold back",
      failed: "Sell-back failed",
      stopped: "Sell back",
    },
    fill: { open: "Filling your call", done: "Filled your call", failed: "Fill failed", stopped: "Fill" },
    collect: { open: "Collecting", done: "Collected", failed: "Collect failed", stopped: "Collect" },
    "stake-back": {
      open: "Getting your stake back",
      done: "Stake back",
      failed: "Refund failed",
      stopped: "Get my stake back",
    },
    "agent-limits": {
      open: "Setting agent limits",
      done: "Agent limits set",
      failed: "Agent limits failed",
      stopped: "Set agent limits",
    },
    "agent-revoke": {
      open: "Revoking agent",
      done: "Agent revoked",
      failed: "Revoke failed",
      stopped: "Revoke agent",
    },
    "dca-open": {
      open: "Opening the plan",
      done: "Plan open",
      failed: "Opening the plan failed",
      stopped: "Open the plan",
    },
    "dca-gas": {
      open: "Adding HBAR for the backstop",
      done: "Backstop deposit added",
      failed: "Adding HBAR failed",
      stopped: "Add HBAR",
    },
    "dca-stop": {
      open: "Stopping the plan",
      done: "Plan stopped",
      failed: "Stopping failed",
      stopped: "Stop the plan",
    },
    "orders-grant": {
      open: "Setting the grant",
      done: "Grant set",
      failed: "Grant failed",
      stopped: "Set the grant",
    },
    "orders-hbar": {
      open: "Moving HBAR for sells",
      done: "HBAR for sells updated",
      failed: "HBAR for sells failed",
      stopped: "HBAR for sells",
    },
    "order-cancel": {
      open: "Cancelling the order",
      done: "Order cancelled",
      failed: "Cancel failed",
      stopped: "Cancel",
    },
    /** The House paid a win, or refunded a voided round, in its own sweep: read from the chain. */
    paid: { open: "Paying your win", done: "Win paid", failed: "Payment failed", stopped: "Payment" },
    refunded: { open: "Refunding", done: "Stake refunded", failed: "Refund failed", stopped: "Refund" },
  } as Record<string, { open: string; done: string; failed: string; stopped: string }>,
  other: { open: "Working", done: "Done", failed: "Failed", stopped: "Stopped" },
  to: (who: string) => `to ${who}`,
  vault: "for the Kakehiki vault",
  account: "this account",
  rejected: "Declined · nothing was sent",
  expired: "Nothing was sent",
  checking: "Checking with Hedera",
  /** A live call or sale the House didn't fill: the transaction went through, the call or sale didn't happen. */
  callNotFilled: "Not filled · your stake came back",
  callExpired: "No fill in time · your stake came back",
  saleNotFilled: "Not filled · your call stays open",
  saleExpired: "No fill in time · your call stays open",
  by: { person: "You", test_account: "Test account", agent: "Agent", house: "House", keeper: "Keeper" },
  onHashScan: "View on HashScan",
} as const;

/** A Hedera result code in plain words; codes not listed keep their name. */
const FAILURES: Record<string, string> = {
  INSUFFICIENT_PAYER_BALANCE: "Not enough HBAR for the network fee",
  INSUFFICIENT_ACCOUNT_BALANCE: "Not enough HBAR",
  INSUFFICIENT_TOKEN_BALANCE: "Not enough of that token",
  TOKEN_NOT_ASSOCIATED_TO_ACCOUNT: "That account can't hold this token yet",
  TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT: "This account can already hold it",
  INVALID_SIGNATURE: "The signature didn't match this account",
  TRANSACTION_EXPIRED: "It waited too long in the wallet and expired",
  CONTRACT_REVERT_EXECUTED: "The contract refused it",
  INSUFFICIENT_GAS: "It ran out of gas",
  INVALID_ACCOUNT_ID: "That account doesn't exist",
  ACCOUNT_DELETED: "That account was deleted",
  DUPLICATE_TRANSACTION: "It was already sent",
  NOT_EXECUTED: "Nothing was sent",
  NOT_SENT: "Nothing was sent",
  NOT_THIS_ACCOUNT: "That transaction belongs to another account",
};

export function failureCopy(code: string | null): string {
  if (!code) return FLOW.nothingSent;
  return FAILURES[code] ?? `Hedera refused it · ${code}`;
}

export const RECEIVE = {
  title: "Receive",
  accountId: "Account ID",
  evmAddress: "EVM address",
  only: (network: string) => `Send only on Hedera ${network}`,
} as const;

export const EXPORT_KEY = {
  title: "Export key",
  warning: "Testnet only · anyone with this key controls the account",
  toHashPack: "Take it to HashPack",
  hashPackSteps: [
    "In HashPack, choose Import account",
    "Pick Private key, then ECDSA",
    "Paste the key below",
  ],
  showOnce: "Show key once",
  hide: "Hide key",
  copyKey: "Copy key",
  derLabel: "Private key (DER)",
  rawLabel: "Private key (hex, for MetaMask too)",
  missing: "This browser no longer has the key",
} as const;

export const SPENDING = {
  title: "Spending limits",
  vault: "The Kakehiki vault",
  vaultHint: "Takes your stake when you call a round",
  current: (amount: string) => `Up to ${amount} USDC`,
  none: "No limit set",
  change: "Change",
  set: "Set limit",
  revoke: "Revoke",
  custom: "Custom",
  /** One unit on the screen: the chips, the input and the button all read USDC. */
  preset: (amount: number) => `${amount}`,
  inUsdc: "In USDC",
  overHoldings: "More than you hold · the vault can only take what you call",
  confirm: (amount: string) => `Allow ${amount} USDC`,
  revokeConfirm: "Revoke in wallet",
  signIn: (wallet: string) => `Confirm in ${wallet}`,
  done: (amount: string) => `Spending limit set to ${amount} USDC`,
  revoked: "Spending limit revoked",
  failed: "The spending limit didn't change",
  cancel: "Cancel",
  agentsLater: "Each agent's budget shows here once you make one.",
} as const;

export const BELL = {
  label: "Notifications",
  labelUnread: (n: number) => `Notifications, ${n} unread`,
  title: "Notifications",
  emptyTitle: "Nothing yet",
  emptyBody: "Results, your agents' asks and guardian warnings show up here.",
  markAllRead: "Mark all read",
  pause: "Pause alerts 15 min",
  pausedUntil: (time: string) => `Alerts paused until ${time}`,
  pausedNote: "Risk warnings still show.",
  resume: "Resume",
  open: "Open",
  waiting: "Waiting for you",
  askTitle: (agent: string) => `${agent} wants to`,
  askLeft: (left: string) => `${left} left to answer`,
} as const;

export const PANEL = {
  title: "Account",
  settings: "Settings",
  back: "Back",
  close: "Close",
} as const;

export const SETTINGS = {
  title: "Settings",
  preferences: "Preferences",
  theme: "Theme",
  themes: { light: "Light", dark: "Dark", system: "System" },
  hideAmounts: "Hide amounts",
  hideAmountsHint: "Balances and values show as dots",
  sounds: "Sounds",
  soundsHint: "A win plays a sound",
  network: "Network",
  account: "Account",
  logOut: "Disconnect",
  logOutHint: "This wallet only; your settings stay",
  notifications: "Agent notifications",
  notificationsHint: {
    off: "Your agents' asks, with Approve and Decline, on this device",
    on: "On for this wallet on this device",
    "other-account": "On for another wallet on this device · switch it here",
    denied: "Blocked in this browser's settings",
    unsupported: "This browser can't show notifications · add Kakehiki to your home screen first on iPhone",
  },
  notificationsFailed: "Couldn't turn them on",
} as const;

export const PALETTE = {
  title: "Search",
  inputLabel: "Search pages, settings and networks",
  placeholder: "Search Kakehiki",
  groups: { places: "Go to", settings: "Settings", network: "Network" },
  empty: "No results found.",
  current: "Current",
  open: "Open",
  close: "Close",
  themeTo: (name: string) => `${name} theme`,
  hideAmounts: "Hide amounts",
  showAmounts: "Show amounts",
  soundsOff: "Turn sounds off",
  soundsOn: "Turn sounds on",
  openSettings: "Open settings",
  /** Words each command is also found by; not shown. Every settings command answers "settings". */
  keywords: {
    theme: "settings theme appearance mode",
    amounts: "settings privacy balances amounts",
    sounds: "settings sound audio",
    settings: "preferences",
    network: "network testnet mainnet chain",
  },
} as const;

/**
 * The places that open in a later stage, until then saying in one line what each will do (acceptance S02, Shell):
 * the tab is there from the start, so the nav never changes shape under a returning visitor.
 */
export const PLACES_AHEAD = {
  cta: "Go to Markets",
  agents: {
    title: "Agents",
    line: "Opening soon: make agents that call rounds and run DeFi jobs for you, within the limits you set.",
  },
  borrow: {
    title: "Borrow",
    line: "Opening soon: borrow USDC against your HBAR, with a guardian agent watching the loan.",
  },
  treasury: {
    title: "Treasury",
    line: "Opening soon: shared money that moves only when enough of its owners sign.",
  },
} as const;

export const SYSTEM = {
  notFoundTitle: "This page doesn't exist",
  notFoundBody: "The link may be old, or the page has moved.",
  errorTitle: "Something broke on our side",
  errorBody: "Nothing was sent. Calls already placed and agents already running carry on as usual.",
  retry: "Retry",
  backToMarkets: "Go to Markets",
  /** An action that needs the network, while the browser is offline: its name stays, the reason follows. */
  offline: "Offline",
  offlineAction: (action: string) => `${action} · Offline`,
  digest: (id: string) => `Reference ${id}`,
} as const;

/** Markets (Home) and the series cards (surfaces/web.md §Markets). Refusals come from the graph. */
export const MARKETS = {
  title: "Markets",
  cadence: { "5m": "5 min", "15m": "15 min" } as const,
  cadenceLabel: "Round length",
  all: "All",
  upOrDown: (asset: string) => `${asset} up or down`,
  live: "Live",
  endsIn: (time: string) => `ends in ${time}`,
  priceToBeat: "Price to beat",
  livePrice: "Live price",
  openingPrice: "Opening price…",
  noPrice: "No price yet",
  up: "Up",
  down: "Down",
  pays: (multiple: string) => `pays ${multiple}`,
  cents: (cents: string) => cents,
  /** The quiet line under a card's buttons: what they buy and what comes next. */
  nextRound: (time: string) => `Next ${time}`,
  /** What the buttons buy, then the live round's state: two rounds, each named. */
  forRound: (time: string) => `Buys the ${time} round`,
  liveOpensIn: (s: number) => `the live round opens in about ${s} s`,
  liveOpensSoon: "the live round opens in a moment",
  /** An untraded round's opening price is recorded when someone asks (D46): Open live entries on its ticket. */
  liveOnRequest: "the live round opens when anyone asks",
  liveClosed: "the live round has closed",
  calls: (n: number) => (n === 1 ? "1 call" : `${n} calls`),
  latestCalls: "Latest calls",
  latestCallsBlurb: "Every call on the market, as it lands",
  noCalls: "No calls yet this hour",
  noCallsBody: "Rounds run every 5 minutes whether anyone calls or not.",
  /** "BTC 5 min 10:40": the round a call is in. */
  callRound: (asset: string, cadence: string, time: string) => `${asset} ${cadence} ${time}`,
  you: "You",
  filledByHouse: "Filled by the House",
  /** A card's stop when the hero above already says it in full (a hold, a pause): said once, not on every card. */
  stopSaidAbove: "Not taking calls · see above",
  house: "House",
  lane: { live: "live", next: "next" } as const,
  notUpdating: (age: string) => `Not updating · last update ${age} ago`,
  /** The hero's badge while its live price is older than it should be, in place of "Live". */
  delayed: "Delayed",
  retry: "Retry",
  loadFailed: "Couldn't load the markets",
  loadFailedBody: "Prices and rounds are back as soon as the server answers.",
  seeSeries: (asset: string, cadence: string) => `${asset} ${cadence} rounds`,
  /** The chart's crosshair: a candle's prices, and how far a price is from the price to beat. */
  ohlc: (open: string, high: string, low: string, close: string) => `O ${open} H ${high} L ${low} C ${close}`,
  vsLine: "vs line",
  /** A call an agent made, until agents have names (S03). */
  agentCall: (who: string) => `Agent ${who}`,
  /** The round chart's faces, for screen readers. */
  callsOnRound: (n: number) => (n === 1 ? "1 call on this round" : `${n} calls on this round`),
} as const;

/** A series page (`/markets/btc/5m`): one series' live round, its chart, the ticket and its history. */
export const SERIES = {
  title: (asset: string, cadence: string) => `${asset} up or down · ${cadence}`,
  crumb: "Markets",
  startsIn: (time: string) => `starts in ${time}`,
  /** Under the price to beat: what the side that's behind needs. */
  upNeeds: (delta: string) => `Up needs ${delta}`,
  downNeeds: (delta: string) => `Down needs ${delta}`,
  tied: "Level with the price to beat · Up wins a tie",
  waitingClose: (time: string) => `Waiting for the ${time} price`,
  won: (side: string) => `${side} won`,
  stampAt: (price: string, time: string) => `${price} at ${time}`,
  refunded: "Refunded",
  refundedWhy: (time: string) => `No oracle price at ${time} · every amount refunded`,
  previous: "Last round",
  chart: {
    range: "Chart range",
    round: "Round",
    style: "Chart style",
    line: "Line",
    candles: "Candles",
    loading: "Loading history",
    failed: "History didn't load",
    retry: "Retry",
  },
  tabs: { past: "Past rounds", activity: "Activity", about: "About" },
  tabsLabel: "Series history",
  past: {
    round: "Round",
    open: "Opening price",
    close: "Closing price",
    result: "Result",
    proof: "Proof",
    up: "Up won",
    down: "Down won",
    refunded: "Refunded",
    waiting: "Waiting",
    noPrice: "No price",
    onChain: (n: number) => (n === 1 ? "1 call · settled on chain" : `${n} calls · settled on chain`),
    open_: "Settling",
    quiet: "No calls · from the archived proof",
    feedOnly: "No calls · price feed only",
    older: "Older rounds",
    loading: "Loading rounds",
    failed: "Past rounds didn't load",
    empty: "No finished rounds yet",
    emptyBody: "Each round shows here once its closing price is in.",
  },
  activityEmpty: "No calls on this series yet",
  activityEmptyBody: "Calls by people and agents show here as they land.",
  about: {
    title: "How a round works",
    body: "Each round asks one thing: is the price at the end at or above the price at the start? Both prices are Supra oracle prices, checked on chain. A side costs what the House quotes (5¢–95¢ a share) and pays $1 a share if right; Up wins a tie.",
    house: "The House and its limits",
    docs: "How prices and payouts work",
  },
  yourCalls: "Your calls",
  notFound: "No such market",
  loadFailed: "Couldn't load this market",
} as const;

/** A round's proof (from any result): both prices with every record of them, Chainlink beside, and Verify (A4). */
export const PROOF = {
  title: "Round proof",
  description: (round: string, zone: string) =>
    `${round} · times ${zone} · Verify checks every record against Hedera from your browser`,
  open: "Opening price",
  close: "Closing price",
  observed: (time: string) => `Supra · ${time}`,
  feedAt: (time: string) => `Price feed · ${time}`,
  /** Said once, under the result, when neither price has a signed proof (a round nobody traded, not archived). */
  feedOnly: "Price feed only · no signed proof was kept for these seconds",
  supraRound: (round: string) => `round ${round}`,
  chain: "Recorded by PriceGate",
  chainBand: "Checked against Chainlink on chain",
  chainNoBand: "Chainlink was over a day old: band skipped",
  archived: "Archived proof",
  /** No archive for a second: "Not kept" in its card, and once under the result what Verify goes on instead. */
  archiveNone: "Not kept",
  archiveNoneNote:
    "Our archiver kept no copy of these prices: Verify checks PriceGate's record against the settlement instead",
  hcsFull: (topic: string, seq: number) => `Full proof on HCS · ${topic} #${seq}`,
  hcsHash: (topic: string, seq: number) => `Proof hash on HCS · ${topic} #${seq}`,
  hcsPending: "Going to HCS",
  chainlink: "Chainlink then",
  chainlinkLine: (round: string, price: string, bps: number | null) =>
    `#${round} · ${price}${bps === null ? "" : ` · ${bpsText(bps)} apart`}`,
  chainlinkMissing: "Couldn't read",
  missing: "Not recorded",
  settle: "Settle transaction",
  voided: "Refund transaction",
  notTraded:
    "No calls in this round, so nothing settled on chain: the result follows from the two prices above.",
  notFinished: "Not settled yet",
  result: "Result",
  verify: "Verify",
  verifyAgain: "Verify again",
  verifying: "Checking on Hedera…",
  matches: "Matches Hedera",
  differs: "Doesn't match Hedera",
  /** Verify had nothing it could check (no record on Hedera for either price). */
  nothingToCheck: "Nothing on Hedera to check for this round",
  unreachable: "Couldn't reach Hedera's mirror node",
  notInProof: "The signed proof has no price for this pair at this second",
  priceDiffers: (seen: number, shown: number) => `Hedera has ${seen}, the page showed ${shown}`,
  proofDiffers: "The proof on HCS isn't this proof",
  wrongMessage: "That HCS message is for another boundary",
  noEvent: "The transaction has no matching event",
  loading: "Loading the proof",
  loadFailed: "The proof didn't load",
  hashscan: "HashScan",
  checks: {
    signed: (which: string) => `${which}: in Supra's signed proof`,
    hcs: (which: string) => `${which}: archived on HCS`,
    chain: (which: string) => `${which}: recorded on chain`,
    settled: "Settled on chain with these prices",
    voided: "Refunded on chain",
    result: "Result follows from the two prices",
  },
} as const;

/** The review before a call (flows/trade.md "States of one call"): what you're asked to sign, then how it went. */
export const REVIEW = {
  title: "You're calling",
  amountLine: (side: string, asset: string, window: string) => `${side} · ${asset} ${window}`,
  network: "Network",
  account: "Account",
  price: "Price",
  held: (s: number) => `Held ${s} s`,
  pays: "Pays",
  youGet: (side: string) => `You get if ${side}`,
  maxLoss: "Max loss",
  fee: "Network fee",
  feeLine: (hbar: string, usd: string) => `≈ ${usd} · ${hbar} HBAR`,
  feeOpens: "this call opens the round",
  feeUnknown: "Couldn't read it · about 0.5 HBAR",
  limitLeft: "Spending limit left",
  liveTerms: (limit: string) =>
    `Fills at the oracle's next price, up to ${limit} · past that your stake comes back`,
  nextTerms: (least: string) =>
    `You get at least ${least} if right · if the price moves more first, nothing is sent`,
  /** The step list (Uniswap's progress list): its heading, its counter, and each step in the signer's words. */
  stepsHead: {
    wallet: "Continue in your wallet",
    test: "Sending from your test account",
    fill: "Waiting for the fill",
    ahead: (n: number) => `${n} steps in your wallet`,
  },
  stepOf: (i: number, n: number) => `Step ${i} of ${n}`,
  steps: {
    allow: (wallet: string | null) => (wallet ? `Allow USDC in ${wallet}` : "Allow USDC"),
    limit: (amount: string, wallet: string | null) =>
      wallet ? `Approve spending up to ${amount} in ${wallet}` : `Set spending up to ${amount}`,
    call: (wallet: string | null) => (wallet ? `Confirm your call in ${wallet}` : "Send your call"),
    fill: "The house fills it at the oracle's next price",
    fillWaiting: "Still waiting for the House",
  },
  oneTime: "One-time",
  callButton: (side: string) => `Call ${side}`,
  checking: "Checking with Hedera…",
  useNewPrice: "Use new price",
  fillMyself: "Fill it myself",
  fillFee: (hbar: string) => `≈ ${hbar} HBAR fee`,
  fillMyselfWhy: "Anyone may fill it with the oracle's signed price from its window; this page kept one",
  fillNoProof: "This page didn't catch a price from the request's window",
  backIn: (s: number) => `Back in full in ${s} s if nobody fills it`,
  done: "Done",
  close: "Close",
  tryAgain: "Try again",
  called: (side: string, amount: string, asset: string, window: string) =>
    `Called ${side} · ${amount} · ${asset} ${window}`,
  calledBody: (payout: string, side: string) => `You get ${payout} if ${side}`,
  filledBody: (cents: string, payout: string, side: string) =>
    `Filled at ${cents} · you get ${payout} if ${side}`,
  partly: (cost: string, cents: string, refund: string, cap: string) =>
    `Filled ${cost} at ${cents} · ${refund} back in your wallet · the House pays at most ${cap} on one call`,
  notFilled: (amount: string) =>
    `Not filled: the price moved past your limit · ${amount} is back in your wallet`,
  diverged: (amount: string) =>
    `Not filled: the oracle and Chainlink disagreed at the fill · ${amount} is back in your wallet`,
  expired: (amount: string) => `Nobody filled it in 20 s · ${amount} is back in your wallet`,
  failed: "Your call didn't go through",
  refusedBy: (name: string) => `The market refused it (${name}) · nothing was sent`,
  unreachable: "Couldn't reach Hedera to check the call · nothing was sent",
  fillFailed: "Your fill didn't go through · the House or the archiver may still fill it",
} as const;

/** Selling a live call back to the House (flows/trade.md "Selling back"): its review, its steps and how it ended. */
export const SELL = {
  title: "You're selling back",
  open: (amount: string) => `Sell back · ${amount}`,
  price: "House buys at",
  youGet: "You get now",
  giveUp: (side: string) => `You'd get if ${side}`,
  terms: (least: string) =>
    `At least ${least} · if the price falls more than 2¢ first, you keep your position`,
  button: (amount: string) => `Sell back · ${amount}`,
  notYet: "Selling back opens once the opening price is final",
  notOpen: "This call is already settled or sold",
  steps: {
    sell: (wallet: string | null) => (wallet ? `Confirm the sale in ${wallet}` : "Send the sale"),
    fill: "The house buys it at the oracle's next price",
  },
  lapse: (s: number) => `If nobody buys it in ${s} s, you keep your position`,
  sold: (amount: string) => `Sold back · ${amount} to your wallet`,
  soldBody: (cents: string, call: string) => `At ${cents} · ${call}`,
  failed: "Your sale didn't go through",
} as const;

/** Sharing a call's card. */
export const SHARE = {
  copy: "Copy image",
  copied: "Copied · paste it anywhere",
  copyFailed: "This browser won't copy images · use Download",
  download: "Download",
  more: "More…",
  onX: "Post on X",
  failed: "The card didn't load · try again",
  text: (side: string, asset: string, window: string, won: boolean) =>
    `Called ${side} on ${asset} ${window} and ${won ? "won" : "lost"} · on Kakehiki, settled on Hedera`,
  textOpen: (side: string, asset: string, window: string) =>
    `Called ${side} on ${asset} ${window} · on Kakehiki, settled on Hedera`,
} as const;

/** "Your calls": the chips under the chart, Portfolio's Calls, and the result toasts (flows/trade.md "Results"). */
export const CALLS = {
  title: "Your calls",
  starts: (time: string) => `Starts ${time}`,
  getIf: (amount: string, side: string) => `You get ${amount} if ${side}`,
  worth: (amount: string) => `Worth ${amount} now`,
  selling: "Selling back · waiting for the House",
  waitingPrice: (time: string) => `Result in about a minute · waiting for the ${time} price`,
  recorded: (s: number) => `Closing price recorded · final in ${s} s`,
  settling: "Closing price final · settling",
  stuck: "No result recorded · collecting finishes the round",
  stamp: { won: "Won", lost: "Lost", refunded: "Refunded", sold: "Sold", voided: "Voided" },
  paid: (amount: string) => `${amount} paid to your wallet`,
  toCollect: (amount: string) => `${amount} to collect`,
  /** The minute after settlement while the House pays winners itself (Decision 5). */
  paying: (amount: string) => `Paying ${amount} to your wallet…`,
  acceptsNow: "Payment waiting · your account accepts USDC now",
  lost: (amount: string) => `${amount} called`,
  soldFor: (amount: string) => `${amount} to your wallet`,
  refunded: (amount: string) => `${amount} back in your wallet`,
  result: (side: string, price: string, time: string) => `${side} won · ${price} at ${time}`,
  collect: (amount: string) => `Collect ${amount}`,
  collectAll: (n: number, amount: string) => `Collect all · ${amount}${n > 1 ? ` · ${n} calls` : ""}`,
  finish: "Collect",
  stakeBack: "Get my stake back",
  collectTo: "Collect to another address",
  proof: "Proof",
  share: "Share",
  byAgent: (name: string) => `by ${name}`,
  seeAll: "See all in Portfolio",
  liveEnds: (time: string) => `Live · ends ${time}`,
  sellOnSeries: "Sell back",
  empty: "No calls yet",
  emptyBody: "Your calls on every series show here, with their results.",
  emptyFiltered: "No calls of this kind yet",
  browse: "Browse markets",
  loadFailed: "Your calls didn't load · try again",
  loadingMore: "Loading more",
  /** Portfolio's Calls: its filters and columns. */
  filters: { all: "All", open: "Open", won: "Won", lost: "Lost", sold: "Sold", refunded: "Refunded" },
  columns: { call: "Call", standing: "Where it stands", called: "Called" },
  /** Toasts, when a result lands and when collecting ends. */
  wonTitle: (side: string, asset: string, window: string) => `${side} won · ${asset} ${window}`,
  wonBody: (amount: string, paid: boolean) => (paid ? `${amount} paid to your wallet` : `Collect ${amount}`),
  lostTitle: (side: string, asset: string, window: string) => `${side} lost · ${asset} ${window}`,
  lostBody: (amount: string) => `${amount} called`,
  voidedTitle: (asset: string, window: string) => `Voided · ${asset} ${window}`,
  collected: (amount: string) => `Collected ${amount}`,
  stakeBackDone: (amount: string) => `${amount} back in your wallet`,
  collectFailed: "Collecting didn't go through",
  notOver: "Its closing price isn't final yet · try again in a minute",
  /** Collect to another address. */
  to: {
    title: "Collect to another address",
    body: (amount: string) =>
      `Your ${amount} waits with the House. Name an account that accepts USDC and it's sent there.`,
    label: "Account ID or EVM address",
    placeholder: "0.0.12345 or 0x…",
    invalid: "Enter an account ID like 0.0.12345 or a 0x address",
    refused: "That account doesn't accept USDC · nothing was sent",
    button: (amount: string) => `Collect ${amount}`,
    done: (amount: string, to: string) => `Collected ${amount} to ${to}`,
  },
} as const;

/** "Needs you": what an account's calls wait on it for, one row per action (Portfolio, Markets home, account panel). */
export const NEEDS = {
  title: "Needs you",
  see: "Your calls",
  label: (n: number) => (n === 1 ? "1 call" : `${n} calls`),
  wins: (n: number, amount: string) => `${n === 1 ? "A win" : `${n} wins`} to collect ·\u00a0${amount}`,
  winsBody: "Paid in one transaction, straight to your wallet",
  voided: (n: number, amount: string) =>
    `${amount} stake from ${n === 1 ? "a voided round" : `${n} voided rounds`}`,
  voidedBody: (time: string) => `The refund runs on its own after ${time}, or take it now`,
  waiting: (amount: string) => `${amount} waiting with the House`,
  stuck: (n: number) => `${n === 1 ? "A call" : `${n} calls`} on a round nobody finished`,
  stuckBody: "Collecting finishes the round and pays what it owes",
} as const;

/** The ticket (right rail, or a bottom sheet on phones): side, amount, what you get, and one button. */
export const TICKET = {
  lane: "Round",
  live: "Live",
  next: (time: string) => `Next ${time}`,
  side: "Side",
  amount: "Amount",
  presets: ["+$0.25", "+$1", "+$5"] as const,
  max: "Max",
  youPay: "You pay",
  youGet: (side: string) => `You get if ${side}`,
  youGetRight: "You get if you're right",
  maxLoss: "Max loss",
  chance: (pct: number) => `${pct}% chance`,
  quiet: (spreadCents: string, time: string) =>
    `Price includes a ${spreadCents} house spread · entries close ${time}`,
  upOnTie: "Up also wins on no change",
  houseCan: (amount: string, side: string) => `House can take ${amount} more ${side}`,
  houseCanBoth: (up: string, down: string) => `House can take ${up} Up · ${down} Down`,
  limits: "Limits",
  /** The phone bar while the series can't take a call: it opens the ticket, which shows the fix. */
  seeWhy: "See why",
  /** The funded card's button when the test account was made from this ticket's Get started. */
  backToCall: "Back to your call",
  /** The label ladder (flows/trade.md): the first that applies. */
  label: {
    getStarted: "Get started",
    reconnect: "Reconnect HashPack",
    activate: "Activate account",
    chooseSide: "Choose Up or Down",
    enterAmount: "Enter an amount",
    notEnough: "Not enough USDC",
    paused: "Prices paused",
    callsPaused: "Calls paused",
    closed: "Entries closed",
    review: "Review",
  },
  /** A quiet live round (D46): its opening price goes on chain when someone asks. */
  openLive: "Open live entries",
  openLiveBody:
    "This round's opening price isn't on chain yet. Asking records it; live calls open about 30 s later.",
  opening: "Recording the opening price",
  openFailed: "Couldn't ask for the opening price · try again",
  liveIn: (s: number) => `Live entries open in about ${s} s`,
  checking: "Reading your account…",
  phone: { open: (side: string) => `Call ${side}` },
} as const;

/**
 * The House (`/house`, surfaces/web.md §House): its capital over time, its limits and exposure now, its safety checks
 * in words, its agent with the decisions it logged first on HCS, its books by day (R52, R55, R58), its settlements with
 * proofs, and its contracts. Refusals still come from the graph.
 */
export const HOUSE = {
  title: "House",
  heading: "The House",
  line: "Takes the other side of every call, from one vault on Hedera, run by its own agent",
  description:
    "The House's capital, limits, exposure, safety checks, daily books and settlements, each linked to Hedera.",
  crumb: "Markets",
  loading: "Loading the House",
  vaultFailed: "Couldn't read the vault",
  vaultFailedBody: "Its capital, limits and checks are back as soon as our index answers.",
  status: {
    taking: "Taking calls",
    holding: "Holding new risk",
    paused: "Paused",
    atLimit: "At its limit",
    notLive: "Not on Mainnet yet",
    unknown: "Not read yet",
    unread: "Couldn't read",
  },
  hold: {
    title: (reason: string) => `Holding new risk: ${reason}`,
    titleBare: "Holding new risk",
    float: (now: string, needs: number) => `HBAR float ${now}, needs ${needs}`,
    floatAt: (value: string, time: string, needs: number) => `HBAR float ${value} at ${time}, needs ${needs}`,
    loss: (value: string) => `vault down ${value} on its seed`,
    drawdown: (value: string) => `capital fell ${value} in 24 h`,
    other: (name: string, value: string, limit: string) => `${name} ${value}, needs ${limit}`,
    resumeFloat: (needs: number) => `Resumes over ${needs} HBAR, from settlement fees or a top-up`,
    resumeLoss: (pct: string) => `Resumes once the vault is down less than ${pct}`,
    resumeDrawdown: (pct: string) => `Resumes once capital is less than ${pct} off its 24 h high`,
    settle: "open calls still settle, pay and sell back",
    since: (time: string) => `Since ${time}`,
    record: (sequence: number) => `Decision #${sequence} on HCS`,
    noRecord: "Its reason is on the House agent's topic",
  },
  capital: "House capital",
  capitalHelp: "USDC in the vault less stakes in open rounds, waiting requests and what it owes",
  capitalHelpLabel: "What House capital counts",
  over: { "1D": "past 24 h", "1W": "past week", All: "since it opened" } as const,
  /** When a line starts inside its range (the vault or the account is younger than it): where it really starts. */
  overSince: (time: string, zone: string) => `since ${time} ${zone}`,
  ranges: { "1D": "1D", "1W": "1W", All: "All" } as const,
  rangeLabel: "Chart span",
  chartLabel: (over: string, from: string, to: string) => `House capital ${over}: from ${from} to ${to}`,
  chartFailed: "Couldn't read the capital's history from our index",
  chartYoung: "The chart fills in as the vault is read, about every 6 minutes",
  readAt: (ago: string) => `Read from the vault ${ago}`,
  stale: (time: string) => `Not updating · last read ${time}`,
  money: {
    cash: "USDC in the vault",
    reserved: "Held for open rounds",
    atStake: "Stakes in open rounds",
    owed: "Owed to winners",
    escrowed: "Waiting requests",
    free: "Free to withdraw",
    principal: "Seeded",
  },
  limits: {
    title: "Limits",
    perTrade: "Per call",
    perSide: "Per side, each round",
    openRisk: "Open risk, all rounds",
    minStake: "Smallest call",
    ofCapital: (pct: string) => `${pct} of capital`,
    fixed: "Fixed",
    inUse: (used: string, cap: string) => `${used} of ${cap} in use`,
  },
  exposure: {
    title: "Exposure now",
    asset: "Asset",
    ifUp: "If Up wins",
    ifDown: "If Down wins",
    none: "Nothing at stake in the live or next rounds",
    calls: (n: number) => (n === 1 ? "1 call" : `${n} calls`),
  },
  checks: {
    title: "Safety checks",
    blurb: "Payouts, refunds and sell-backs never stop",
    oracleFresh: (asset: string, s: number) => `${asset} · ${s}\u00a0s old`,
    oracleStale: (asset: string) => `${asset} over 5\u00a0s old: its calls paused`,
    oracleUnknown: (asset: string) => `${asset} not read yet`,
    prices: "Prices",
    vault: "Vault",
    chainlinkNear: (bps: number) => `${bpsText(bps)} from Chainlink`,
    chainlinkFar: (bps: number) => `${bpsText(bps)} from Chainlink: its calls paused`,
    chainlinkUnknown: "Chainlink not read yet",
    assetPaused: (asset: string) => `${asset} paused by the guardian`,
    drawdownOk: "Capital down less than 20% in 24 h",
    drawdownTripped: (time: string) => `Capital down 20% in 24 h: new calls paused until ${time}`,
    floorOk: "Capital above 70% of the seed",
    floorTripped: "Capital under 70% of the seed: new calls paused",
    seeded: (amount: string) => `Seeded with ${amount}`,
    unseeded: "Not seeded yet: no calls until it is",
    takingRisk: "House agent taking new risk",
    holding: "House agent holding new risk",
    running: "Running",
    guardianPaused: "Paused by the guardian for an update",
  },
  /** A rail card while its first read is on the way. */
  cardLoading: (title: string) => `Loading ${title}`,
  agent: {
    title: "House agent",
    blurb: "Logs every decision on HCS before it acts",
    account: "Account",
    topic: "Decision topic",
    float: "HBAR for network fees",
    floatRule: (low: number, critical: number) =>
      `Refills under ${low} HBAR · holds new risk under ${critical}`,
    usdc: "USDC",
    unread: "Couldn't read",
    failed: "Couldn't read the House agent from the mirror node",
    partFailed: "Couldn't read all of it from the mirror node",
    hbarChart: (over: string, from: string, to: string) =>
      `House agent's HBAR ${over}: from ${from} to ${to}`,
    hbarFrom: (from: string, over: string) => `From ${from} HBAR · ${over}`,
  },
  contracts: {
    title: "Contracts",
    version: (v: string) => `Version ${v}`,
    names: {
      RoundBook: "Rounds and calls",
      HouseVault: "Vault",
      PriceGate: "Prices",
      AgentPolicy: "Agent limits",
      LivePricing: "Live pricing",
    } as const,
    copy: (id: string) => `Copy ${id}`,
    copied: "Copied",
  },
  tabs: { books: "Ledger", settlements: "Settlements", decisions: "Decisions" },
  tabsLabel: "The House's records",
  books: {
    who: "Caller",
    previous: "Previous day",
    next: "Next day",
    today: "Today",
    soFar: "So far",
    asOf: (time: string) => `as of ${time}`,
    notUpdated: "Couldn't update",
    final: "Final",
    utc: "UTC day",
    /** Rows keep the viewer's clock: say which, once, beside the UTC day. */
    utcTimes: (zone: string) => `UTC day · times ${zone}`,
    groups: {
      opening: "Opening balances",
      closing: "Closing balances",
      now: (time: string) => `Balances now · ${time}`,
      trading: "Trading result",
      fees: "Fees received",
      funding: "Our own funding",
      swaps: "Swaps",
      costs: "Costs",
    } as const,
    outside: "Calls from outside",
    ours: "Calls from accounts we fund",
    oursNote: (calls: string) => `${calls} · not revenue`,
    count: (n: number) => (n === 1 ? "1 call" : `${n} calls`),
    settleFees: "Settlement fees",
    settleFeesNote: (rounds: string) => `${rounds} · paid by the vault to its agent`,
    rounds: (n: number) => (n === 1 ? "1 round" : `${n} rounds`),
    seeded: "Seeded the vault",
    deposits: "Capital into the vault",
    depositsNote: (n: number, outside: number) =>
      `${n === 1 ? "1 deposit" : `${n} deposits`} · ${outside === 0 ? "all from us" : `${outside} from outside`}`,
    topUps: "Top-ups",
    noTopUps: "None: it ran on what it earned",
    topUpsNote: (n: number, outside: number) =>
      `${n === 1 ? "1 top-up" : `${n} top-ups`} · ${outside === 0 ? "all from us" : `${outside} from outside`}`,
    bought: "Bought with its USDC",
    sold: "Sold into the pool",
    swaps: (n: number) => (n === 1 ? "1 swap" : `${n} swaps`),
    fees: "Network fees",
    kinds: {
      records: "Records on HCS",
      prices: "Opening and closing prices",
      rounds: "Rounds opened and settled",
      vault: "Vault changes",
      swaps: "Swaps",
      approvals: "Token approvals",
      backstops: "Refund backstops",
      transfers: "Transfers",
      other: "Other",
    } as const,
    txNames: {
      CONSENSUSSUBMITMESSAGE: "HCS message",
      CONTRACTCALL: "Contract call",
      ETHEREUMTRANSACTION: "EVM transaction",
      CRYPTOTRANSFER: "Transfer",
      CRYPTOAPPROVEALLOWANCE: "Allowance",
      TOKENASSOCIATE: "Token association",
      CRYPTOUPDATEACCOUNT: "Account update",
      CRYPTOCREATEACCOUNT: "Account created",
      CRYPTODELETEALLOWANCE: "Allowance removed",
      CONSENSUSCREATETOPIC: "Topic created",
      CONSENSUSUPDATETOPIC: "Topic update",
      CONTRACTCREATEINSTANCE: "Contract created",
      CONTRACTUPDATEINSTANCE: "Contract update",
      FILECREATE: "File created",
      FILEAPPEND: "File upload",
      FILEUPDATE: "File update",
      SCHEDULECREATE: "Scheduled transaction",
      SCHEDULESIGN: "Schedule signed",
      SCHEDULEDELETE: "Schedule deleted",
      TOKENDISSOCIATE: "Token removed",
      TOKENCLAIMAIRDROP: "Airdrop claimed",
      UTILPRNG: "Random number",
    } as Record<string, string>,
    times: (n: number) => (n === 1 ? "1 transaction" : `${n} transactions`),
    thinking: "Thinking cost",
    byRules: "The House decides by rules, no model",
    thinkingCost: (decisions: number, withModel: number) =>
      `${decisions} decisions · ${withModel} with a model`,
    thinkingPaid: "Paid on chain",
    thinkingDue: "Paid after the day ends",
    capital: "Vault's capital",
    agentHbar: "House agent's HBAR",
    agentUsdc: "House agent's USDC",
    usdcNote: "Settlement fees in, swaps out",
    dayStart: "At 00:00 UTC",
    dayEnd: "At 24:00 UTC",
    vaultRead: (time: string) => `The vault's reading at ${time}`,
    beforeVault: "Before this vault opened",
    beforeAgent: "Before this account opened",
    addsUp: "Adds up with the rows above",
    addsUpRounded: {
      usd: "Adds up · each row above drops its fraction of a cent",
      hbar: "Adds up · each row above drops its fraction of a hundredth",
    },
    openCalls: (amount: string) => `${amount} sits in calls open at either end`,
    deposited: (amount: string) => `with ${amount} deposited`,
    notInRows: (amount: string) => `${amount} HBAR isn't in these rows`,
    usdcNotInRows: (amount: string) => `${amount} isn't in these rows`,
    unreadBalance: "Couldn't read it",
    net: "Net for the day",
    netNote: "Trading result less costs · costs come out of the agent's HBAR, not the vault",
    netOutside: (amount: string) => `Outside calls only: ${amount}`,
    from: (who: string) => `From ${who}`,
    to: (who: string) => `To ${who}`,
    record: "Record on HCS",
    posted: (topic: string, seq: number) => `${topic} · #${seq}`,
    postsAt: (time: string) => `Posts at ${time} UTC, once the day has settled`,
    waiting: (minutes: number) =>
      `Not posted yet · the House agent posts finished days every ${minutes} minutes`,
    callsTitle: "Calls that finished",
    when: "Finished",
    round: "Round",
    stake: "Stake",
    ended: "Ended",
    forHouse: "For the House",
    end: { won: "Caller won", lost: "Caller lost", sold: "Sold back", refunded: "Refunded" } as const,
    fundingChip: { ours: "By us", outside: "Outside" } as const,
    noCalls: "No calls finished on this day",
    noCallsBody: "Rounds still ran: their costs are above.",
    /** A day with neither calls nor costs: the House's first, before any round ran. */
    noRoundsBody: "No rounds ran this day.",
    more: "Show more",
    loading: "Loading the ledger",
    failed: "Couldn't read the ledger from our index or the mirror node",
    txsFailed: "Couldn't read these from the mirror node",
  },
  settlements: {
    round: "Round",
    calls: "Calls",
    result: "Result",
    forHouse: "For the House",
    settled: "Settled",
    proof: "Proof",
    proofFor: (round: string) => `Proof for ${round}`,
    up: "Up",
    down: "Down",
    refunded: "Refunded",
    empty: "No rounds with calls have finished yet",
    emptyBody: "Each round with calls lands here when it settles, with its proof.",
    more: "Show more",
    loading: "Loading settlements",
    failed: "Couldn't read settled rounds from our index",
  },
  decisions: {
    blurb: "Each one is on the House agent's topic before it acts",
    zone: (zone: string) => `times ${zone}`,
    all: "All on HashScan",
    outcome: { act: "Acted", hold: "Held", blocked: "Blocked", asked: "Asked" } as const,
    execution: {
      done: "Done",
      failed: "Failed",
      refused: "Refused by the contract",
      skipped: "Skipped",
    } as const,
    pending: "Sending",
    actions: {
      set_sigma: "Volatility",
      set_spread: "Spread",
      set_skew: "Skew ceiling",
      set_tilt: "Tie tilt",
    } as Record<string, string>,
    /** What it set out to do, whatever came of it: the chip beside it says how it ended. */
    intents: {
      hold_new_risk: "Hold new risk",
      resume_new_risk: "Take new risk again",
      swap: "Refill its HBAR",
      pool_trade: "Trade the pool to the oracle",
      move_range: "Move its pool range",
      pay_thinking: "Pay for its thinking",
    } as Record<string, string>,
    checks: "Checks",
    passed: "Passed",
    failedCheck: "Failed",
    record: (n: number) => `#${n} on HCS`,
    empty: "No decisions yet",
    more: "Show more",
    loading: "Loading the House agent's decisions",
    failed: "Couldn't read the House agent's topic from the mirror node",
  },
} as const;
