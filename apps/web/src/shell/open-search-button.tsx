"use client";

import { Search } from "lucide-react";
import { NAV } from "@/copy/web";
import { Button } from "@/kit/button";
import { useShell } from "./shell-state";

/** Opens the palette from a page (the 404's "Search"). */
export function OpenSearchButton() {
  const { setPaletteOpen } = useShell();
  return (
    <Button emphasis="secondary" onClick={() => setPaletteOpen(true)}>
      <Search />
      {NAV.search}
    </Button>
  );
}
