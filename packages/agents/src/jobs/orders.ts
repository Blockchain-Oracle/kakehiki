import type { HbarStats } from "./stats";

export interface OrderInputs {
  sides: ("buy" | "sell")[];
  sizeUsd: number;
  buyBelowBps: number;
  sellAboveBps: number;
  moveAfterBps: number;
}

/** One of the agent's open orders on the vault, in dollars per HBAR. */
export interface OpenOrder {
  id: number;
  side: "buy" | "sell";
  limit: number;
  /** USDC for a buy, HBAR for a sell, still unfilled. */
  left: number;
  /** The price the order was set from (the oracle's when it was placed or last moved). */
  setFrom: number;
}

export type OrderIntent =
  | { kind: "place"; side: "buy" | "sell"; limit: number; sizeUsd: number; why: string }
  | { kind: "move"; id: number; side: "buy" | "sell"; from: number; limit: number; why: string }
  | { kind: "cancel"; id: number; side: "buy" | "sell"; why: string };

const usd = (x: number) => `$${x.toFixed(5)}`;

/** Where an order of this side belongs at `price`, `distanceBps` away. */
export function targetLimit(side: "buy" | "sell", price: number, distanceBps: number): number {
  const f = distanceBps / 10_000;
  return side === "buy" ? price * (1 - f) : price * (1 + f);
}

/**
 * The Order manager's rule: one order per side it trades, `buyBelowBps` under or `sellAboveBps` over the oracle's
 * price. An order is moved once the price has drifted `moveAfterBps` from where the order was set; one on a side it
 * no longer trades is cancelled. Distances may be widened by the brain (`widenBps`, within the owner's bounds).
 */
export function planOrders(
  inputs: OrderInputs,
  open: OpenOrder[],
  price: number,
  stats: HbarStats | null,
  widenBps = 0,
): OrderIntent[] {
  const intents: OrderIntent[] = [];
  for (const o of open)
    if (!inputs.sides.includes(o.side))
      intents.push({ kind: "cancel", id: o.id, side: o.side, why: `You no longer trade ${o.side}s` });
  for (const side of inputs.sides) {
    const distance = (side === "buy" ? inputs.buyBelowBps : inputs.sellAboveBps) + widenBps;
    const target = targetLimit(side, price, distance);
    const mine = open.filter((o) => o.side === side);
    const [first, ...extra] = mine;
    for (const o of extra) intents.push({ kind: "cancel", id: o.id, side, why: "One order per side" });
    if (!first) {
      intents.push({
        kind: "place",
        side,
        limit: target,
        sizeUsd: inputs.sizeUsd,
        why: `${side === "buy" ? "Buy" : "Sell"} ${(distance / 100).toFixed(1)}% ${side === "buy" ? "under" : "over"} HBAR's ${usd(price)}`,
      });
      continue;
    }
    const driftBps = Math.round(((price - first.setFrom) / first.setFrom) * 10_000);
    if (Math.abs(driftBps) >= inputs.moveAfterBps) {
      const hour = stats ? ` (${(stats.move1hBps / 100).toFixed(1)}% in the last hour)` : "";
      intents.push({
        kind: "move",
        id: first.id,
        side,
        from: first.limit,
        limit: target,
        why: `Moved from ${usd(first.limit)} to ${usd(target)} · price drifted ${driftBps > 0 ? "up" : "down"} ${(Math.abs(driftBps) / 100).toFixed(1)}% since it was set${hour}`,
      });
    }
  }
  return intents;
}
