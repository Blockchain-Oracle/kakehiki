import { Hbar, HbarUnit, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
import { type EntityId, floatOf, type Network } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { accountInfo } from "@kakehiki/hedera";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Role } from "../market";
import { agentClient } from "./identity";

const TINYBARS = 100_000_000;
/** One top-up per agent a day (flows/agents.md "Fees"). */
const ONCE_PER_MS = 20 * 3_600_000;

/**
 * An agent pays its own fees from its HBAR float. For agents whose owner can't easily add HBAR (a test account's, the
 * House's own), a payer we run brings a float under `topUpBelowHbar` back to `topUpToHbar`, once a day at most, with a
 * memo naming the agent. Anyone else's agent says `agent-no-hbar` and its owner adds HBAR from the agent's page.
 */
export async function topUpFloats(
  db: Db,
  network: Network,
  payer: Role,
  owners: readonly string[],
): Promise<{ sent: number; lastError: string | null }> {
  if (owners.length === 0) return { sent: 0, lastError: null };
  const rows = await db
    .select()
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, network),
        inArray(schema.agents.ownerAccount, [...owners]),
        inArray(schema.agents.state, ["active", "paused"]),
        isNull(schema.agents.deletedAt),
        sql`${schema.agents.accountId} is not null`,
      ),
    );
  const nowMs = Date.now();
  let sent = 0;
  let lastError: string | null = null;
  for (const row of rows) {
    const settings = row.settings as { floatTopUpAt?: number };
    if (nowMs - (settings.floatTopUpAt ?? 0) < ONCE_PER_MS) continue;
    const float = floatOf(row.kind);
    const info = await accountInfo(network, row.accountId as EntityId).catch(() => null);
    if (!info || info.tinybars >= float.topUpBelowHbar * TINYBARS) continue;
    const tinybars = Math.round(float.topUpToHbar * TINYBARS - info.tinybars);
    const key = PrivateKey.fromStringECDSA(payer.privateKey.replace(/^0x/, ""));
    const client = agentClient(network, payer.accountId as EntityId, key);
    try {
      const tx = await new TransferTransaction()
        .addHbarTransfer(payer.accountId, Hbar.from(-tinybars, HbarUnit.Tinybar))
        .addHbarTransfer(row.accountId as string, Hbar.from(tinybars, HbarUnit.Tinybar))
        .setTransactionMemo(`kakehiki float for ${row.name}`.slice(0, 100))
        .freezeWith(client)
        .sign(key);
      const response = await tx.execute(client);
      await response.getReceipt(client);
      await db
        .update(schema.agents)
        .set({
          settings: sql`${schema.agents.settings} || ${JSON.stringify({ floatTopUpAt: nowMs })}::jsonb`,
        })
        .where(eq(schema.agents.id, row.id));
      sent += 1;
      console.log(
        `[float:${network}] ${row.name}: +${(tinybars / TINYBARS).toFixed(2)} HBAR from ${payer.accountId} (${response.transactionId})`,
      );
    } catch (error) {
      lastError = `${row.name}: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      client.close();
    }
  }
  return { sent, lastError };
}
