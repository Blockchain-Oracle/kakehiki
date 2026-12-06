import {
  BORROW,
  entityIdToEvmAddress,
  HEALTH_BPS,
  morphoGuardianAbi,
  NETWORK_CONFIG,
  type Network,
  usd,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { type EvmSigner, guardLive, PRIORITY, publicClient, readGuard } from "@kakehiki/hedera";
import { and, eq, gte } from "drizzle-orm";
import { erc20Abi, type Hex } from "viem";
import type { Role } from "../market";
import { topUpFloats } from "./float";
import { PUBLISH_STEPS } from "./provision";

const POLICY_STEP = PUBLISH_STEPS.indexOf("policy");

/**
 * The House's own Liquidation guardian (flows/defi-jobs.md §3): it guards the House's HBAR-backed USDC loan on Morpho,
 * so the guardian board is never empty and every rescue it makes is a real one, on the oracle's real price. Unlike
 * the House's other agents it is owned by the House account, because a guard belongs to the loan's owner: the House
 * signs `guard` the way a borrower does on the Borrow page, with the keeper's own signer so their nonces never race.
 * The House runs its loan tightly, a 1.60 trigger, so its guardian is seen at work whenever HBAR slips.
 */
export const HOUSE_GUARDIAN = {
  name: "House Guardian",
  bio: "The House's Liquidation guardian: keeps the House's HBAR-backed USDC loan above 1.60 by repaying from its USDC",
  instructions:
    "Repay from USDC; the House keeps its HBAR for fees. When the news points to a sharp HBAR drop, restore the target in full.",
  roll: 17,
  trigger: 1.6,
  target: 1.75,
  perActionUsd: 0.25,
  budgetUsd: 1,
} as const;

const HOUSE_SOURCES = ["coindesk", "theblock", "cointelegraph", "decrypt", "bitcoinmagazine", "defiant"];

export class HouseGuardian {
  lastError: string | null = null;
  private busy = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly house: Role,
    private readonly signer: EvmSigner,
  ) {}

  async tick(): Promise<void> {
    if (this.busy || !BORROW[this.network]?.guardian) return;
    this.busy = true;
    try {
      await this.seed();
      await this.sign();
      const floats = await topUpFloats(this.db, this.network, this.house, [this.house.accountId]);
      if (floats.lastError) throw new Error(floats.lastError);
      this.lastError = null;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      console.error(`[house-guardian:${this.network}]`, this.lastError);
    } finally {
      this.busy = false;
    }
  }

  private async seed(): Promise<void> {
    const [have] = await this.db
      .select({ id: schema.agents.id })
      .from(schema.agents)
      .where(
        and(
          eq(schema.agents.net, this.network),
          eq(schema.agents.isHouse, true),
          eq(schema.agents.name, HOUSE_GUARDIAN.name),
        ),
      );
    if (have) return;
    const g = HOUSE_GUARDIAN;
    await this.db.insert(schema.agents).values({
      net: this.network,
      ownerAccount: this.house.accountId,
      ownerEvm: this.signer.address.toLowerCase(),
      kind: "liquidation_guardian",
      name: g.name,
      autonomy: "auto",
      state: "publishing",
      isHouse: true,
      limits: { perTradeUsd: g.perActionUsd, perDayUsd: g.budgetUsd, budgetUsd: g.budgetUsd, expiresDay: 0 },
      settings: {
        bio: g.bio,
        picture: { kind: "face", roll: g.roll },
        inputs: {
          assets: ["HBAR"],
          cadences: [],
          sources: HOUSE_SOURCES,
          moveBps: 0,
          persona: "careful",
          instructions: g.instructions,
        },
        guardian: { trigger: g.trigger, target: g.target, source: "repay", hbarForTopUps: 0 },
      },
    });
    console.log(`[house-guardian:${this.network}] seeded ${g.name}`);
  }

  /** The House's two signatures once the provisioner has brought its guardian this far: the USDC limit, then `guard`. */
  private async sign(): Promise<void> {
    const market = BORROW[this.network];
    if (!market?.guardian) return;
    const ready = await this.db
      .select()
      .from(schema.agents)
      .where(
        and(
          eq(schema.agents.net, this.network),
          eq(schema.agents.isHouse, true),
          eq(schema.agents.ownerAccount, this.house.accountId),
          eq(schema.agents.kind, "liquidation_guardian"),
          eq(schema.agents.state, "publishing"),
          gte(schema.agents.publishStep, POLICY_STEP),
        ),
      );
    for (const row of ready) {
      if (!row.evmAddress) continue;
      const agent = row.evmAddress as Hex;
      const guard = await readGuard(this.network, this.signer.address);
      // Already ours and live: PolicyWatch makes it active. Once set, the House decides, not this loop.
      if (guard && guard.agent.toLowerCase() === agent.toLowerCase() && guardLive(guard)) continue;
      const limits = row.limits as { perTradeUsd: number; budgetUsd: number };
      const terms = (row.settings as { guardian?: { trigger: number; target: number } }).guardian;
      if (!terms) continue;
      await this.approve(market.guardian.address, limits.budgetUsd);
      const sent = await this.signer.send(
        {
          address: market.guardian.address,
          abi: morphoGuardianAbi,
          functionName: "guard",
          args: [
            agent,
            usd(limits.perTradeUsd),
            usd(limits.budgetUsd),
            BigInt(Math.round(terms.trigger * HEALTH_BPS)),
            BigInt(Math.round(terms.target * HEALTH_BPS)),
            0n,
          ],
        },
        PRIORITY.admin,
      );
      if (sent.kind !== "mined" || !sent.success)
        throw new Error(`${row.name}: guard ${sent.kind === "refused" ? sent.error : "reverted"}`);
      console.log(`[house-guardian:${this.network}] ${row.name}: guard set ${sent.hash}`);
    }
  }

  /** The House's USDC limit for the guardian contract: exactly the budget, since a guard spends from it alone. */
  private async approve(spender: Hex, usdAmount: number): Promise<void> {
    const usdc = entityIdToEvmAddress(NETWORK_CONFIG[this.network].usdc) as Hex;
    const allowed = (await publicClient(this.network).readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "allowance",
      args: [this.signer.address, spender],
    })) as bigint;
    if (allowed >= usd(usdAmount)) return;
    const sent = await this.signer.send(
      { address: usdc, abi: erc20Abi, functionName: "approve", args: [spender, usd(usdAmount)] },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      throw new Error(`approve the guardian: ${sent.kind === "refused" ? sent.error : "reverted"}`);
  }
}
