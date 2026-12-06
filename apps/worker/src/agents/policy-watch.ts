import { agentPolicyAbi, type Network } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import {
  findDcaPlan,
  grantLive,
  guardLive,
  publicClient,
  readDcaPlan,
  readGrant,
  readGuard,
} from "@kakehiki/hedera";
import { and, eq, gte } from "drizzle-orm";
import type { Hex } from "viem";
import type { Market } from "../market";
import { PUBLISH_STEPS } from "./provision";

const POLICY_STEP = PUBLISH_STEPS.indexOf("policy");

type AgentRow = typeof schema.agents.$inferSelect;

/** Why a running agent stopped when its owner took its authority back on chain, by kind. */
const REVOKED: Record<string, string> = {
  news_trader: "policy revoked or expired on chain",
  order_manager: "grant revoked or expired on chain",
};

/**
 * An agent goes live once its owner's authority for it is on chain, each kind its own: a News trader's
 * `AgentPolicy.set` (the budget Hedera and our contract enforce, flows/agents.md §1), a Smart DCA plan opened on
 * DcaScheduler, an Order manager's grant on the order vault, a Liquidation guardian's guard on MorphoGuardian.
 * An active agent whose owner revoked it, from any wallet, is stopped; a Smart DCA plan that stops or a guard that
 * ends is written to the agent's topic by the agent itself (runner), not here.
 */
export class PolicyWatch {
  lastError: string | null = null;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market,
  ) {}

  private async live(row: AgentRow): Promise<boolean> {
    const owner = row.ownerEvm as Hex;
    const agent = row.evmAddress as Hex;
    if (row.kind === "smart_dca") {
      const planId = await findDcaPlan(this.network, agent, owner);
      return planId !== null && (await readDcaPlan(this.network, planId)).active;
    }
    if (row.kind === "order_manager") return grantLive(await readGrant(this.network, owner, agent));
    if (row.kind === "liquidation_guardian") {
      const guard = await readGuard(this.network, owner);
      return guard !== null && guard.agent.toLowerCase() === agent.toLowerCase() && guardLive(guard);
    }
    // A Treasury agent signs nothing on its owner's behalf (it only proposes): live once its treasury lists it.
    if (row.kind === "treasury") {
      const [treasury] = await this.db
        .select({ owners: schema.treasuries.owners })
        .from(schema.treasuries)
        .where(and(eq(schema.treasuries.net, this.network), eq(schema.treasuries.agentId, row.id)));
      return !!treasury && treasury.owners.some((o) => o.accountId === row.ownerAccount);
    }
    return publicClient(this.network).readContract({
      address: this.market.contracts.AgentPolicy.address as Hex,
      abi: agentPolicyAbi,
      functionName: "isActive",
      args: [owner, agent],
    }) as Promise<boolean>;
  }

  async tick(): Promise<void> {
    const waiting = await this.db
      .select()
      .from(schema.agents)
      .where(
        and(
          eq(schema.agents.net, this.network),
          eq(schema.agents.state, "publishing"),
          gte(schema.agents.publishStep, POLICY_STEP),
        ),
      );
    for (const row of waiting) {
      if (!row.ownerEvm || !row.evmAddress) continue;
      if (await this.live(row))
        await this.db
          .update(schema.agents)
          .set({ state: "active", publishStep: POLICY_STEP + 1 })
          .where(eq(schema.agents.id, row.id));
    }
    const running = await this.db
      .select()
      .from(schema.agents)
      .where(and(eq(schema.agents.net, this.network), eq(schema.agents.state, "active")));
    for (const row of running) {
      const why = REVOKED[row.kind];
      if (!why || !row.ownerEvm || !row.evmAddress) continue;
      if (!(await this.live(row)))
        await this.db
          .update(schema.agents)
          .set({ state: "stopped", settings: { ...(row.settings as object), stoppedWhy: why } })
          .where(eq(schema.agents.id, row.id));
    }
  }
}
