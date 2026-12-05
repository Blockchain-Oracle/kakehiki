"use client";

import { type Asset, MARKET, type Network, roundBookAbi } from "@kakehiki/core";
import { useCallback, useEffect, useRef } from "react";
import { encodeFunctionData, type Hex } from "viem";

/** How often a waiting page reads Supra's newest proof: its committee signs about once a second. */
const READ_EVERY_MS = 400;
/** Enough proofs to cover a request's whole 20 s life. */
const KEEP = 120;

export interface Sighting {
  proofBytes: Hex;
  observedMs: number;
}

/**
 * Supra's signed proofs for one asset, kept while `on` (D37): from the moment a live call or sell-back is signed until
 * it ends, so a page whose request nobody filled can fill it itself with the first observation in the request's own
 * window, the same one the House's keeper would have used.
 */
export function useProofTape(net: Network, asset: Asset, on: boolean) {
  const tape = useRef(new Map<number, Sighting>());
  useEffect(() => {
    if (!on) return;
    let stopped = false;
    const read = async () => {
      try {
        const response = await fetch(`/api/market/oracle-proof?net=${net}&asset=${asset}`, {
          cache: "no-store",
        });
        if (!response.ok || stopped) return;
        const body = (await response.json()) as { proofBytes: Hex; observedMs: number };
        tape.current.set(body.observedMs, { proofBytes: body.proofBytes, observedMs: body.observedMs });
        if (tape.current.size > KEEP) {
          const oldest = Math.min(...tape.current.keys());
          tape.current.delete(oldest);
        }
      } catch {
        // A missed read only thins the tape; the next one comes in 400 ms.
      }
    };
    void read();
    const timer = setInterval(() => void read(), READ_EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [net, asset, on]);

  /** The earliest observation in a request's window [createdS + 1 s, createdS + 3 s), or null if none was seen. */
  const firstFor = useCallback((createdS: number): Sighting | null => {
    const from = (createdS + MARKET.fillFromS) * 1000;
    const until = (createdS + MARKET.fillUntilS) * 1000;
    let best: Sighting | null = null;
    for (const s of tape.current.values()) {
      if (s.observedMs >= from && s.observedMs < until && (!best || s.observedMs < best.observedMs)) best = s;
    }
    return best;
  }, []);

  return { firstFor };
}

/** `fill` for a live entry, `fillSellBack` for a sell-back: either is open to anyone holding a proof from its window. */
export function fillData(kind: "entry" | "sell", id: bigint, proof: Hex): Hex {
  return encodeFunctionData({
    abi: roundBookAbi,
    functionName: kind === "entry" ? "fill" : "fillSellBack",
    args: [id, proof],
  });
}
