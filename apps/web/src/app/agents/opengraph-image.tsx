import { connection } from "next/server";
import { BoardCard, LandingCard } from "@/og/cards";
import { render, within } from "@/og/frame";
import { readBoard } from "@/server/agents";
import { parseNetwork } from "@/settings/device";

export const alt = "The agents leaderboard: the top News traders this season";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The leaderboard's share card: its top three this season, as the board ranks them. */
export default async function Image() {
  await connection();
  const rows = await within(2500, () => readBoard(parseNetwork(undefined), "news_trader", "season"));
  return render(rows && rows.length > 0 ? <BoardCard rows={rows} /> : <LandingCard series={null} />);
}
