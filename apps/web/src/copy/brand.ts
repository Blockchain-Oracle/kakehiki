/**
 * The product's lines, one home for every surface that says what Kakehiki is: the landing hero, share cards,
 * metadata, the manifest and the wallet's app description (`context/brand/lines.md` keeps why they were chosen).
 */
export const BRAND = {
  name: "Kakehiki",
  headline: "Call 5-minute crypto rounds and run DeFi with AI agents you make.",
  subheadline:
    "BTC, ETH and HBAR up or down every 5 or 15 minutes, plus DeFi jobs; each agent writes its decision to Hedera before it acts.",
  motto: "Your agent shows its work before it moves.",
} as const;

/**
 * The public HTTPS origin, so share cards and canonical links are absolute behind the proxy. The server's
 * `KAKEHIKI_APP_URL` wins where it is set; the build has none, so the deployed origin is the fallback.
 */
export const PUBLIC_ORIGIN = process.env.KAKEHIKI_APP_URL ?? "https://kakehiki.84.46.247.92.sslip.io";

/** The docs site (apps/docs): how every part works, with `llms-full.txt` for AI readers. */
export const DOCS_URL = "https://docs.kakehiki.84.46.247.92.sslip.io";
