import { permanentRedirect } from "next/navigation";

/** Markets is the home page; `/markets` (linked from llms.txt and older links) lands there. */
export default function MarketsIndex(): never {
  permanentRedirect("/");
}
