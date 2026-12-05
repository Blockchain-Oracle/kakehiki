/**
 * The web app's words (PLAN §5: every user-facing word comes from `src/copy`, one source per audience). Refusals are
 * not here: they come from the availability graph (`condition()` in `@kakehiki/core`), so every surface says them the
 * same way. Places' names and blurbs live with their routes in `src/shell/places.ts`.
 */
export const NAV = {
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
