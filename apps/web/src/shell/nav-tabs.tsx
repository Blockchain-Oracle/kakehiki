"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/copy/web";
import { isActive, TABS } from "./places";

/** The nav's text tabs: 18 px, `neutral2`, `neutral1` when hovered or current. Folded into the logo menu under 768 px, where four tabs no longer fit beside the search, badge and bell. */
export function NavTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label={NAV.menu} className="hidden items-center gap-1 lg:flex">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={isActive(tab, pathname) ? "page" : undefined}
          data-tour={tab.href === "/agents" ? "agents" : undefined}
          className="rounded-12 px-3 py-2 text-subheading-1 text-neutral2 hover:text-neutral1 aria-[current=page]:text-neutral1"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
