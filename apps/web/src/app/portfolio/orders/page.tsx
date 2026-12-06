import type { Metadata } from "next";
import { ORDERS_COPY } from "@/copy/jobs";
import { PORTFOLIO } from "@/copy/web";
import { OrdersList } from "@/portfolio/orders-list";

export const metadata: Metadata = {
  title: `${PORTFOLIO.tabs.orders} · ${PORTFOLIO.title} · Kakehiki`,
  description: ORDERS_COPY.home.portfolioEmpty,
};

export default function OrdersPage() {
  return <OrdersList />;
}
