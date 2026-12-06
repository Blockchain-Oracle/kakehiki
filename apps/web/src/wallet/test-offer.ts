"use client";

import { condition } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { testAccountStore } from "./test-account";
import type { TestAccountAnswer } from "./test-account-api";

/**
 * Whether "Use a test account" can work right now: this browser already has one (it resumes without new funds), or
 * the funder can fund a new one. When neither holds, the offer says why before the press instead of after it (D55 #15).
 */
export function useTestOffer(offered: boolean): { closed: boolean; why: string } {
  const mine =
    useSyncExternalStore(
      testAccountStore.subscribe,
      testAccountStore.getSnapshot,
      testAccountStore.getServerSnapshot,
    ).status === "ready";
  const { data: open } = useQuery({
    queryKey: ["test-funder-open"],
    queryFn: async () => ((await (await fetch("/api/test-account")).json()) as TestAccountAnswer).open,
    enabled: offered && !mine,
    staleTime: 60_000,
  });
  return { closed: offered && !mine && open === false, why: condition("test-funds-out", "testnet").copy };
}
