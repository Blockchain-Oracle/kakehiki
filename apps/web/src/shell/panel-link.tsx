"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { LINKABLE_PAGES, type PanelPage, useShell } from "./shell-state";

/**
 * A link that names a panel page (`?panel=developers`, from an API refusal's fix or a push) opens the account panel
 * there, then drops the parameter so a reload or Back doesn't open it again.
 */
export function PanelLink() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { openPanel } = useShell();
  const page = params.get("panel");

  useEffect(() => {
    if (!page || !(LINKABLE_PAGES as readonly string[]).includes(page)) return;
    openPanel(page as PanelPage);
    const rest = new URLSearchParams(params.toString());
    rest.delete("panel");
    const query = rest.toString();
    router.replace(`${pathname}${query ? `?${query}` : ""}${window.location.hash}`, { scroll: false });
  }, [page, params, pathname, router, openPanel]);

  return null;
}
