import { type EntityId, evmAddressToEntityId, type Network } from "@kakehiki/core";
import type { CallRow } from "@kakehiki/db";
import { accountByEvmAddress } from "@kakehiki/hedera";
import type { Hex } from "viem";

/** An alias that has no account yet is asked again after this long (it may be a hollow account being completed). */
const MISS_TTL_MS = 5 * 60_000;
/** A lookup that takes longer leaves the row as it is this time: the board never waits on the mirror. */
const LOOKUP_BUDGET_MS = 1_500;

const known = new Map<string, EntityId>();
const missed = new Map<string, number>();

/**
 * The `0.0.x` an EVM address belongs to: a long-zero address is its own ID; an alias (what an ECDSA account signs as)
 * is looked up on the mirror once and kept. Null while no account holds it.
 */
async function idOf(net: Network, address: string): Promise<EntityId | null> {
  const long = evmAddressToEntityId(address as Hex);
  if (long) return long;
  const key = `${net}:${address}`;
  const hit = known.get(key);
  if (hit) return hit;
  if ((missed.get(key) ?? 0) > Date.now()) return null;
  const id = await accountByEvmAddress(net, address as Hex).catch(() => null);
  if (id) known.set(key, id);
  else missed.set(key, Date.now() + MISS_TTL_MS);
  return id;
}

/**
 * Calls with each owner's Hedera ID filled in, so every list names a person by the `0.0.x` they see everywhere else,
 * not by their EVM alias. Addresses the mirror hasn't answered for within the budget keep their short address.
 */
export async function withOwnerIds(net: Network, calls: CallRow[]): Promise<CallRow[]> {
  const owners = [...new Set(calls.map((c) => c.owner))];
  const ids = new Map<string, EntityId | null>();
  const lookups = Promise.all(owners.map(async (o) => ids.set(o, await idOf(net, o))));
  await Promise.race([lookups, new Promise((resolve) => setTimeout(resolve, LOOKUP_BUDGET_MS))]);
  return calls.map((c) => ({ ...c, ownerId: ids.get(c.owner) ?? null }));
}
