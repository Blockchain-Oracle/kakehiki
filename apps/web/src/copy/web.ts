/**
 * The web app's words (PLAN §5: every user-facing word comes from `src/copy`, one source per audience). Refusals are
 * not here: they come from the availability graph (`condition()` in `@kakehiki/core`), so every surface says them the
 * same way. Places' names and blurbs live with their routes in `src/shell/places.ts`.
 */
export const NAV = {
  skip: "Skip to content",
  home: "Kakehiki home",
  menu: "Menu",
  openMenu: "Open menu",
  search: "Search",
  searchPlaceholder: "Search Kakehiki",
  getStarted: "Get started",
} as const;

export const MENU_SECTIONS = { app: "App", about: "Kakehiki" } as const;

export const NETWORK = {
  badge: "Testnet",
  badgeLabel: "You're on Testnet",
  badgeBody: "Test HBAR and test USDC from the faucet. Nothing here costs real money.",
  banner: "You're on Testnet",
  settings: "Network settings",
  pageTitle: "Network",
  testnetBlurb: "Test money from the faucet, every market open",
  mainnetBlurb: "Real HBAR and USDC from your own wallet",
  current: "Current network",
  confirmTitle: "Switch to Mainnet?",
  confirmBody:
    "Mainnet uses real HBAR and USDC from your own wallet. Its markets open once the vault is funded; until then you can look around, and switch back any time.",
  confirm: "Switch to Mainnet",
  stay: "Stay on Testnet",
  switchTo: (name: string) => `Switch to ${name}`,
  switched: (name: string) => `Switched to ${name}`,
  switchedCancelled: (name: string) => `Switched to ${name} · nothing was sent`,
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
} as const;

export const PANEL = {
  title: "Account",
  getStarted: "Get started",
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
} as const;

export const PALETTE = {
  title: "Search",
  inputLabel: "Search pages, settings and networks",
  placeholder: "Search Kakehiki",
  groups: { places: "Go to", settings: "Settings", network: "Network" },
  empty: "No results found.",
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
 * The places that open in a later stage, until then saying what each will do (acceptance S02, Shell): the tab is
 * there from the start, so the nav never changes shape under a returning visitor.
 */
export const PLACES_AHEAD = {
  badge: "Opening soon",
  cta: "Go to Markets",
  agents: {
    title: "Agents",
    promise: "Make agents that call rounds and run DeFi jobs for you, within the limits you set.",
    points: [
      "Pick a kind: round caller, news trader, DCA, order manager or guardian",
      "Give it a budget; it asks you first whenever you want it to",
      "Every decision is written to Hedera before it acts, and ranked on the leaderboard",
    ],
  },
  borrow: {
    title: "Borrow",
    promise: "Borrow USDC against your HBAR, with a guardian agent watching the loan.",
    points: [
      "Supply HBAR and borrow USDC against it",
      "See your health and liquidation price as they move",
      "A guardian adds collateral or repays before it gets close",
    ],
  },
  treasury: {
    title: "Treasury",
    promise: "Shared money that moves only when enough of its owners sign.",
    points: [
      "Choose the owners and how many must sign",
      "A treasury agent proposes payments and swaps, each with its reason",
      "Every owner signs from their own wallet, and large moves always wait for them",
    ],
  },
} as const;

export const SYSTEM = {
  notFoundTitle: "This page doesn't exist",
  notFoundBody: "The link may be old, or the page has moved.",
  errorTitle: "Something broke on our side",
  errorBody: "Nothing was sent. Calls already placed and agents already running carry on as usual.",
  retry: "Retry",
  backToMarkets: "Go to Markets",
  digest: (id: string) => `Reference ${id}`,
} as const;
