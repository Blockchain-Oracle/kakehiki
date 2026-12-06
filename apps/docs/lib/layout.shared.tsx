import type { BaseLayoutProps, LinkItemType } from "fumadocs-ui/layouts/shared";
import { HederaMark, Mark } from "@/components/mark";
import { DOCS, SITE } from "./site";

/** The one filled action in the bar: pink, the same as the app's Open app. */
const openApp: LinkItemType = {
  type: "custom",
  secondary: true,
  children: (
    <a
      href={SITE.app}
      className="inline-flex h-8 items-center rounded-full bg-[#ff37c7] px-3.5 text-[13px] font-medium whitespace-nowrap text-white transition-colors hover:bg-[#e500a5]"
    >
      Open Kakehiki
    </a>
  ),
};

/** The bar on every page: the mark and name, "on Hedera", GitHub, and the app. */
export function baseOptions(): BaseLayoutProps {
  return {
    githubUrl: SITE.repo,
    nav: {
      title: (
        <span className="flex items-center gap-2.5">
          <Mark size={24} />
          <span className="text-[17px] font-medium tracking-[-0.01em]">{SITE.name}</span>
          <span aria-hidden className="h-4 w-px bg-fd-border" />
          <span className="flex items-center gap-1.5 text-[12px] text-fd-muted-foreground">
            on <HederaMark className="size-3.5" /> Hedera
          </span>
        </span>
      ),
      url: "/",
    },
    links: [openApp],
  };
}

/** The home page's bar also names the docs' sections (inside the docs they're the tabs). */
export function homeOptions(): BaseLayoutProps {
  const base = baseOptions();
  return {
    ...base,
    links: [
      { text: "Guide", url: DOCS.start, active: "nested-url" },
      { text: "Agents", url: DOCS.agents, active: "nested-url" },
      { text: "Hedera", url: DOCS.hedera, active: "nested-url" },
      { text: "Build", url: DOCS.build, active: "nested-url" },
      openApp,
    ],
  };
}
