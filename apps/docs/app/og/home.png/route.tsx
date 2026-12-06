import { ogImage } from "@/lib/og";
import { SITE } from "@/lib/site";

export const revalidate = false;

/** The home page's link preview: the hero pair. */
export function GET() {
  return ogImage({ kicker: "Docs", title: SITE.headline, description: SITE.sub });
}
