"use client";

import { Search } from "lucide-react";
import { NAV } from "@/copy/web";
import { IconButton } from "@/kit/icon-button";
import { Kbd } from "@/kit/kbd";
import { useShell } from "./shell-state";

/**
 * The ways into the palette from the nav: a 320×40 pill in the centre from 1440 px, with the "/" key shown; a search
 * icon below that (hidden on the narrowest phones, where the menu sheet carries Search). At 1280 the wordmark and the
 * four tabs need the room the pill would take.
 */
export function SearchPill() {
  const { setPaletteOpen } = useShell();
  return (
    <button
      type="button"
      onClick={() => setPaletteOpen(true)}
      aria-keyshortcuts="/"
      className="hidden h-10 w-80 items-center gap-2 rounded-20 border border-surface3 bg-surface2 px-4 text-left text-body-2 text-neutral2 hover:bg-surface2-hovered min-[90rem]:flex [&_svg]:size-5"
    >
      <Search />
      <span className="flex-1">{NAV.searchPlaceholder}</span>
      <Kbd>/</Kbd>
    </button>
  );
}

export function SearchButton() {
  const { setPaletteOpen } = useShell();
  return (
    <IconButton
      label={NAV.search}
      aria-keyshortcuts="/"
      onClick={() => setPaletteOpen(true)}
      className="max-xs:hidden min-[90rem]:hidden"
    >
      <Search />
    </IconButton>
  );
}
