"use client";

import { HIDDEN } from "@/format";
import { useDeviceSettings } from "./store";

/**
 * Shows an amount, or dots when Hide amounts is on: every surface that shows what someone holds or moves goes through
 * this (balances, totals, readiness details, available-to-send, limits, Activity), so nothing leaks past the setting.
 */
export function useMoney(): (text: string) => string {
  const { hideAmounts } = useDeviceSettings();
  return (text) => (hideAmounts ? HIDDEN : text);
}
