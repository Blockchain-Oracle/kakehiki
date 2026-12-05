import type { ReactNode } from "react";
import { PORTFOLIO } from "@/copy/web";
import { PortfolioTabs } from "@/portfolio/portfolio-tabs";

/** Portfolio: one place for what you hold and what you did, its tabs under the title. */
export default function PortfolioLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[1200px] px-4 pt-8 pb-24 sm:px-6">
      <h1 className="pb-6 text-heading-2 text-neutral1">{PORTFOLIO.title}</h1>
      <PortfolioTabs />
      <div className="pt-6">{children}</div>
    </main>
  );
}
