"use client";

import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import { type AgentKind, ASSETS, CADENCES, type Cadence, NETWORK_NAMES, type Network } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import {
  Bot,
  Check,
  Eye,
  EyeOff,
  Globe,
  type LucideIcon,
  Monitor,
  Moon,
  Search,
  Settings,
  Sun,
  TrendingUp,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { KIND } from "@/copy/agents";
import { MARKETS, NETWORK, PALETTE, SERIES, SETTINGS, SYSTEM } from "@/copy/web";
import { ButtonLink } from "@/kit/button";
import { Kbd } from "@/kit/kbd";
import { Sheet } from "@/kit/sheet";
import { useIsPhone } from "@/kit/use-media-query";
import { useOnline } from "@/live/online";
import { seriesHref } from "@/markets/model";
import type { ThemeChoice } from "@/settings/device";
import { deviceSettings, useDeviceSettings } from "@/settings/store";
import { useNetworkSwitch } from "./network-switch";
import { MENU_LINKS, TABS, YOUR_PLACES } from "./places";
import { useShell } from "./shell-state";

/**
 * The palette: one search box to go anywhere and change anything, opened with "/" or ⌘K (Ctrl+K), the nav's search,
 * or the menu sheet on phones. An extra way in, never the only one: everything here also has a place on screen.
 * Series and every listed agent are in it too; an agent's decisions open from its page.
 */
interface Command {
  id: string;
  label: string;
  hint?: string;
  /** Words it is also found by, never shown (its group's name among them). */
  keywords?: string;
  /** The setting already in effect (the current theme): listed, so a search finds it, with a check. */
  current?: boolean;
  /** Needs the network; shown with "Offline" and does nothing while offline. */
  disabled?: boolean;
  icon: LucideIcon;
  run: () => void;
}

interface Group {
  value: string;
  items: Command[];
}

const THEME_ICONS: Record<ThemeChoice, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen } = useShell();
  const groups = useCommands(paletteOpen);
  const phone = useIsPhone();
  const input = useRef<HTMLInputElement>(null);
  useShortcuts(paletteOpen, setPaletteOpen);

  if (phone) {
    return (
      <Sheet
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        title={PALETTE.title}
        hideTitle
        initialFocus={input}
      >
        <PaletteSearch groups={groups} input={input} onDone={() => setPaletteOpen(false)} />
      </Sheet>
    );
  }
  return (
    <Dialog.Root open={paletteOpen} onOpenChange={(open) => setPaletteOpen(open)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <Dialog.Popup
          aria-label={PALETTE.title}
          className="dropdown fixed top-22 left-1/2 z-(--z-modal) flex max-h-[min(36rem,calc(100dvh-7rem))] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-20 outline-none"
        >
          <PaletteSearch groups={groups} input={input} onDone={() => setPaletteOpen(false)} />
          <Dialog.Close className="sr-only">{PALETTE.close}</Dialog.Close>
          <div className="flex items-center gap-4 border-surface3 border-t px-4 py-2.5 text-body-4 text-neutral2">
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd>
              {PALETTE.open}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-5 items-center rounded-4 bg-surface3 px-1 text-button-4 text-neutral1 opacity-60">
                Esc
              </span>
              {PALETTE.close}
            </span>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PaletteSearch({
  groups,
  input,
  onDone,
}: {
  groups: Group[];
  input: RefObject<HTMLInputElement | null>;
  onDone: () => void;
}) {
  return (
    <Autocomplete.Root
      open
      inline
      items={groups}
      autoHighlight="always"
      keepHighlight
      itemToStringValue={(item: Command) => item.label}
      filter={(item: Command, query) => matches(item, query)}
    >
      <Autocomplete.InputGroup className="mx-3 mt-3 flex h-12 shrink-0 items-center gap-2 rounded-16 border border-surface5 bg-surface2 px-4 text-neutral2 focus-within:border-surface3 max-md:mx-0 max-md:mt-0 [&_svg]:size-5">
        <Search />
        <Autocomplete.Input
          ref={input}
          aria-label={PALETTE.inputLabel}
          placeholder={PALETTE.placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-body-2 text-neutral1 outline-none placeholder:text-neutral2 focus:placeholder:text-neutral3"
        />
      </Autocomplete.InputGroup>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2 max-md:max-h-[60dvh] max-md:px-0">
        <Autocomplete.Empty className="flex flex-col items-center gap-3 px-3 py-8 text-center text-body-3 text-neutral2 empty:hidden">
          {PALETTE.empty}
          <ButtonLink href="/" size="small" emphasis="secondary" onClick={onDone}>
            {SYSTEM.backToMarkets}
          </ButtonLink>
        </Autocomplete.Empty>
        <Autocomplete.List>
          {(group: Group) => (
            <Autocomplete.Group key={group.value} items={group.items} className="not-last:mb-1">
              <Autocomplete.GroupLabel className="flex h-10 items-center px-3 text-body-3 text-neutral2">
                {group.value}
              </Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(item: Command) => (
                  <Autocomplete.Item
                    key={item.id}
                    value={item}
                    disabled={item.disabled}
                    onClick={() => {
                      if (item.disabled) return;
                      onDone();
                      item.run();
                    }}
                    className="flex min-h-14 cursor-pointer items-center gap-3 rounded-16 px-3 py-2 outline-none select-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-surface2-hovered dark:data-highlighted:bg-surface2"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-12 bg-surface2 text-neutral1 [&_svg]:size-5">
                      <item.icon />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-2 text-neutral1 md:truncate">{item.label}</span>
                      {item.hint ? (
                        <span className="block text-body-3 text-neutral2 md:truncate">{item.hint}</span>
                      ) : null}
                    </span>
                    {item.current ? (
                      <Check aria-label={PALETTE.current} className="size-5 shrink-0 text-neutral1" />
                    ) : null}
                  </Autocomplete.Item>
                )}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
      </div>
    </Autocomplete.Root>
  );
}

/** Every word of the query appears in the command's label or hint, in any order. */
function matches(item: Command, query: string): boolean {
  const text = `${item.label} ${item.hint ?? ""} ${item.keywords ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

function useCommands(open: boolean): Group[] {
  const router = useRouter();
  const settings = useDeviceSettings();
  const { openPanel } = useShell();
  const { requestSwitch } = useNetworkSwitch();
  const online = useOnline();
  const agents = useQuery({
    queryKey: ["agent-index", settings.network],
    queryFn: async () => {
      const response = await fetch(`/api/agents?net=${settings.network}&list=1`);
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()) as {
        agents: { id: string; name: string; kind: AgentKind; isHouse: boolean }[];
      };
    },
    enabled: open,
    staleTime: 60_000,
  });
  const agentList = agents.data?.agents;

  return useMemo(() => {
    const other: Network = settings.network === "testnet" ? "mainnet" : "testnet";
    const places: Command[] = [...TABS, ...YOUR_PLACES, ...MENU_LINKS].map((place) => ({
      id: `go:${place.href}`,
      label: place.label,
      hint: place.blurb,
      icon: place.icon,
      run: () => router.push(place.href),
    }));
    const themes: Command[] = (["light", "dark", "system"] as const).map((theme) => ({
      id: `theme:${theme}`,
      label: PALETTE.themeTo(SETTINGS.themes[theme]),
      keywords: PALETTE.keywords.theme,
      current: theme === settings.theme,
      icon: THEME_ICONS[theme],
      run: () => deviceSettings.set({ theme }),
    }));
    const series: Command[] = ASSETS.flatMap((asset) =>
      (Object.keys(CADENCES) as Cadence[]).map((cadence) => ({
        id: `series:${asset}:${cadence}`,
        label: SERIES.title(asset, MARKETS.cadence[cadence]),
        keywords: PALETTE.keywords.series,
        icon: TrendingUp,
        run: () => router.push(seriesHref(asset, cadence)),
      })),
    );
    const agentItems: Command[] = (agentList ?? []).map((agent) => ({
      id: `agent:${agent.id}`,
      label: agent.name,
      hint: agent.isHouse ? PALETTE.houseAgent(KIND[agent.kind].name) : KIND[agent.kind].name,
      keywords: PALETTE.keywords.agent,
      icon: Bot,
      run: () => router.push(`/agents/${agent.id}`),
    }));
    return [
      { value: PALETTE.groups.places, items: places },
      { value: PALETTE.groups.series, items: series },
      ...(agentItems.length ? [{ value: PALETTE.groups.agents, items: agentItems }] : []),
      {
        value: PALETTE.groups.settings,
        items: [
          ...themes,
          {
            id: "amounts",
            label: settings.hideAmounts ? PALETTE.showAmounts : PALETTE.hideAmounts,
            hint: SETTINGS.hideAmountsHint,
            keywords: PALETTE.keywords.amounts,
            icon: settings.hideAmounts ? Eye : EyeOff,
            run: () => deviceSettings.set({ hideAmounts: !settings.hideAmounts }),
          },
          {
            id: "sounds",
            label: settings.sounds ? PALETTE.soundsOff : PALETTE.soundsOn,
            hint: SETTINGS.soundsHint,
            keywords: PALETTE.keywords.sounds,
            icon: settings.sounds ? VolumeX : Volume2,
            run: () => deviceSettings.set({ sounds: !settings.sounds }),
          },
          {
            id: "settings",
            label: PALETTE.openSettings,
            keywords: PALETTE.keywords.settings,
            icon: Settings,
            run: () => openPanel("settings"),
          },
        ],
      },
      {
        value: PALETTE.groups.network,
        items: [
          {
            id: "switch-network",
            label: NETWORK.switchTo(NETWORK_NAMES[other]),
            hint: online
              ? other === "mainnet"
                ? NETWORK.mainnetBlurb
                : NETWORK.testnetBlurb
              : SYSTEM.offline,
            keywords: PALETTE.keywords.network,
            disabled: !online,
            icon: Globe,
            run: () => requestSwitch(other),
          },
          {
            id: "network",
            label: NETWORK.settings,
            keywords: PALETTE.keywords.network,
            icon: Settings,
            run: () => openPanel("network"),
          },
        ],
      },
    ];
  }, [router, settings, openPanel, requestSwitch, online, agentList]);
}

/** "/" opens the palette unless you're typing; ⌘K or Ctrl+K toggles it from anywhere. */
function useShortcuts(open: boolean, setOpen: (open: boolean) => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(!open);
        return;
      }
      if (event.key !== "/" || open || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);
}
