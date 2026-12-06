import { ASSETS, type Asset, CADENCES, type Cadence, NETWORKS, type Network } from "@kakehiki/core";
import { z } from "zod";

/** Query values every v1 endpoint reads the same way: the network is always named, never assumed from a cookie. */
export const netParam = z.enum(NETWORKS).default("testnet");
export const assetParam = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(z.enum(ASSETS));
export const cadenceParam = z.enum(Object.keys(CADENCES) as [Cadence, ...Cadence[]]);
export const sideParam = z.enum(["up", "down"]);

export function query(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}

export type { Asset, Cadence, Network };
