"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PORTFOLIO } from "@/copy/web";
import { cn } from "@/kit/cn";

const TABS = [
  { href: "/portfolio", label: PORTFOLIO.tabs.overview },
  { href: "/portfolio/calls", label: PORTFOLIO.tabs.calls },
  { href: "/portfolio/agents", label: PORTFOLIO.tabs.agents },
  { href: "/portfolio/borrow", label: PORTFOLIO.tabs.borrow },
  { href: "/portfolio/orders", label: PORTFOLIO.tabs.orders },
  { href: "/portfolio/activity", label: PORTFOLIO.tabs.activity },
] as const;

/** Portfolio's tabs, underlined like a wallet's portfolio; they scroll sideways on a phone rather than wrap. */
export function PortfolioTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label={PORTFOLIO.title}
      className="-mx-4 flex gap-6 overflow-x-auto border-b border-surface3 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
    >
      {TABS.map((tab) => {
        const current = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 pb-3 text-subheading-1 transition-colors",
              current
                ? "border-neutral1 text-neutral1"
                : "border-transparent text-neutral2 hover:text-neutral1",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
