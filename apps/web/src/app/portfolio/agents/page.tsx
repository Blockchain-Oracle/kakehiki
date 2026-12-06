import type { Metadata } from "next";
import { PORTFOLIO } from "@/copy/web";
import { PortfolioAgents } from "@/portfolio/agents-tab";

export const metadata: Metadata = {
  title: `${PORTFOLIO.agents.title} · ${PORTFOLIO.title} · Kakehiki`,
  description: PORTFOLIO.agents.emptyBody,
};

export default function PortfolioAgentsPage() {
  return <PortfolioAgents />;
}
