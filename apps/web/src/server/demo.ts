import { ASSETS, type Asset, currentDeployment, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { decisionTitle, plainWhy, sentence } from "@/agents/format";
import { DEMO } from "@/copy/demo";
import { formatPrice, formatUsdc } from "@/markets/format";
import { seriesHref } from "@/markets/model";
import { hashscanTx } from "@/wallet/sign";
import { decisionView } from "./agents";
import { db } from "./db";

/** One link out to Hedera: the words say which transaction or record it is. */
export interface DemoLink {
  label: string;
  href: string;
}

/** How an outcome word is coloured: Up's and Down's own colours, or the error colour. */
export type DemoTone = "up" | "down" | "critical" | null;

/** One thing that happened (a round, a call, a decision), with every transaction of it. */
export interface DemoRow {
  key: string;
  title: string;
  /** The market it was on, drawn as its logo before the title. */
  asset: Asset | null;
  /** Who did it: an agent (its face, linked to its page when we know it) or a person. */
  by: { id: string | null; name: string } | "person" | null;
  outcome: { text: string; tone: DemoTone } | null;
  detail: string | null;
  /** It ran on an earlier deployment's contracts (said once per section, not on every row). */
  older: boolean;
  atMs: number;
  /** Its page in the app, when it has one. */
  open: string | null;
  links: DemoLink[];
}

export type DemoSectionId = keyof typeof DEMO.sections;

export interface DemoSection {
  id: DemoSectionId;
  rows: DemoRow[];
  /** How many there have been in all on this deployment; null where it wasn't counted. */
  total: number | null;
  /** The contract or topic it runs on, opened on HashScan. */
  on: DemoLink[];
  failed: boolean;
}

export interface Demo {
  sections: DemoSection[];
  /** The newest agent decision's page, for "what to try first". */
  newestDecision: string | null;
}

/** Rows per section: the newest few, enough to show the pattern without a wall. */
const ROWS = 5;
/** DeFi jobs show one row per kind of job, so a busy kind doesn't hide the others. */
const JOB_ROWS = 8;
const SHOW_JOBS = [
  "guardian_repay",
  "guardian_top_up",
  "order_place",
  "order_move",
  "order_cancel",
  "dca_buy",
  "treasury_swap",
  "treasury_allowance",
  "swap",
  "pool_trade",
  "move_range",
];
const HOUSE_PRICING = ["set_sigma", "set_spread", "set_tilt", "set_skew", "hold_new_risk", "resume_new_risk"];

const asAsset = (a: string): Asset | null => ASSETS.find((x) => x === a.toUpperCase()) ?? null;
const cadenceName = (c: string) => c.replace("m", " min");
const message = (net: Network, topic: string, seq: number) =>
  `${NETWORK_CONFIG[net].hashscanUrl}/topic/${topic}/message/${seq}`;
const contractLink = (net: Network, name: string, id: string): DemoLink => ({
  label: name,
  href: `${NETWORK_CONFIG[net].hashscanUrl}/contract/${id}`,
});
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "0");

/** Every section of /demo for a network, each read on its own: one failing leaves the others standing. */
export async function readDemo(net: Network): Promise<Demo | null> {
  const deployment = currentDeployment(net);
  if (!deployment) return null;
  const version = deployment.version;
  const c = deployment.contracts;
  const names = await agentNames(net);
  /** An agent by the address a contract saw, or a person when there was none. */
  const caller = (evm: string | null | undefined): DemoRow["by"] => {
    if (!evm) return "person";
    const agent = names.get(evm.toLowerCase());
    return agent ? { id: agent.id, name: agent.name } : { id: null, name: sentence(DEMO.row.someAgent) };
  };
  const nameOf = (evm: string | null) =>
    evm ? (names.get(evm.toLowerCase())?.name ?? DEMO.row.someAgent) : DEMO.row.aPerson.toLowerCase();

  const section = async (
    id: DemoSectionId,
    on: DemoLink[],
    read: () => Promise<{ rows: DemoRow[]; total: number | null }>,
  ): Promise<DemoSection> => {
    try {
      const { rows, total } = await read();
      return { id, rows, total, on, failed: false };
    } catch (error) {
      console.error(`demo section ${id} failed`, error);
      return { id, rows: [], total: null, on, failed: true };
    }
  };

  const book = contractLink(net, "RoundBook", c.RoundBook.id);
  const vault = contractLink(net, "HouseVault", c.HouseVault.id);
  const gate = contractLink(net, "PriceGate", c.PriceGate.id);
  const policy = contractLink(net, "AgentPolicy", c.AgentPolicy.id);
  const agents = [...new Map([...names.values()].map((a) => [a.id, a])).values()];
  const house = agents.find((a) => a.kind === "house");
  const hashscan = NETWORK_CONFIG[net].hashscanUrl;

  // The product's one line first: agents' decisions and their jobs, then the House, then the market.
  const sections = await Promise.all([
    section("decisions", [], async () => {
      const ids = agents.filter((a) => a.kind !== "house").map((a) => a.id);
      // Decisions that sent a job are under DeFi jobs; here each agent's newest record of its thinking.
      return decisionRows(net, ids, null, names, { sent: false, one: "agent", rows: ROWS });
    }),

    section("jobs", [], async () =>
      decisionRows(
        net,
        agents.map((a) => a.id),
        SHOW_JOBS,
        names,
        { sent: true, one: "action", rows: JOB_ROWS },
      ),
    ),

    section(
      "house",
      house?.decisionTopicId ? [{ ...topicLink(net, house.decisionTopicId), label: DEMO.houseTopic }] : [],
      async () => {
        if (!house) return { rows: [], total: 0 };
        return decisionRows(net, [house.id], HOUSE_PRICING, names, { sent: null, one: "action", rows: ROWS });
      },
    ),

    section("rounds", [book], async () => {
      const r = schema.rounds;
      const rows = await db().select().from(r).where(eq(r.net, net)).orderBy(desc(r.startMs)).limit(ROWS);
      return {
        total: await count(r, eq(r.net, net)),
        rows: rows.map((x) => {
          const links: DemoLink[] = [{ label: DEMO.link.opened, href: hashscanTx(net, x.openedTx) }];
          if (x.finishedTx)
            links.push({
              label: x.status === "voided" ? DEMO.link.voided : DEMO.link.settled,
              href: hashscanTx(net, x.finishedTx),
            });
          const outcome: DemoRow["outcome"] =
            x.status === "voided"
              ? { text: DEMO.row.roundVoided(formatUsdc(x.refunds ?? 0n)), tone: null }
              : x.status === "settled"
                ? x.upWon
                  ? { text: DEMO.row.roundUp, tone: "up" }
                  : { text: DEMO.row.roundDown, tone: "down" }
                : { text: DEMO.row.roundOpen, tone: null };
          const asset = asAsset(x.asset);
          return {
            key: `round-${x.idx}`,
            title: DEMO.row.round(x.asset, cadenceName(x.cadence)),
            asset,
            by: null,
            outcome,
            detail: x.winnersPaid && x.winnersPaid > 0n ? DEMO.row.paid(formatUsdc(x.winnersPaid)) : null,
            older: x.version !== version,
            atMs: x.finishedAtMs ?? x.openedAtMs,
            open: asset ? seriesHref(asset, x.cadence) : null,
            links,
          };
        }),
      };
    }),

    section("calls", [book, vault], async () => {
      const p = schema.positions;
      const r = schema.rounds;
      const recent = await db()
        .select({ p, asset: r.asset, cadence: r.cadence })
        .from(p)
        .innerJoin(r, and(eq(r.net, p.net), eq(r.version, p.version), eq(r.idx, p.roundIdx)))
        .where(eq(p.net, net))
        .orderBy(desc(p.enteredAtMs))
        .limit(300);
      // Each caller's newest: every agent's, then people's on different series, so the section shows who calls.
      const seen = new Set<string>();
      const byAgents: typeof recent = [];
      const byPeople: typeof recent = [];
      for (const row of recent) {
        const agent = row.p.agent?.toLowerCase();
        const key = agent ? `a:${agent}` : `p:${row.asset}:${row.cadence}:${row.p.side}`;
        if (seen.has(key)) continue;
        seen.add(key);
        (agent ? byAgents : byPeople).push(row);
      }
      const picked = [...byAgents.slice(0, 3), ...byPeople]
        .slice(0, ROWS)
        .sort((a, b) => b.p.enteredAtMs - a.p.enteredAtMs);
      return {
        total: await count(p, eq(p.net, net)),
        rows: picked.map(({ p: x, asset, cadence }) => {
          const links: DemoLink[] = [{ label: DEMO.link.entered, href: hashscanTx(net, x.enteredTx) }];
          const refund = x.status === "refunded";
          if (x.paidTx)
            links.push({
              label: refund ? DEMO.link.refunded : DEMO.link.paid,
              href: hashscanTx(net, x.paidTx),
            });
          const outcome: DemoRow["outcome"] =
            x.status === "paid" || x.status === "claimable"
              ? { text: DEMO.row.won(formatUsdc(x.paidAmount ?? x.payout)), tone: "up" }
              : refund
                ? { text: DEMO.row.refunded(formatUsdc(x.paidAmount ?? x.stake)), tone: null }
                : x.status === "lost"
                  ? { text: DEMO.row.lost, tone: "down" }
                  : { text: DEMO.row.waiting, tone: null };
          const a = asAsset(asset);
          return {
            key: `call-${x.id}`,
            title: DEMO.row.call(
              x.side === "up" ? "Up" : "Down",
              formatUsdc(x.stake),
              `${asset} ${cadenceName(cadence)}`,
            ),
            asset: a,
            by: caller(x.agent),
            outcome,
            detail: null,
            older: x.version !== version,
            atMs: x.enteredAtMs,
            open: a ? seriesHref(a, cadence) : null,
            links,
          };
        }),
      };
    }),

    section("requests", [book], async () => {
      const q = schema.requests;
      const rows = await db()
        .select()
        .from(q)
        .where(eq(q.net, net))
        .orderBy(desc(q.requestedAtMs))
        .limit(ROWS);
      return {
        total: await count(q, eq(q.net, net)),
        rows: rows.map((x) => {
          const links: DemoLink[] = [{ label: DEMO.link.requested, href: hashscanTx(net, x.requestedTx) }];
          const closed =
            x.status === "filled"
              ? DEMO.link.filled
              : x.status === "not_filled"
                ? DEMO.link.notFilled
                : DEMO.link.expired;
          if (x.closedTx) links.push({ label: closed, href: hashscanTx(net, x.closedTx) });
          const outcome: DemoRow["outcome"] =
            x.status === "filled"
              ? {
                  text: DEMO.row.filled(x.price !== null ? `${Math.round(Number(x.price) / 1e16)}¢` : ""),
                  tone: null,
                }
              : x.status === "not_filled"
                ? { text: DEMO.row.notFilled, tone: "critical" }
                : x.status === "expired"
                  ? { text: DEMO.row.expired, tone: "critical" }
                  : { text: DEMO.row.pending, tone: null };
          return {
            key: `request-${x.kind}-${x.id}`,
            title:
              x.kind === "entry"
                ? DEMO.row.entry(x.side === "up" ? "Up" : "Down", formatUsdc(x.stake ?? 0n), x.asset)
                : DEMO.row.sellBack(x.asset),
            asset: asAsset(x.asset),
            by: caller(x.agent),
            outcome,
            detail: null,
            older: x.version !== version,
            atMs: x.closedAtMs ?? x.requestedAtMs,
            open: null,
            links,
          };
        }),
      };
    }),

    section("prices", [gate], async () => {
      const b = schema.boundaryProofs;
      const g = schema.boundaryPrices;
      const rows = await db()
        .select({ b, recorded: g.txHash, replaced: g.replaced })
        .from(b)
        .leftJoin(g, and(eq(g.net, b.net), eq(g.asset, b.asset), eq(g.boundaryMs, b.boundaryMs)))
        .where(and(eq(b.net, net), isNotNull(b.hcsSequence)))
        // Boundaries PriceGate recorded first (they show both records), then the newest proofs.
        .orderBy(sql`${g.recordedAtMs} desc nulls last`, desc(b.boundaryMs))
        .limit(ROWS);
      return {
        total: await count(b, and(eq(b.net, net), isNotNull(b.hcsSequence))),
        rows: rows.map(({ b: x, recorded, replaced }) => {
          const links: DemoLink[] = [];
          if (recorded) links.push({ label: DEMO.link.recorded, href: hashscanTx(net, recorded) });
          if (x.hcsTopicId && x.hcsSequence !== null)
            links.push({
              label: DEMO.link.proof(x.asset, x.hcsSequence),
              href: message(net, x.hcsTopicId, x.hcsSequence),
            });
          return {
            key: `price-${x.asset}-${x.boundaryMs}`,
            title: DEMO.row.price(x.asset, formatPrice(Number(x.price) / 10 ** x.decimals)),
            asset: asAsset(x.asset),
            by: null,
            outcome: null,
            detail: recorded ? (replaced ? DEMO.row.replaced : null) : DEMO.row.proofOnly,
            older: false,
            atMs: x.boundaryMs,
            open: null,
            links,
          };
        }),
      };
    }),

    section("vault", [vault], async () => {
      const e = schema.contractEvents;
      const where = and(
        eq(e.net, net),
        eq(e.contract, "HouseVault"),
        inArray(e.name, ["Payment", "HouseFee", "Deposited", "Withdrawn"]),
        // The House fee's own payment is the fee row's: one fee, one row.
        sql`not (${e.name} = 'Payment' and ${e.args}->>'kind' = '4')`,
      );
      const rows = await db().select().from(e).where(where).orderBy(desc(e.atMs)).limit(ROWS);
      return {
        total: await count(e, where),
        rows: rows.map((x) => {
          const a = x.args;
          const title =
            x.name === "Payment"
              ? DEMO.row.payment(
                  formatUsdc(str(a.amount)),
                  DEMO.row.payKinds[Number(a.kind)] ?? "",
                  nameOf(typeof a.to === "string" ? a.to : null),
                )
              : x.name === "HouseFee"
                ? DEMO.row.houseFee(formatUsdc(str(a.fee)), formatUsdc(str(a.surplus)))
                : x.name === "Deposited"
                  ? DEMO.row.deposited(formatUsdc(str(a.amount)))
                  : DEMO.row.withdrawn(formatUsdc(str(a.amount)));
          return {
            key: `vault-${x.consensusTs}-${x.logIndex}`,
            title,
            asset: null,
            by: null,
            outcome: null,
            detail: null,
            older: x.version !== version,
            atMs: x.atMs,
            open: "/house",
            links: [{ label: DEMO.link.vault[x.name] ?? x.name, href: hashscanTx(net, x.txHash) }],
          };
        }),
      };
    }),

    section("limits", [policy], async () => {
      const e = schema.contractEvents;
      const where = and(
        eq(e.net, net),
        eq(e.contract, "AgentPolicy"),
        inArray(e.name, ["AgentSet", "BudgetUsed", "AgentRevoked"]),
      );
      const rows = await db().select().from(e).where(where).orderBy(desc(e.atMs)).limit(ROWS);
      return {
        total: await count(e, where),
        rows: rows.map((x) => {
          const a = x.args;
          const title =
            x.name === "AgentSet"
              ? DEMO.row.limitsSet(formatUsdc(str(a.perTrade)), formatUsdc(str(a.perDay)))
              : x.name === "BudgetUsed"
                ? DEMO.row.spent(formatUsdc(str(a.amount)), formatUsdc(str(a.spentToday)))
                : DEMO.row.revoked;
          return {
            key: `limits-${x.consensusTs}-${x.logIndex}`,
            title,
            asset: null,
            by: caller(typeof a.agent === "string" ? a.agent : null),
            outcome: null,
            detail: null,
            older: x.version !== version,
            atMs: x.atMs,
            open: null,
            links: [{ label: DEMO.link.limits[x.name] ?? x.name, href: hashscanTx(net, x.txHash) }],
          };
        }),
      };
    }),

    section("schedules", [book], async () => {
      const s = schema.sweepSchedules;
      const e = schema.contractEvents;
      const where = eq(s.net, net);
      const [rows, swept] = await Promise.all([
        db().select().from(s).where(where).orderBy(desc(s.runsAtMs)).limit(ROWS),
        db()
          .select()
          .from(e)
          .where(and(eq(e.net, net), eq(e.contract, "RoundBook"), eq(e.name, "Swept")))
          .orderBy(desc(e.atMs))
          .limit(50),
      ]);
      // A schedule's run is RoundBook's Swept event for the same hour on the same contracts.
      const ran = new Map(swept.map((x) => [`${x.version}:${str(x.args.hour)}`, x]));
      return {
        total: await count(s, where),
        rows: rows.map((x) => {
          const run = ran.get(`${x.version}:${x.hour}`);
          const links: DemoLink[] = [
            { label: DEMO.link.booked, href: hashscanTx(net, x.createdTx) },
            { label: DEMO.link.schedule, href: `${hashscan}/schedule/${x.scheduleId}` },
          ];
          if (run) links.push({ label: DEMO.link.swept, href: hashscanTx(net, run.txHash) });
          return {
            key: `sweep-${x.version}-${x.hour}-${x.attempt}`,
            title: DEMO.row.sweep(new Date(x.hour * 3_600_000).toISOString().slice(11, 16)),
            asset: null,
            by: null,
            outcome: null,
            detail:
              [
                run ? DEMO.row.swept(Number(str(run.args.cursor)), Number(str(run.args.length))) : null,
                x.attempt > 1 ? DEMO.row.attempt(x.attempt) : null,
              ]
                .filter(Boolean)
                .join(" · ") || null,
            older: x.version !== version,
            atMs: x.runsAtMs,
            open: null,
            links,
          };
        }),
      };
    }),

    section("treasury", [], async () => {
      const t = schema.treasuries;
      const p = schema.treasuryProposals;
      const [made, moves] = await Promise.all([
        db().select().from(t).where(eq(t.net, net)).orderBy(desc(t.createdAt)).limit(ROWS),
        db()
          .select({ p, account: t.accountId })
          .from(p)
          .innerJoin(t, eq(t.id, p.treasuryId))
          .where(eq(p.net, net))
          .orderBy(desc(p.createdAt))
          .limit(ROWS),
      ]);
      const rows: DemoRow[] = [
        ...made.map((x) => ({
          key: `treasury-${x.id}`,
          title: DEMO.row.treasury(x.name, x.threshold, x.owners.length),
          asset: null,
          by: null,
          outcome: null,
          detail: null,
          older: false,
          atMs: x.createdAt.getTime(),
          open: `/treasury/${x.accountId}`,
          links: [
            { label: DEMO.link.made, href: hashscanTx(net, x.createTx) },
            { label: DEMO.link.account, href: `${hashscan}/account/${x.accountId}` },
          ],
        })),
        ...moves.map(({ p: x, account }): DemoRow => {
          const links: DemoLink[] = [
            { label: DEMO.link.proposed, href: hashscanTx(net, x.createTx) },
            { label: DEMO.link.schedule, href: `${hashscan}/schedule/${x.scheduleId}` },
          ];
          if (x.executedTs)
            links.push({ label: DEMO.link.ran, href: `${hashscan}/transaction/${x.executedTs}` });
          if (x.cancelTx) links.push({ label: DEMO.link.cancelled, href: hashscanTx(net, x.cancelTx) });
          return {
            key: `proposal-${x.id}`,
            title: DEMO.row.proposal(x.memo),
            asset: null,
            by: null,
            outcome: {
              text: DEMO.row.proposalState[x.state] ?? x.state,
              tone: x.state === "failed" ? "critical" : null,
            },
            detail: null,
            older: false,
            atMs: x.createdAt.getTime(),
            open: `/treasury/${account}/${x.scheduleId}`,
            links,
          };
        }),
      ]
        .sort((a, b) => b.atMs - a.atMs)
        .slice(0, ROWS);
      return { rows, total: made.length + moves.length };
    }),

    section("accounts", [], async () => {
      const a = schema.testAccounts;
      const where = and(eq(a.net, net), isNotNull(a.createTxId));
      const rows = await db().select().from(a).where(where).orderBy(desc(a.createdAt)).limit(ROWS);
      return {
        total: await count(a, where),
        rows: rows.map((x) => {
          const links: DemoLink[] = [];
          if (x.createTxId) links.push({ label: DEMO.link.created, href: hashscanTx(net, x.createTxId) });
          if (x.associateTxId)
            links.push({ label: DEMO.link.associated, href: hashscanTx(net, x.associateTxId) });
          if (x.fundTxId) links.push({ label: DEMO.link.funded, href: hashscanTx(net, x.fundTxId) });
          return {
            key: `test-${x.id}`,
            title: DEMO.row.testAccount(x.accountId ?? ""),
            asset: null,
            by: null,
            outcome: null,
            detail: null,
            older: false,
            atMs: x.createdAt.getTime(),
            open: null,
            links,
          };
        }),
      };
    }),
  ]);

  const decisions = sections.find((s) => s.id === "decisions");
  return { sections, newestDecision: decisions?.rows[0]?.open ?? null };
}

interface NamedAgent {
  id: string;
  name: string;
  kind: string;
  decisionTopicId: string | null;
}

/** This network's agents by EVM address (lower case), for "by House Steady" and their pages. */
async function agentNames(net: Network): Promise<Map<string, NamedAgent>> {
  const a = schema.agents;
  const rows = await db()
    .select({
      id: a.id,
      name: a.name,
      kind: a.kind,
      evm: a.evmAddress,
      accountId: a.accountId,
      decisionTopicId: a.decisionTopicId,
    })
    .from(a)
    .where(eq(a.net, net));
  const byEvm = new Map<string, NamedAgent>();
  for (const r of rows) {
    const agent = { id: r.id, name: r.name, kind: r.kind, decisionTopicId: r.decisionTopicId };
    byEvm.set(`id:${r.id}`, agent);
    // Contracts see an agent by its key's address (calls it signs) or its account's long-zero address (AgentPolicy).
    if (r.evm) byEvm.set(r.evm.toLowerCase(), agent);
    const num = r.accountId?.split(".")[2];
    if (num) byEvm.set(`0x${BigInt(num).toString(16).padStart(40, "0")}`, agent);
  }
  return byEvm;
}

const topicLink = (net: Network, topic: string): DemoLink => ({
  label: topic,
  href: `${NETWORK_CONFIG[net].hashscanUrl}/topic/${topic}`,
});

/** A percentage from a fixed-point number, with at most one decimal ("75%", "2.5%"). */
const pct = (raw: unknown, perPercent: number, decimals = 1) =>
  `${Number((Number(raw) / perPercent).toFixed(decimals))}%`;
/** Cents from an 18-decimal USDC amount ("0.96¢"). */
const cents = (raw: unknown) => `${(Number(raw) / 1e16).toFixed(2)}¢`;

/**
 * A House pricing change in plain words, from the numbers its record carries (`px` before, `size` after) and the
 * reason it wrote; null for anything else.
 */
function houseText(
  action: string,
  inputs: Record<string, unknown>,
  reason: string,
): { title: string; detail: string | null; asset: Asset | null } | null {
  const raw = String(inputs.market ?? "");
  const market = raw.replace(/(\d+)m$/, "$1 min");
  const asset = asAsset(raw.split(" ")[0] ?? "");
  const before = Number(inputs.px);
  const after = Number(inputs.size);
  const raised = after > before;
  const why = reason.includes(": ") ? sentence(reason.slice(reason.indexOf(": ") + 2)) : null;
  switch (action) {
    case "set_sigma":
      return { title: DEMO.house.sigma(market, raised, pct(after, 100, 0)), detail: why, asset };
    case "set_spread":
      return { title: DEMO.house.spread(market, raised, pct(after, 1e16)), detail: why, asset };
    case "set_skew":
      return { title: DEMO.house.skew(market, raised, pct(after, 1e16)), detail: why, asset };
    case "set_tilt":
      return {
        title: DEMO.house.tilt(market, cents(after)),
        detail: DEMO.house.tiltWhy(cents(before)),
        asset,
      };
    case "hold_new_risk":
      return { title: DEMO.house.hold, detail: why, asset: null };
    case "resume_new_risk":
      return { title: DEMO.house.resume, detail: why, asset: null };
    default:
      return null;
  }
}

/** A reason as the public reads it: an agent speaks to its owner ("your trigger"); here it's "its owner's". */
const publicWhy = (why: string) =>
  plainWhy(why)
    .replace(/\byour\b/g, "its owner's")
    .replace(/\bYour\b/g, "Its owner's");

/**
 * Decisions as rows: the record on the agent's topic first, then what it sent, each named in the job's own word.
 * `actions` keeps only those actions; `sent` keeps decisions that sent something (true), that didn't (false), or
 * both (null); `one` keeps each agent's or each action's newest, so a busy one doesn't fill the section.
 */
async function decisionRows(
  net: Network,
  agentIds: string[],
  actions: string[] | null,
  names: Map<string, NamedAgent>,
  opts: { sent: boolean | null; one: "agent" | "action"; rows: number },
): Promise<{ rows: DemoRow[]; total: number | null }> {
  if (agentIds.length === 0) return { rows: [], total: 0 };
  const d = schema.decisions;
  const sentSql = sql`(cardinality(${d.sentTxs}) > 0 or ${d.executionTxId} is not null)`;
  const where = and(
    inArray(d.agentId, agentIds),
    isNotNull(d.decisionSeq),
    actions ? inArray(d.action, actions) : undefined,
    opts.sent === true ? sentSql : opts.sent === false ? sql`not ${sentSql}` : undefined,
  );
  const by = opts.one === "agent" ? d.agentId : d.action;
  const rows = (await db().selectDistinctOn([by]).from(d).where(where).orderBy(by, desc(d.createdAt)))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, opts.rows);
  const byId = new Map([...names.values()].map((a) => [a.id, a]));
  return {
    total: await count(d, where),
    rows: rows.map((x) => {
      const agent = byId.get(x.agentId);
      const view = decisionView(x);
      const links: DemoLink[] = [];
      if (agent?.decisionTopicId && x.decisionSeq !== null)
        links.push({
          label: DEMO.link.record(x.decisionSeq),
          href: message(net, agent.decisionTopicId, x.decisionSeq),
        });
      const sent = x.sentTxs.length > 0 ? x.sentTxs : x.executionTxId ? [x.executionTxId] : [];
      const word = DEMO.link.sentWord[x.action] ?? DEMO.link.sentDefault;
      sent.forEach((tx, i) => {
        links.push({ label: DEMO.link.sent(word, i + 1, sent.length), href: hashscanTx(net, tx) });
      });
      const house = agent?.kind === "house" ? houseText(x.action, x.inputs, x.reason) : null;
      const market = typeof x.inputs.market === "string" ? x.inputs.market : "";
      return {
        key: `decision-${x.id}`,
        title: house?.title ?? decisionTitle(view),
        asset: house ? house.asset : asAsset(market.split(" ")[0] ?? ""),
        // The House section is all the House's; elsewhere every row names who acted, the House included.
        by: agent && !(house && agent.kind === "house") ? { id: agent.id, name: agent.name } : null,
        outcome: null,
        detail: house ? house.detail : publicWhy(view.why),
        older: false,
        atMs: x.createdAt.getTime(),
        open: `/agents/${x.agentId}/decisions/${x.n}`,
        links,
      };
    }),
  };
}

// biome-ignore lint/suspicious/noExplicitAny: any drizzle table
async function count(table: any, where: ReturnType<typeof and>): Promise<number> {
  const [row] = await db().select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return row?.n ?? 0;
}
