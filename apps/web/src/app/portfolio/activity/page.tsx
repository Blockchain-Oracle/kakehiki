import type { Metadata } from "next";
import { ACTIVITY, PORTFOLIO } from "@/copy/web";
import { ActivityList } from "@/portfolio/activity-list";

export const metadata: Metadata = {
  title: `${ACTIVITY.title} · ${PORTFOLIO.title} · Kakehiki`,
  description: ACTIVITY.emptyBody,
};

export default function ActivityPage() {
  return <ActivityList />;
}
