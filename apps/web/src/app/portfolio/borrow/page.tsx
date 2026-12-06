import type { Metadata } from "next";
import { PORTFOLIO } from "@/copy/web";
import { BorrowTab } from "@/portfolio/borrow-tab";

export const metadata: Metadata = {
  title: `${PORTFOLIO.tabs.borrow} · ${PORTFOLIO.title} · Kakehiki`,
  description: PORTFOLIO.borrow.emptyBody,
};

export default function PortfolioBorrowPage() {
  return <BorrowTab />;
}
