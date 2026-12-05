"use client";

import { ChevronDown, Menu, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { MENU_SECTIONS, NAV } from "@/copy/web";
import { cn } from "@/kit/cn";
import { Dropdown } from "@/kit/dropdown";
import { IconButton } from "@/kit/icon-button";
import { isActive, MENU_LINKS, type Place, TABS } from "./places";
import { useShell } from "./shell-state";

/**
 * The logo and its menu. On wider screens a chevron beside the logo opens it on hover (400 px, `surface2`); on phones
 * a hamburger opens it as a sheet and it carries the tabs too, since they fold into it under 768 px.
 */
export function ProductMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { setPaletteOpen } = useShell();
  const close = () => setOpen(false);

  return (
    <div className="flex items-center gap-0.5">
      <Link href="/" aria-label={NAV.home} className="flex items-center rounded-12 p-1">
        <Logo wordmarkClassName="hidden xxl:inline" />
      </Link>
      <Dropdown
        open={open}
        onOpenChange={setOpen}
        title={NAV.menu}
        align="start"
        openOnHover
        className="w-[400px] rounded-12 bg-surface2 p-4"
        trigger={
          <IconButton label={NAV.openMenu} data-tour="menu" className="md:size-6! md:[&_svg]:size-3">
            <Menu className="md:hidden" />
            <ChevronDown className="max-md:hidden" strokeWidth={3} />
          </IconButton>
        }
      >
        <nav aria-label={NAV.menu} className="flex flex-col gap-4">
          <MenuSection
            title={MENU_SECTIONS.app}
            places={TABS}
            pathname={pathname}
            onPick={close}
            className="lg:hidden"
          />
          <MenuSection title={MENU_SECTIONS.about} places={MENU_LINKS} pathname={pathname} onPick={close} />
          <button
            type="button"
            onClick={() => {
              close();
              setPaletteOpen(true);
            }}
            className="flex items-center gap-3 rounded-12 px-2 py-2 text-left text-body-2 text-neutral2 hover:bg-surface3 md:hidden"
          >
            <span className="flex size-10 items-center justify-center rounded-12 bg-surface2 md:bg-surface1 [&_svg]:size-5">
              <Search />
            </span>
            {NAV.search}
          </button>
        </nav>
      </Dropdown>
    </div>
  );
}

function MenuSection({
  title,
  places,
  pathname,
  onPick,
  className,
}: {
  title: string;
  places: readonly Place[];
  pathname: string;
  onPick: () => void;
  className?: string;
}) {
  return (
    <section className={className}>
      <h3 className="px-2 pb-1 text-body-3 text-neutral2">{title}</h3>
      <ul>
        {places.map((place) => {
          const Icon = place.icon;
          const active = isActive(place, pathname);
          return (
            <li key={place.href}>
              <Link
                href={place.href}
                onClick={onPick}
                aria-current={active ? "page" : undefined}
                className="group flex min-h-12 items-center gap-3 rounded-12 px-2 py-2 hover:bg-surface3"
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-12 bg-surface2 md:bg-surface1 [&_svg]:size-5",
                    active ? "text-accent1-ink" : "text-neutral1",
                  )}
                >
                  <Icon />
                </span>
                <span className="min-w-0">
                  <span className="block text-body-2 text-neutral1">{place.label}</span>
                  <span className="block text-body-3 text-neutral2">{place.blurb}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
