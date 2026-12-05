import { agentPolicyAbi, type Network } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { publicClient } from "@kakehiki/hedera";
import { and, eq, gte } from "drizzle-orm";
import type { Hex } from "viem";
import type { Market } from "../market";
import { PUBLISH_STEPS } from "./provision";

const POLICY_STEP = PUBLISH_STEPS.indexOf("policy");

/**
 * An agent goes live once its owner's `AgentPolicy.set` for it is on chain (the budget Hedera and our contract
 * enforce, flows/agents.md §1); and an active agent whose owner revoked it on chain, from any wallet, is stopped.
 */
export class PolicyWatch {
  lastError: string | null = null;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market,
  ) {}

  private active(owner: Hex, agent: Hex): Promise<boolean> {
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
      if (await this.active(row.ownerEvm as Hex, row.evmAddress as Hex))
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
      if (!row.ownerEvm || !row.evmAddress) continue;
      if (!(await this.active(row.ownerEvm as Hex, row.evmAddress as Hex)))
        await this.db
          .update(schema.agents)
          .set({
            state: "stopped",
            settings: { ...(row.settings as object), stoppedWhy: "policy revoked or expired on chain" },
          })
          .where(eq(schema.agents.id, row.id));
    }
  }
}
