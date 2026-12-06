import { PrivateKey, TokenAssociateTransaction } from "@hiero-ledger/sdk";
import {
  type Asset,
  agentPolicyAbi,
  DCA_RULES,
  dcaDepositTinybars,
  dcaFirstDue,
  dcaSchedulerAbi,
  type EntityId,
  entityIdToEvmAddress,
  JOBS,
  NETWORK_CONFIG,
  type Network,
  orderVaultAbi,
  type Persona,
  SMART_DCA,
  usd,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import {
  EvmSigner,
  findDcaPlan,
  grantLive,
  PRIORITY,
  publicClient,
  readGrant,
  tokenRelationship,
} from "@kakehiki/hedera";
import { and, eq, gte } from "drizzle-orm";
import { erc20Abi, type Hex } from "viem";
import type { Market, Role } from "../market";
import { topUpFloats } from "./float";
import { agentClient } from "./identity";
import type { DcaInputs, OrdersInputs } from "./jobs";
import { PUBLISH_STEPS } from "./provision";

const POLICY_STEP = PUBLISH_STEPS.indexOf("policy");

interface HouseTrader {
  name: string;
  bio: string;
  persona: Persona;
  instructions: string;
  assets: Asset[];
  cadences: ("5m" | "15m")[];
  moveBps: number;
  perTradeUsd: number;
  perDayUsd: number;
  budgetUsd: number;
  roll: number;
}

/**
 * The House's own News traders (flows/agents.md §5): owned by the agents role, run by the same runner under the same
 * gate and AgentPolicy as anyone's, marked House, so the board is never empty. Two styles, so their records differ.
 */
export const HOUSE_TRADERS: readonly HouseTrader[] = [
  {
    name: "House Steady",
    bio: "The House's careful News trader: acts only on clear, fresh news",
    persona: "careful",
    instructions: "Prefer 15-minute rounds. Hold when headlines disagree or are older than an hour.",
    assets: ["BTC", "ETH", "HBAR"],
    cadences: ["5m", "15m"],
    moveBps: 30,
    perTradeUsd: 1,
    perDayUsd: 5,
    budgetUsd: 25,
    roll: 3,
  },
  {
    name: "House Momentum",
    bio: "The House's momentum News trader: follows a fresh headline the way the price moves",
    persona: "momentum",
    instructions:
      "Prefer 5-minute rounds when the last 15 minutes already moved the same way as the headline.",
    assets: ["BTC", "ETH", "HBAR"],
    cadences: ["5m", "15m"],
    moveBps: 25,
    perTradeUsd: 1,
    perDayUsd: 5,
    budgetUsd: 25,
    roll: 7,
  },
];

interface HouseJob {
  name: string;
  kind: "smart_dca" | "order_manager";
  bio: string;
  persona: Persona;
  instructions: string;
  budgetUsd: number;
  roll: number;
  dca?: Omit<DcaInputs, "atUtcHour">;
  orders?: OrdersInputs;
}

/**
 * The House's own DeFi jobs (flows/defi-jobs.md §1–2), owned and signed for by the agents role like its traders, so
 * the Smart DCA and Order manager boards are never empty: a daily HBAR buyer and a buy order kept under the price.
 */
export const HOUSE_JOBS: readonly HouseJob[] = [
  {
    name: "House Saver",
    kind: "smart_dca",
    bio: "The House's Smart DCA: buys HBAR once a day, more when it's under its 7-day average",
    persona: "careful",
    instructions:
      "Skip a day when the pool is far from Chainlink's price or the news points to a sharp drop that day.",
    budgetUsd: 1,
    roll: 11,
    dca: { baseUsd: 0.25, minMul: 0.5, maxMul: 2, period: "daily", floorUsd: 0.1 },
  },
  {
    name: "House Ladder",
    kind: "order_manager",
    bio: "The House's Order manager: keeps a buy order under HBAR's price and moves it as the price drifts",
    persona: "careful",
    instructions:
      "Widen the buy order when the news is negative for HBAR; keep it close when the market is calm.",
    budgetUsd: 1,
    roll: 13,
    orders: {
      sides: ["buy"],
      sizeUsd: 0.5,
      buyBelowBps: 300,
      sellAboveBps: 300,
      moveAfterBps: 200,
      hbarForSells: 0,
      venue: "order_vault",
    },
  },
];

const HOUSE_SOURCES = ["coindesk", "theblock", "cointelegraph", "decrypt", "bitcoinmagazine", "defiant"];
const WEIBARS_PER_TINYBAR = 10n ** 10n;

/** What the House approves the vault for: its agents' budgets together, so one approval lasts the season. */
const ALLOWANCE_USD = HOUSE_TRADERS.reduce((s, t) => s + t.budgetUsd, 0);

/**
 * Seeds the House's News traders as `publishing` for the provisioner, then signs, as their owner, what a person
 * signs in the app: the spending limit its calls draw on and its limits on chain (`AgentPolicy.set`).
 */
export class HouseAgents {
  lastError: string | null = null;
  private readonly signer: EvmSigner;
  private busy = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market,
    private readonly role: Role,
  ) {
    this.signer = new EvmSigner(network, role.privateKey);
  }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.seed();
      await this.sign();
      const floats = await topUpFloats(this.db, this.network, this.role, [this.role.accountId]);
      if (floats.lastError) throw new Error(floats.lastError);
      this.lastError = null;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      console.error(`[house-agents:${this.network}]`, this.lastError);
    } finally {
      this.busy = false;
    }
  }

  private async seed(): Promise<void> {
    const have = await this.db
      .select({ name: schema.agents.name })
      .from(schema.agents)
      .where(and(eq(schema.agents.net, this.network), eq(schema.agents.isHouse, true)));
    const names = new Set(have.map((h) => h.name));
    for (const t of HOUSE_TRADERS) {
      if (names.has(t.name)) continue;
      await this.db.insert(schema.agents).values({
        net: this.network,
        ownerAccount: this.role.accountId,
        ownerEvm: this.signer.address.toLowerCase(),
        kind: "news_trader",
        name: t.name,
        autonomy: "auto",
        state: "publishing",
        isHouse: true,
        limits: {
          perTradeUsd: t.perTradeUsd,
          perDayUsd: t.perDayUsd,
          budgetUsd: t.budgetUsd,
          expiresDay: 0,
          assets: t.assets,
          cadences: t.cadences,
        },
        settings: {
          bio: t.bio,
          picture: { kind: "face", roll: t.roll },
          inputs: {
            assets: t.assets,
            cadences: t.cadences,
            sources: ["coindesk", "theblock", "cointelegraph", "decrypt", "bitcoinmagazine", "defiant"],
            moveBps: t.moveBps,
            persona: t.persona,
            instructions: t.instructions,
          },
        },
      });
      console.log(`[house-agents:${this.network}] seeded ${t.name}`);
    }
    if (!JOBS[this.network]) return;
    for (const j of HOUSE_JOBS) {
      if (names.has(j.name)) continue;
      const perTrade = j.dca ? j.dca.baseUsd * j.dca.maxMul : (j.orders?.sizeUsd ?? 0);
      await this.db.insert(schema.agents).values({
        net: this.network,
        ownerAccount: this.role.accountId,
        ownerEvm: this.signer.address.toLowerCase(),
        kind: j.kind,
        name: j.name,
        autonomy: "auto",
        state: "publishing",
        isHouse: true,
        limits: { perTradeUsd: perTrade, perDayUsd: perTrade * 4, budgetUsd: j.budgetUsd, expiresDay: 0 },
        settings: {
          bio: j.bio,
          picture: { kind: "face", roll: j.roll },
          inputs: {
            assets: ["HBAR"],
            cadences: [],
            sources: HOUSE_SOURCES,
            moveBps: 0,
            persona: j.persona,
            instructions: j.instructions,
          },
          // Its first buy at the next whole hour, then daily at that hour.
          ...(j.dca ? { dca: { ...j.dca, atUtcHour: (new Date().getUTCHours() + 1) % 24 } } : {}),
          ...(j.orders ? { orders: j.orders } : {}),
        },
      });
      console.log(`[house-agents:${this.network}] seeded ${j.name}`);
    }
  }

  /** The owner's two signatures for each House agent the provisioner has brought this far. */
  private async sign(): Promise<void> {
    const ready = await this.db
      .select()
      .from(schema.agents)
      .where(
        and(
          eq(schema.agents.net, this.network),
          eq(schema.agents.isHouse, true),
          // Its own: the House Guardian belongs to the House account and signs in `HouseGuardian`.
          eq(schema.agents.ownerAccount, this.role.accountId),
          eq(schema.agents.state, "publishing"),
          gte(schema.agents.publishStep, POLICY_STEP),
        ),
      );
    if (ready.length === 0) return;
    await this.allowVault();
    const policy = this.market.contracts.AgentPolicy.address as Hex;
    for (const row of ready) {
      if (!row.evmAddress) continue;
      if (row.kind === "smart_dca") {
        await this.openPlan(row);
        continue;
      }
      if (row.kind === "order_manager") {
        await this.grantOrders(row);
        continue;
      }
      const active = (await publicClient(this.network).readContract({
        address: policy,
        abi: agentPolicyAbi,
        functionName: "isActive",
        args: [this.signer.address, row.evmAddress as Hex],
      })) as boolean;
      if (active) continue;
      const limits = row.limits as {
        perTradeUsd: number;
        perDayUsd: number;
        assets: Asset[];
        cadences: string[];
      };
      const assets = (["BTC", "ETH", "HBAR"] as const).reduce(
        (m, a, i) => (limits.assets.includes(a) ? m | (1 << i) : m),
        0,
      );
      const cadences = (["5m", "15m"] as const).reduce(
        (m, c, i) => (limits.cadences.includes(c) ? m | (1 << i) : m),
        0,
      );
      const sent = await this.signer.send(
        {
          address: policy,
          abi: agentPolicyAbi,
          functionName: "set",
          args: [row.evmAddress as Hex, usd(limits.perTradeUsd), usd(limits.perDayUsd), assets, cadences, 0],
        },
        PRIORITY.admin,
      );
      if (sent.kind !== "mined" || !sent.success)
        throw new Error(`${row.name}: AgentPolicy.set ${sent.kind === "refused" ? sent.error : "reverted"}`);
      console.log(`[house-agents:${this.network}] ${row.name}: policy set ${sent.hash}`);
    }
  }

  /** A House Smart DCA agent's plan on DcaScheduler, as its owner opens it in the app: USDC limit, then `open`. */
  private async openPlan(row: typeof schema.agents.$inferSelect): Promise<void> {
    const jobs = JOBS[this.network];
    const d = (row.settings as { dca?: DcaInputs }).dca;
    if (!jobs || !d) return;
    // One plan per House agent: once opened (even if it later stopped), its owner decides, not this loop.
    if (await findDcaPlan(this.network, row.evmAddress as Hex, this.signer.address)) return;
    const budgetUsd = (row.limits as { budgetUsd: number }).budgetUsd;
    await this.approve(jobs.DcaScheduler.address, budgetUsd);
    const periodS = SMART_DCA.periods.find((p) => p.id === d.period)?.seconds ?? 86_400;
    const deposit = dcaDepositTinybars(jobs.reserveGasPrice, SMART_DCA.backstopRuns);
    const sent = await this.signer.send(
      {
        address: jobs.DcaScheduler.address,
        abi: dcaSchedulerAbi,
        functionName: "open",
        args: [
          row.evmAddress as Hex,
          usd(d.baseUsd),
          BigInt(Math.round(d.minMul * 10_000)),
          BigInt(Math.round(d.maxMul * 10_000)),
          BigInt(periodS),
          BigInt(dcaFirstDue(periodS, d.atUtcHour)),
          usd(budgetUsd),
          BigInt(DCA_RULES.backstopGas),
        ],
        value: deposit * WEIBARS_PER_TINYBAR,
        gas: 2_000_000n,
      },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      throw new Error(`${row.name}: DcaScheduler.open ${sent.kind === "refused" ? sent.error : "reverted"}`);
    console.log(`[house-agents:${this.network}] ${row.name}: plan opened ${sent.hash}`);
  }

  /** A House Order manager's grant on the order vault: USDC limit for its buys, then `grant`. */
  private async grantOrders(row: typeof schema.agents.$inferSelect): Promise<void> {
    const jobs = JOBS[this.network];
    const o = (row.settings as { orders?: OrdersInputs }).orders;
    if (!jobs || !o) return;
    if (grantLive(await readGrant(this.network, this.signer.address, row.evmAddress as Hex))) return;
    const budgetUsd = (row.limits as { budgetUsd: number }).budgetUsd;
    if (o.sides.includes("buy")) await this.approve(jobs.OrderVault.address, budgetUsd);
    const sent = await this.signer.send(
      {
        address: jobs.OrderVault.address,
        abi: orderVaultAbi,
        functionName: "grant",
        args: [row.evmAddress as Hex, usd(o.sizeUsd), 0n],
      },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      throw new Error(`${row.name}: OrderVault.grant ${sent.kind === "refused" ? sent.error : "reverted"}`);
    console.log(`[house-agents:${this.network}] ${row.name}: grant set ${sent.hash}`);
  }

  /** The agents role's USDC limit for one of the job contracts, raised to at least `usdAmount`. */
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
      throw new Error(`approve ${spender}: ${sent.kind === "refused" ? sent.error : "reverted"}`);
  }

  /** The House agents' shared spending limit to the vault, associating USDC with the agents role first if needed. */
  private async allowVault(): Promise<void> {
    const usdcId = NETWORK_CONFIG[this.network].usdc;
    const usdc = entityIdToEvmAddress(usdcId) as Hex;
    const vault = this.market.contracts.HouseVault.address as Hex;
    if (!(await tokenRelationship(this.network, this.role.accountId, usdcId))) {
      const key = PrivateKey.fromStringECDSA(this.role.privateKey.slice(2));
      const client = agentClient(this.network, this.role.accountId as EntityId, key);
      try {
        const tx = await new TokenAssociateTransaction()
          .setAccountId(this.role.accountId)
          .setTokenIds([usdcId])
          .freezeWith(client)
          .sign(key);
        await (await tx.execute(client)).getReceipt(client);
        console.log(`[house-agents:${this.network}] associated USDC with ${this.role.accountId}`);
      } finally {
        client.close();
      }
    }
    const allowed = (await publicClient(this.network).readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "allowance",
      args: [this.signer.address, vault],
    })) as bigint;
    if (allowed >= usd(ALLOWANCE_USD)) return;
    const sent = await this.signer.send(
      { address: usdc, abi: erc20Abi, functionName: "approve", args: [vault, usd(ALLOWANCE_USD)] },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      throw new Error(`approve the vault: ${sent.kind === "refused" ? sent.error : "reverted"}`);
  }
}
