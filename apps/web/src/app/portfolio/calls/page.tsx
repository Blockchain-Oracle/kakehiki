import type { Metadata } from "next";
import { CALLS, PORTFOLIO } from "@/copy/web";
import { CallsList } from "@/portfolio/calls-list";

export const metadata: Metadata = {
  title: `${PORTFOLIO.tabs.calls} · ${PORTFOLIO.title} · Kakehiki`,
  description: CALLS.emptyBody,
};

export default function CallsPage() {
  return <CallsList />;
}
