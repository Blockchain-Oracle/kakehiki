"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PORTFOLIO } from "@/copy/web";
import { cn } from "@/kit/cn";

const TABS = [
  { href: "/portfolio", label: PORTFOLIO.tabs.overview },
  { href: "/portfolio/calls", label: PORTFOLIO.tabs.calls },
  { href: "/portfolio/borrow", label: PORTFOLIO.tabs.borrow },
  { href: "/portfolio/orders", label: PORTFOLIO.tabs.orders },
  { href: "/portfolio/activity", label: PORTFOLIO.tabs.activity },
] as const;

/** Portfolio's tabs, underlined like a wallet's portfolio; Agents and Borrow join with theirs. */
export function PortfolioTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label={PORTFOLIO.title} className="flex gap-6 border-b border-surface3">
      {TABS.map((tab) => {
        const current = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 pb-3 text-subheading-1 transition-colors",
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
