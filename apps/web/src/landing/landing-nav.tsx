"use client";

import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { DOCS_URL } from "@/copy/brand";
import { LANDING } from "@/copy/landing";
import { AccountAvatar } from "@/kit/account-avatar";
import { ButtonLink } from "@/kit/button";
import { useHydrated } from "@/kit/use-hydrated";
import { useConnections } from "@/wallet/active-account";

/**
 * The landing's own nav: the logo, how it works, Agents and Status, and "Open app" in pink, carrying the visitor's
 * avatar once they're signed in.
 */
export function LandingNav() {
  const hydrated = useHydrated();
  const { active } = useConnections();
  const signedIn = hydrated && active !== null;
  return (
    <header className="sticky top-0 z-(--z-fixed) border-surface3 border-b bg-surface1/90 backdrop-blur">
      <nav
        aria-label={LANDING.nav.label}
        className="mx-auto flex h-(--nav-height) w-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6"
      >
        <Link href="/welcome" aria-label={LANDING.nav.label}>
          <Logo />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <div className="hidden items-center gap-1 md:flex">
            <a href="#how" className="rounded-12 px-3 py-2 text-button-3 text-neutral2 hover:text-neutral1">
              {LANDING.nav.how}
            </a>
            <Link
              href="/demo"
              className="rounded-12 px-3 py-2 text-button-3 text-neutral2 hover:text-neutral1"
            >
              {LANDING.nav.demo}
            </Link>
            <Link
              href="/agents"
              className="rounded-12 px-3 py-2 text-button-3 text-neutral2 hover:text-neutral1"
            >
              {LANDING.nav.agents}
            </Link>
            <Link
              href="/status"
              className="rounded-12 px-3 py-2 text-button-3 text-neutral2 hover:text-neutral1"
            >
              {LANDING.nav.status}
            </Link>
            <a
              href={DOCS_URL}
              className="rounded-12 px-3 py-2 text-button-3 text-neutral2 hover:text-neutral1"
            >
              {LANDING.nav.docs}
            </a>
          </div>
          <ButtonLink href="/" variant="branded" size="small">
            {signedIn && active ? (
              <AccountAvatar seed={active.accountId ?? active.evmAddress ?? active.key} size={20} />
            ) : null}
            {LANDING.nav.open}
          </ButtonLink>
        </div>
      </nav>
    </header>
  );
}
