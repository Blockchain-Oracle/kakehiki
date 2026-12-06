import { type Cadence, currentDeployment, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { decisionTitle, plainWhy } from "@/agents/format";
import { DEMO } from "@/copy/demo";
import { formatPrice, formatUsdc } from "@/markets/format";
import { hashscanTx } from "@/wallet/sign";
import { decisionView } from "./agents";
import { db } from "./db";

/** One link out to Hedera: the words say which transaction or record it is. */
export interface DemoLink {
  label: string;
  href: string;
}

/** One thing that happened (a round, a call, a decision), with every transaction of it. */
export interface DemoRow {
  key: string;
  title: string;
  detail: string | null;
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

/** Rows per section: the newest few, enough to show the pattern without a wall. */
const ROWS = 5;
const SHOW_JOBS = [
  "guardian_repay",
  "guardian_top_up",
  "order_place",
  "order_move",
  "order_cancel",
  "dca_buy",
  "dca_skip",
  "treasury_swap",
  "treasury_allowance",
  "swap",
  "pool_trade",
];
const HOUSE_PRICING = ["set_sigma", "set_spread", "set_tilt", "set_skew", "hold_new_risk", "resume_new_risk"];

const assetName = (a: string) => a.toUpperCase();
const cadenceName = (c: Cadence | string) => c.replace("m", " min");
const message = (net: Network, topic: string, seq: number) =>
  `${NETWORK_CONFIG[net].hashscanUrl}/topic/${topic}/message/${seq}`;
const contractLink = (net: Network, name: string, id: string): DemoLink => ({
  label: name,
  href: `${NETWORK_CONFIG[net].hashscanUrl}/contract/${id}`,
});
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "0");

/** Every section of /demo for a network, each read on its own: one failing leaves the others standing. */
export async function readDemo(net: Network): Promise<DemoSection[] | null> {
  const deployment = currentDeployment(net);
  if (!deployment) return null;
  const version = deployment.version;
  const c = deployment.contracts;
  const names = await agentNames(net);
  const who = (evm: string | null | undefined) =>
    evm ? (names.get(evm.toLowerCase())?.name ?? DEMO.row.someAgent) : DEMO.row.aPerson;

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

  // Earlier deployments' transactions are as real as today's; a row from one says which contracts it ran on.
  const older = (v: string) => (v === version ? null : DEMO.row.olderContracts(v));
  const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;

  const book = contractLink(net, "RoundBook", c.RoundBook.id);
  const vault = contractLink(net, "HouseVault", c.HouseVault.id);
  const gate = contractLink(net, "PriceGate", c.PriceGate.id);
  const policy = contractLink(net, "AgentPolicy", c.AgentPolicy.id);
  const agents = [...new Map([...names.values()].map((a) => [a.id, a])).values()];
  const house = agents.find((a) => a.kind === "house");

  return Promise.all([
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
          const outcome =
            x.status === "voided"
              ? DEMO.row.roundVoided(formatUsdc(x.refunds ?? 0n))
              : x.status === "settled"
                ? `${x.upWon ? DEMO.row.roundUp : DEMO.row.roundDown}${x.winnersPaid && x.winnersPaid > 0n ? ` · ${DEMO.row.paid(formatUsdc(x.winnersPaid))}` : ""}`
                : DEMO.row.roundOpen;
          return {
            key: `round-${x.idx}`,
            title: DEMO.row.round(assetName(x.asset), cadenceName(x.cadence)),
            detail: joined(outcome, older(x.version)),
            atMs: x.finishedAtMs ?? x.openedAtMs,
            open: `/markets/${x.asset}/${x.cadence}`,
            links,
          };
        }),
      };
    }),

    section("calls", [book, vault], async () => {
      const p = schema.positions;
      const r = schema.rounds;
      const rows = await db()
        .select({ p, asset: r.asset, cadence: r.cadence })
        .from(p)
        .innerJoin(r, and(eq(r.net, p.net), eq(r.version, p.version), eq(r.idx, p.roundIdx)))
        .where(eq(p.net, net))
        .orderBy(desc(p.enteredAtMs))
        .limit(ROWS);
      return {
        total: await count(p, eq(p.net, net)),
        rows: rows.map(({ p: x, asset, cadence }) => {
          const links: DemoLink[] = [{ label: DEMO.link.entered, href: hashscanTx(net, x.enteredTx) }];
          const refund = x.status === "refunded";
          if (x.paidTx)
            links.push({
              label: refund ? DEMO.link.refunded : DEMO.link.paid,
              href: hashscanTx(net, x.paidTx),
            });
          const result =
            x.status === "paid" || x.status === "claimable"
              ? DEMO.row.won(formatUsdc(x.paidAmount ?? x.payout))
              : refund
                ? DEMO.row.refunded(formatUsdc(x.paidAmount ?? x.stake))
                : x.status === "lost"
                  ? DEMO.row.lost
                  : DEMO.row.waiting;
          return {
            key: `call-${x.id}`,
            title: DEMO.row.call(
              x.side === "up" ? "Up" : "Down",
              formatUsdc(x.stake),
              `${assetName(asset)} ${cadenceName(cadence)}`,
            ),
            detail: joined(DEMO.row.by(who(x.agent)), result, older(x.version)),
            atMs: x.enteredAtMs,
            open: `/markets/${asset}/${cadence}`,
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
          const outcome =
            x.status === "filled"
              ? DEMO.row.filled(x.price !== null ? `${Math.round(Number(x.price) / 1e16)}¢` : "")
              : x.status === "not_filled"
                ? DEMO.row.notFilled
                : x.status === "expired"
                  ? DEMO.row.expired
                  : DEMO.row.pending;
          return {
            key: `request-${x.kind}-${x.id}`,
            title:
              x.kind === "entry"
                ? DEMO.row.entry(
                    x.side === "up" ? "Up" : "Down",
                    formatUsdc(x.stake ?? 0n),
                    assetName(x.asset),
                  )
                : DEMO.row.sellBack(assetName(x.asset)),
            detail: joined(DEMO.row.by(who(x.agent)), outcome, older(x.version)),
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
              label: DEMO.link.proof(x.hcsSequence),
              href: message(net, x.hcsTopicId, x.hcsSequence),
            });
          return {
            key: `price-${x.asset}-${x.boundaryMs}`,
            title: DEMO.row.price(assetName(x.asset), formatPrice(Number(x.price) / 10 ** x.decimals)),
            detail: recorded ? (replaced ? DEMO.row.replaced : null) : DEMO.row.proofOnly,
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
                  who(typeof a.to === "string" ? a.to : null),
                )
              : x.name === "HouseFee"
                ? DEMO.row.houseFee(formatUsdc(str(a.fee)), formatUsdc(str(a.surplus)))
                : x.name === "Deposited"
                  ? DEMO.row.deposited(formatUsdc(str(a.amount)))
                  : DEMO.row.withdrawn(formatUsdc(str(a.amount)));
          return {
            key: `vault-${x.consensusTs}-${x.logIndex}`,
            title,
            detail: older(x.version),
            atMs: x.atMs,
            open: "/house",
            links: [{ label: DEMO.link.tx, href: hashscanTx(net, x.txHash) }],
          };
        }),
      };
    }),

    section("house", house?.decisionTopicId ? [topicLink(net, house.decisionTopicId)] : [], async () => {
      if (!house) return { rows: [], total: 0 };
      return decisionRows(net, [house.id], HOUSE_PRICING, names, false, "action");
    }),

    section("decisions", [], async () => {
      const ids = agents.filter((a) => a.kind !== "house").map((a) => a.id);
      return decisionRows(net, ids, null, names, false, "agent");
    }),

    section("jobs", [], async () =>
      decisionRows(
        net,
        agents.map((a) => a.id),
        SHOW_JOBS,
        names,
        true,
        "action",
      ),
    ),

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
          const agent = typeof a.agent === "string" ? names.get(a.agent.toLowerCase()) : undefined;
          const title =
            x.name === "AgentSet"
              ? DEMO.row.limitsSet(formatUsdc(str(a.perTrade)), formatUsdc(str(a.perDay)))
              : x.name === "BudgetUsed"
                ? DEMO.row.spent(formatUsdc(str(a.amount)), formatUsdc(str(a.spentToday)))
                : DEMO.row.revoked;
          return {
            key: `limits-${x.consensusTs}-${x.logIndex}`,
            title,
            detail: joined(agent?.name ?? DEMO.row.someAgent, older(x.version)),
            atMs: x.atMs,
            open: agent ? `/agents/${agent.id}` : null,
            links: [{ label: DEMO.link.tx, href: hashscanTx(net, x.txHash) }],
          };
        }),
      };
    }),

    section("schedules", [book], async () => {
      const s = schema.sweepSchedules;
      const where = eq(s.net, net);
      const rows = await db().select().from(s).where(where).orderBy(desc(s.runsAtMs)).limit(ROWS);
      return {
        total: await count(s, where),
        rows: rows.map((x) => ({
          key: `sweep-${x.hour}-${x.attempt}`,
          title: DEMO.row.sweep(new Date(x.hour * 3_600_000).toISOString().slice(11, 16)),
          detail: joined(x.attempt > 1 ? DEMO.row.attempt(x.attempt) : null, older(x.version)),
          atMs: x.runsAtMs,
          open: null,
          links: [
            { label: DEMO.link.booked, href: hashscanTx(net, x.createdTx) },
            {
              label: DEMO.link.schedule,
              href: `${NETWORK_CONFIG[net].hashscanUrl}/schedule/${x.scheduleId}`,
            },
          ],
        })),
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
          detail: x.accountId,
          atMs: x.createdAt.getTime(),
          open: `/treasury/${x.accountId}`,
          links: [{ label: DEMO.link.made, href: hashscanTx(net, x.createTx) }],
        })),
        ...moves.map(({ p: x, account }) => {
          const links: DemoLink[] = [
            { label: DEMO.link.proposed, href: hashscanTx(net, x.createTx) },
            {
              label: DEMO.link.schedule,
              href: `${NETWORK_CONFIG[net].hashscanUrl}/schedule/${x.scheduleId}`,
            },
          ];
          if (x.cancelTx) links.push({ label: DEMO.link.cancelled, href: hashscanTx(net, x.cancelTx) });
          return {
            key: `proposal-${x.id}`,
            title: DEMO.row.proposal(x.memo),
            detail: DEMO.row.proposalState[x.state] ?? x.state,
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
            detail: null,
            atMs: x.createdAt.getTime(),
            open: null,
            links,
          };
        }),
      };
    }),
  ]);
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

/**
 * Decisions as rows: the record on the agent's topic first, then what it sent. `actions` keeps only those actions;
 * `sentOnly` keeps only decisions that sent something.
 */
async function decisionRows(
  net: Network,
  agentIds: string[],
  actions: string[] | null,
  names: Map<string, NamedAgent>,
  sentOnly = false,
  /** One row per agent or per action (its newest), so a busy agent or action doesn't fill the section. */
  one: "agent" | "action" | null = null,
): Promise<{ rows: DemoRow[]; total: number | null }> {
  if (agentIds.length === 0) return { rows: [], total: 0 };
  const d = schema.decisions;
  const where = and(
    inArray(d.agentId, agentIds),
    isNotNull(d.decisionSeq),
    actions ? inArray(d.action, actions) : undefined,
    sentOnly ? sql`cardinality(${d.sentTxs}) > 0` : undefined,
  );
  const by = one === "agent" ? d.agentId : one === "action" ? d.action : null;
  const rows = by
    ? (await db().selectDistinctOn([by]).from(d).where(where).orderBy(by, desc(d.createdAt)))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, ROWS)
    : await db().select().from(d).where(where).orderBy(desc(d.createdAt)).limit(ROWS);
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
      sent.forEach((tx, i) => {
        links.push({ label: DEMO.link.sent(i + 1, sent.length), href: hashscanTx(net, tx) });
      });
      return {
        key: `decision-${x.id}`,
        title: decisionTitle(view),
        detail: `${agent?.name ?? DEMO.row.someAgent} · ${plainWhy(view.why)}`,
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
