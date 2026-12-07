import {
  Activity,
  BookOpen,
  Bot,
  ChartNoAxesCombined,
  FileText,
  HandCoins,
  History,
  Info,
  Landmark,
  type LucideIcon,
  PlayCircle,
  Presentation,
  ShieldCheck,
  Vault,
  WalletCards,
} from "lucide-react";
import { DOCS_URL } from "@/copy/brand";

/**
 * The places the app has, in one list for the nav, the product menu, the phone sheet and the palette. A place joins
 * here in the commit that builds it, so nothing links to a page that isn't there: Docs, Demo and Status (S10), the X
 * account once it exists and GitHub once the repo is public (S11). Agents, Borrow and Treasury are tabs from the start
 * and say what they will do until S03, S05 and S06 build them.
 */
export interface Place {
  href: string;
  label: string;
  /** One line on what it's for, shown in menus and the palette. */
  blurb: string;
  icon: LucideIcon;
}

/** The nav's tabs: the jobs a person comes back for. */
export const TABS: readonly Place[] = [
  {
    href: "/",
    label: "Markets",
    blurb: "Call Up or Down on 5- and 15-minute rounds",
    icon: ChartNoAxesCombined,
  },
  { href: "/agents", label: "Agents", blurb: "Make agents that call rounds and run DeFi jobs", icon: Bot },
  {
    href: "/borrow",
    label: "Borrow",
    blurb: "Borrow USDC against HBAR, watched by a guardian",
    icon: HandCoins,
  },
  {
    href: "/treasury",
    label: "Treasury",
    blurb: "Shared money that needs its owners' signatures",
    icon: Vault,
  },
];

/** Your own places, opened from the account panel (as a wallet app does) and the palette. */
export const YOUR_PLACES: readonly Place[] = [
  { href: "/portfolio", label: "Portfolio", blurb: "What you hold, and what you did", icon: WalletCards },
  {
    href: "/portfolio/activity",
    label: "Activity",
    blurb: "Everything you sent, allowed and called, with HashScan links",
    icon: History,
  },
];

/** The product menu's other links. */
export const MENU_LINKS: readonly Place[] = [
  {
    href: "/welcome",
    label: "About Kakehiki",
    blurb: "What it is, the live round, the agents and where it runs on Hedera",
    icon: Info,
  },
  {
    href: "/demo",
    label: "Demo",
    blurb: "Every feature with its newest real transactions on Hedera, and a test account to try it",
    icon: PlayCircle,
  },
  {
    href: "/pitch",
    label: "Pitch",
    blurb: "Kakehiki in five slides: three agent jobs and why Hedera",
    icon: Presentation,
  },
  {
    href: "/house",
    label: "House",
    blurb: "The vault on the other side of every call: its money, limits and books",
    icon: Landmark,
  },
  {
    href: "/status",
    label: "Status",
    blurb: "Whether each part of Kakehiki is running right now",
    icon: Activity,
  },
  {
    href: DOCS_URL,
    label: "Docs",
    blurb: "How every part works, for people, agents and developers",
    icon: BookOpen,
  },
  { href: "/terms", label: "Terms", blurb: "What you agree to by using Kakehiki", icon: FileText },
  {
    href: "/privacy",
    label: "Privacy",
    blurb: "What we keep, and what never leaves your browser",
    icon: ShieldCheck,
  },
];

export function isActive(place: Place, pathname: string): boolean {
  return place.href === "/"
    ? pathname === "/" || pathname.startsWith("/markets")
    : pathname.startsWith(place.href);
}
