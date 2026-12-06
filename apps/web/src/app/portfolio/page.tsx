import type { Metadata } from "next";
import { PORTFOLIO } from "@/copy/web";
import { PortfolioOverview } from "@/portfolio/overview";

export const metadata: Metadata = { title: `${PORTFOLIO.title} · Kakehiki`, description: PORTFOLIO.line };

export default function PortfolioPage() {
  return <PortfolioOverview />;
}
