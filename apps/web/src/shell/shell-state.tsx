"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";

/**
 * The account panel's pages. Sub-pages slide in inside the panel; closing it returns to the main page (Connect when
 * nothing is connected, your account when something is).
 */
export type PanelPage =
  | "main"
  | "settings"
  | "network"
  | "pairing"
  | "wallets"
  | "receive"
  | "send"
  | "export"
  | "spending"
  | "notifications"
  | "developers"
  | "data";

/** How deep each page sits, so a move deeper slides in from the right and a move back from the left. */
export const PAGE_DEPTH: Record<PanelPage, number> = {
  main: 0,
  settings: 1,
  network: 2,
  pairing: 1,
  wallets: 1,
  receive: 1,
  send: 1,
  export: 1,
  spending: 2,
  notifications: 2,
  developers: 2,
  data: 2,
};

/** Pages a link may open with `?panel=` (a push's fix, an API refusal's "make one in Settings → Developers"). */
export const LINKABLE_PAGES: readonly PanelPage[] = [
  "settings",
  "network",
  "spending",
  "notifications",
  "developers",
  "data",
];
const PAGE_RESET_MS = 250;

/**
 * What the person was doing when they went to connect (the ticket's Get started), continued once a new test account is
 * funded (flows/money.md, "Done": the action that triggered it continues where it was). `label` names it on the
 * funded card's button.
 */
export interface Resume {
  label: string;
  run: () => void;
}

interface ShellState {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  panelOpen: boolean;
  panelPage: PanelPage;
  /** How the current page arrived: deeper (`forward`), back (`back`), or with the panel itself (`none`). */
  panelDirection: "forward" | "back" | "none";
  /** The page this one was opened from, for a back arrow that returns there (Spending limits from Settings). */
  panelPrevious: PanelPage;
  /**
   * Opens the account panel, on a sub-page if given (a condition's fix, the badge's "Network settings"), and with what
   * to continue once an account arrives if it was opened for an action. Any other opening forgets an older one.
   */
  openPanel: (page?: PanelPage, resume?: Resume) => void;
  /** The action the panel was last opened for, until it's continued or the panel is opened for something else. */
  resume: Resume | null;
  clearResume: () => void;
  closePanel: () => void;
  setPanelPage: (page: PanelPage) => void;
  /** The test-account modal: the offer, its three steps, then "You're funded". */
  testAccountOpen: boolean;
  setTestAccountOpen: (open: boolean) => void;
}

const ShellContext = createContext<ShellState | null>(null);

export function ShellStateProvider({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [testAccountOpen, setTestAccountOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [resume, setResume] = useState<Resume | null>(null);
  const clearResume = useCallback(() => setResume(null), []);
  const [panel, setPanel] = useState<{
    page: PanelPage;
    direction: ShellState["panelDirection"];
    previous: PanelPage;
  }>({ page: "main", direction: "none", previous: "main" });
  const setPanelPage = useCallback((next: PanelPage) => {
    setPanel((now) => ({
      page: next,
      direction: PAGE_DEPTH[next] > PAGE_DEPTH[now.page] ? "forward" : "back",
      previous: now.page,
    }));
  }, []);
  const resetTimer = useRef<number | undefined>(undefined);
  const openPanel = useCallback((page: PanelPage = "main", next?: Resume) => {
    window.clearTimeout(resetTimer.current);
    setResume(next ?? null);
    setPanel({ page, direction: "none", previous: "main" });
    setPanelOpen(true);
  }, []);
  // Back to the main page once the closing slide has finished, as the reference panel does.
  const closePanel = useCallback(() => {
    setPanelOpen(false);
    resetTimer.current = window.setTimeout(
      () => setPanel({ page: "main", direction: "none", previous: "main" }),
      PAGE_RESET_MS,
    );
  }, []);
  const value = useMemo(
    () => ({
      paletteOpen,
      setPaletteOpen,
      panelOpen,
      panelPage: panel.page,
      panelDirection: panel.direction,
      panelPrevious: panel.previous,
      openPanel,
      closePanel,
      setPanelPage,
      testAccountOpen,
      setTestAccountOpen,
      resume,
      clearResume,
    }),
    [
      paletteOpen,
      panelOpen,
      panel,
      openPanel,
      closePanel,
      setPanelPage,
      testAccountOpen,
      resume,
      clearResume,
    ],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const state = useContext(ShellContext);
  if (!state) throw new Error("useShell outside ShellStateProvider");
  return state;
}
