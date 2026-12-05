/**
 * The stage report's evidence for an acceptance run: every market event the run caused, in consensus order, read
 * back from the mirror node with who sent each transaction (the trader, the House's keeper, the archiver, an agent,
 * or Hedera's schedule service), and the trader's own transactions with their gas and fees.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import {
  ASSETS,
  type EntityId,
  entityIdToEvmAddress,
  NETWORK_CONFIG,
  roundBookAbi,
  SUPRA_PAIRS,
} from "@kakehiki/core";
import { publicClient } from "@kakehiki/hedera";
import type { Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { type Desk, dollars, type Held, type MarketLog, S, share, utc } from "./desk";

export type Args = Record<string, unknown>;

export interface Scope {
  positions: Set<bigint>;
  requests: Set<bigint>;
  sells: Set<bigint>;
  rounds: Set<number>;
  /** Boundary seconds whose recorded prices belong to the run. */
  boundaries: Set<number>;
}

export function scopeOf(
  held: readonly Held[],
  rounds: Iterable<number>,
  boundaries: Iterable<number>,
): Scope {
  return {
    positions: new Set(held.map((h) => h.positionId)),
    requests: new Set(held.flatMap((h) => (h.requestId ? [h.requestId] : []))),
    sells: new Set(),
    rounds: new Set(rounds),
    boundaries: new Set(boundaries),
  };
}

const pairName = (pair: unknown) =>
  Object.entries(SUPRA_PAIRS).find(([, p]) => p === pair)?.[0] ?? String(pair);
const ms = (observedMs: unknown) =>
  `${utc(Number(observedMs))}.${String(Number(observedMs) % 1000).padStart(3, "0")}`;

/** One line per event, in the words the stage report uses. */
export function describe(log: MarketLog): string {
  const a = (log.event.args ?? {}) as Args;
  const side = a.up ? "Up" : "Down";
  switch (log.event.eventName) {
    case "Entered":
      return `position #${a.position} in round ${a.round}: ${side} ${dollars(a.stake as bigint)} at ${share(a.price as bigint).toFixed(4)}, pays ${dollars(a.payout as bigint)}${a.agent && a.agent !== "0x0000000000000000000000000000000000000000" ? ` (agent ${a.agent})` : ""}`;
    case "EntryRequested":
      return `request #${a.request} in round ${a.round}: ${side} ${dollars(a.stake as bigint)} ≤ ${share(a.maxPrice as bigint).toFixed(4)}, reserves ${dollars(a.reserved as bigint)}`;
    case "EntryFilled":
      return `request #${a.request} → position #${a.position} at ${share(a.price as bigint).toFixed(4)} (observed ${ms(a.observedMs)}), pays ${dollars(a.payout as bigint)}, cost ${dollars(a.cost as bigint)}, refund ${dollars(a.refund as bigint)}`;
    case "NotFilled":
      return `${a.sell ? "sell-back" : "request"} #${a.request} not filled (${["price over the limit", "oracle and Chainlink diverged", "proceeds under the minimum"][Number(a.reason)] ?? a.reason}) at ${share(a.price as bigint).toFixed(4)}, observed ${ms(a.observedMs)}`;
    case "RequestExpired":
      return `${a.sell ? "sell-back" : "request"} #${a.request} expired${a.sell ? "" : ", stake refunded"}`;
    case "SellBackRequested":
      return `sell-back #${a.request} of position #${a.position}, at least ${dollars(a.minProceeds as bigint)}`;
    case "SoldBack":
      return `sell-back #${a.request}: position #${a.position} sold at ${share(a.price as bigint).toFixed(4)} for ${dollars(a.proceeds as bigint)} (observed ${ms(a.observedMs)})`;
    case "RoundOpened":
      return `round ${a.round} opened: ${ASSETS[Number(a.asset)]} ${Number(a.cadence) / 60}m from ${utc(Number(a.startTs) * S)}`;
    case "RoundSettled":
      return `round ${a.round} settled ${a.upWon ? "Up" : "Down"}: ${a.startPrice} → ${a.endPrice}, winners ${dollars(a.winnersPaid as bigint)}, House ${dollars(a.houseResult as bigint)}`;
    case "RoundVoided":
      return `round ${a.round} voided, refunds ${dollars(a.refunds as bigint)}`;
    case "PositionPaid":
      return `position #${a.position} paid ${dollars(a.amount as bigint)}${a.refund ? " (refund)" : ""}, HTS code ${a.code}`;
    case "PriceRecorded":
      return `${pairName(a.pair)} at ${utc(Number(a.boundaryTs) * S)}: ${a.price} (×10^-${a.decimals}), observed +${Number(a.observedMs) - Number(a.boundaryTs) * S} ms${a.replaced ? ", replacing a later one" : ""}`;
    case "Swept":
      return `sweep of hour ${a.hour}: cursor ${a.cursor} of ${a.length}`;
    case "AgentSet":
      return `agent ${a.agent} set for ${a.owner}: ${dollars(a.perTrade as bigint)} a trade, ${dollars(a.perDay as bigint)} a day, assets ${ASSETS.filter((_, i) => (Number(a.assets) >> i) & 1).join("+")}, ${["none", "5m", "15m", "5m+15m"][Number(a.cadences)]}, ${Number(a.expiresDay) === 0 ? "no expiry" : `until ${new Date(Number(a.expiresDay) * 86_400_000).toISOString().slice(0, 10)}`}`;
    case "AgentRevoked":
      return `agent ${a.agent} revoked by its owner ${a.owner}`;
    case "BudgetUsed":
      return `agent ${a.agent} used ${dollars(a.amount as bigint)}; ${dollars(a.spentToday as bigint)} spent today`;
    case "BudgetReturned":
      return `agent ${a.agent} given back ${dollars(a.amount as bigint)}; ${dollars(a.spentToday as bigint)} spent today`;
    default:
      return log.event.eventName ?? "?";
  }
}

export class Ledger {
  private readonly names = new Map<string, string>();
  private readonly senders = new Map<Hex, string>();

  /**
   * The mirror names a sender by its long-zero address (`0x…` of its account number), a contract by its EVM
   * address; each role is known under both.
   */
  constructor(private readonly desk: Desk) {
    this.names.set(desk.address.toLowerCase(), "trader");
    this.names.set(entityIdToEvmAddress(desk.accountId).toLowerCase(), "trader");
    const net = desk.network.toUpperCase();
    const archiverKey = process.env[`KAKEHIKI_ARCHIVER_${net}_KEY`];
    if (archiverKey) this.names.set(privateKeyToAddress(archiverKey as Hex).toLowerCase(), "archiver");
    for (const role of ["ARCHIVER", "HOUSE"] as const) {
      const account = process.env[`KAKEHIKI_${role}_${net}_ACCOUNT`];
      if (account)
        this.names.set(
          entityIdToEvmAddress(account as EntityId).toLowerCase(),
          role === "HOUSE" ? "House" : "archiver",
        );
    }
  }

  /** Gives an address a name in the report (an agent's long-zero address, say). */
  name(address: string, as: string): void {
    this.names.set(address.toLowerCase(), as);
  }

  hashscan(hash: Hex): string {
    return `[${hash.slice(0, 10)}…](${NETWORK_CONFIG[this.desk.network].hashscanUrl}/transaction/${hash})`;
  }

  /** The run's events from RoundBook and PriceGate between two times, in consensus order. */
  /** `withPolicy` adds every AgentPolicy event in the window (on testnet only the runs use it). */
  async events(fromMs: number, toMs: number, scope: Scope, withPolicy = false): Promise<MarketLog[]> {
    const house = (await publicClient(this.desk.network).readContract({
      address: this.desk.contracts.RoundBook.address as Hex,
      abi: roundBookAbi,
      functionName: "house",
    })) as Hex;
    this.names.set(house.toLowerCase(), "House");
    const [book, gate, policy] = await Promise.all([
      this.desk.logs(this.desk.contracts.RoundBook.address as Hex, fromMs, toMs),
      this.desk.logs(this.desk.contracts.PriceGate.address as Hex, fromMs, toMs),
      withPolicy
        ? this.desk.logs(this.desk.contracts.AgentPolicy.address as Hex, fromMs, toMs)
        : Promise.resolve<MarketLog[]>([]),
    ]);
    const pairs = new Set<number>(Object.values(SUPRA_PAIRS));
    const inScope = (log: MarketLog): boolean => {
      const a = (log.event.args ?? {}) as Args;
      if (
        log.event.eventName === "SellBackRequested" &&
        typeof a.position === "bigint" &&
        scope.positions.has(a.position)
      ) {
        if (typeof a.request === "bigint") scope.sells.add(a.request);
        return true;
      }
      if ((log.event.eventName === "SoldBack" || a.sell === true) && typeof a.request === "bigint")
        return scope.sells.has(a.request);
      if (typeof a.position === "bigint" && scope.positions.has(a.position)) return true;
      if (typeof a.request === "bigint" && scope.requests.has(a.request)) return true;
      if (typeof a.round === "number" && scope.rounds.has(a.round)) return true;
      if (typeof a.boundaryTs === "bigint" && typeof a.pair === "number")
        return scope.boundaries.has(Number(a.boundaryTs)) && pairs.has(a.pair);
      if (log.event.eventName === "Swept") return true;
      return false;
    };
    return [...book, ...gate, ...policy]
      .sort((x, y) => x.timestamp.localeCompare(y.timestamp))
      .filter((log) => policy.includes(log) || inScope(log));
  }

  private async who(hash: Hex): Promise<string> {
    const known = this.senders.get(hash);
    if (known) return known;
    const from = await this.desk.senderOf(hash);
    const name = from ? (this.names.get(from) ?? from) : "?";
    this.senders.set(hash, name);
    return name;
  }

  async eventTable(events: readonly MarketLog[]): Promise<string[]> {
    const lines = ["| Time (UTC) | Sender | Event | Tx |", "|---|---|---|---|"];
    for (const log of events) {
      const [whole, fraction] = log.timestamp.split(".");
      const time = new Date(Number(whole) * S).toISOString().slice(11, 19);
      lines.push(
        `| ${time}.${fraction?.slice(0, 3)} | ${await this.who(log.hash)} | ${describe(log)} | ${this.hashscan(log.hash)} |`,
      );
    }
    return lines;
  }

  positionTable(held: readonly Held[], outcomes: ReadonlyMap<bigint, string>): string[] {
    const lines = [
      "| # | Series | Lane | Side | Stake | Price | Pays | Result | Entry |",
      "|---|---|---|---|---|---|---|---|---|",
    ];
    for (const h of held) {
      lines.push(
        `| ${h.positionId} | ${h.asset} ${h.cadence / 60}m | ${h.lane} | ${h.up ? "Up" : "Down"} | ${dollars(h.stake)} | ${share(h.price).toFixed(4)} | ${dollars(h.payout)} | ${outcomes.get(h.positionId) ?? "open"} | ${this.hashscan(h.entryHash)} |`,
      );
    }
    return lines;
  }

  sentTable(): string[] {
    const lines = ["| Action | Gas used | Fee (HBAR) | Tx |", "|---|---|---|---|"];
    for (const t of this.desk.sent)
      lines.push(`| ${t.action} | ${t.gasUsed} | ${t.feeHbar.toFixed(4)} | ${this.hashscan(t.hash)} |`);
    return lines;
  }
}

/** Writes a run's report to context/acceptance/runs/ (planning files, kept out of git) and prints it. */
export function writeRun(name: string, atS: number, lines: readonly string[]): string {
  const dir = new URL("../../../../context/acceptance/runs/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date(atS * S).toISOString().slice(0, 16).replace(/[:T]/g, "");
  const file = new URL(`${name}-${stamp}.md`, dir);
  writeFileSync(file, `${lines.join("\n")}\n`);
  console.log(`\n${lines.join("\n")}\n\nwritten to ${file.pathname}`);
  return file.pathname;
}
