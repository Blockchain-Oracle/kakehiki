import { ChartNoAxesCombined, FileText, type LucideIcon, ShieldCheck } from "lucide-react";

/**
 * The places the app has, in one list for the nav, the product menu, the phone sheet and the palette. A place joins
 * here in the commit that builds it, so nothing links to a page that isn't there: Agents (S03), Borrow and Treasury
 * (S05, S06), House, Portfolio and Activity (later in S02), Docs, Demo and Status (S10).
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
];

/** The product menu's other links. */
export const MENU_LINKS: readonly Place[] = [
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
