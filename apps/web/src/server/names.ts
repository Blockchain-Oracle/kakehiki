import { type EntityId, evmAddressToEntityId, type Network } from "@kakehiki/core";
import { type CallRow, schema } from "@kakehiki/db";
import { accountByEvmAddress } from "@kakehiki/hedera";
import { and, eq, inArray } from "drizzle-orm";
import type { Hex } from "viem";
import { db } from "./db";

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
  const agentAddresses = [...new Set(calls.flatMap((c) => (c.agent ? [c.agent.toLowerCase()] : [])))];
  const [, agents] = await Promise.all([
    Promise.race([lookups, new Promise((resolve) => setTimeout(resolve, LOOKUP_BUDGET_MS))]),
    agentAddresses.length === 0
      ? []
      : db()
          .select({ id: schema.agents.id, name: schema.agents.name, evm: schema.agents.evmAddress })
          .from(schema.agents)
          .where(and(eq(schema.agents.net, net), inArray(schema.agents.evmAddress, agentAddresses)))
          .catch(() => []),
  ]);
  const byEvm = new Map(agents.map((a) => [String(a.evm).toLowerCase(), a]));
  return calls.map((c) => {
    const agent = c.agent ? byEvm.get(c.agent.toLowerCase()) : undefined;
    return {
      ...c,
      ownerId: ids.get(c.owner) ?? null,
      agentName: agent?.name ?? null,
      agentId: agent?.id ?? null,
    };
  });
}
