"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";

/** The account panel's pages. Sub-pages slide in inside the panel; closing it returns to the main page. */
export type PanelPage = "main" | "settings" | "network";

/** How deep each page sits, so a move deeper slides in from the right and a move back from the left. */
export const PAGE_DEPTH: Record<PanelPage, number> = { main: 0, settings: 1, network: 2 };
const PAGE_RESET_MS = 250;

interface ShellState {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  panelOpen: boolean;
  panelPage: PanelPage;
  /** How the current page arrived: deeper (`forward`), back (`back`), or with the panel itself (`none`). */
  panelDirection: "forward" | "back" | "none";
  /** Opens the account panel, on a sub-page if given (a condition's fix, the badge's "Network settings"). */
  openPanel: (page?: PanelPage) => void;
  closePanel: () => void;
  setPanelPage: (page: PanelPage) => void;
}

const ShellContext = createContext<ShellState | null>(null);

export function ShellStateProvider({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panel, setPanel] = useState<{ page: PanelPage; direction: ShellState["panelDirection"] }>({
    page: "main",
    direction: "none",
  });
  const setPanelPage = useCallback((next: PanelPage) => {
    setPanel((now) => ({
      page: next,
      direction: PAGE_DEPTH[next] > PAGE_DEPTH[now.page] ? "forward" : "back",
    }));
  }, []);
  const resetTimer = useRef<number | undefined>(undefined);
  const openPanel = useCallback((page: PanelPage = "main") => {
    window.clearTimeout(resetTimer.current);
    setPanel({ page, direction: "none" });
    setPanelOpen(true);
  }, []);
  // Back to the main page once the closing slide has finished, as the reference panel does.
  const closePanel = useCallback(() => {
    setPanelOpen(false);
    resetTimer.current = window.setTimeout(
      () => setPanel({ page: "main", direction: "none" }),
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
      openPanel,
      closePanel,
      setPanelPage,
    }),
    [paletteOpen, panelOpen, panel, openPanel, closePanel, setPanelPage],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const state = useContext(ShellContext);
  if (!state) throw new Error("useShell outside ShellStateProvider");
  return state;
}
