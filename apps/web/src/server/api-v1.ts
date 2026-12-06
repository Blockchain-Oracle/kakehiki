import { createHash, timingSafeEqual } from "node:crypto";
import {
  AccountAllowanceApproveTransaction,
  AccountId,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  TokenAssociateTransaction,
  TokenId,
  TransactionId,
} from "@hiero-ledger/sdk";
import {
  type Asset,
  bookKey,
  type Cadence,
  type Condition,
  condition,
  entityIdToEvmAddress,
  MARKET,
  marketLive,
  NETWORK_CONFIG,
  type Network,
} from "@kakehiki/core";
import { encodeFunctionData, erc20Abi, type Hex, hexToBytes } from "viem";
import { clockFor, SERVER_ZONE } from "@/clock/clock";
import {
  callData,
  callerOf,
  callTerms,
  contractOf,
  dryRun,
  feeHbar,
  gasPriceTinybars,
  readQuoteNext,
  usdcUnits,
} from "@/markets/call-core";
import { ASSET_SLUG, quoteFor, stopOf, windowsAt } from "@/markets/model";
import { refusalCondition } from "@/markets/refusal";
import type { SeriesNow } from "@/markets/series-now";
import { stopCondition } from "@/markets/stop-copy";
import { amountCheck, houseRoom, limitsOf } from "@/markets/ticket-model";
import { readAccount, readUsdcAllowance } from "@/wallet/mirror";
import type { LiveStatus } from "./live-hub";
import { type Board, readBoard } from "./market";
import { ipHash } from "./requester";

/**
 * The outside-agent API (A3, surfaces/away-api-and-record.md): other people's agents read the markets and draft calls
 * that only their own key can sign. Every number comes from the functions the ticket uses; every refusal is the
 * graph's, `{ ok: false, condition, copy, fix }`, with 409 (state), 403 (permission) or 429 (limit).
 */

const WAD = 1e18;
const USDC = 1e6;
const HEADERS = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Expose-Headers": "Retry-After",
};

export const APP_URL = process.env.KAKEHIKI_APP_URL ?? "https://kakehiki.84.46.247.92.sslip.io";
export const MCP_URL = process.env.KAKEHIKI_MCP_URL ?? "https://mcp.kakehiki.84.46.247.92.sslip.io/mcp";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...HEADERS, ...headers } });
}

export function preflight(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, POST, OPTIONS" },
  });
}

const LIMITS = new Set(["over-per-trade", "below-min", "house-side-full", "house-at-limit", "rate-limited"]);
const PERMISSION = new Set(["api-key-needed", "api-key-other-network"]);

/** A refusal in the graph's words: the status says whether it is the state of things, a permission or a limit. */
export function refuse(c: Condition, extra: Record<string, unknown> = {}): Response {
  const status = LIMITS.has(c.id) ? 429 : PERMISSION.has(c.id) ? 403 : 409;
  // A limit's wait is also the standard header, for clients that back off on it.
  const wait = typeof extra.retryAfter === "number" ? { "Retry-After": String(extra.retryAfter) } : undefined;
  return json(
    { ok: false, condition: c.id, copy: c.copy, fix: c.fix, fixCopy: c.fixCopy, ...extra },
    status,
    wait,
  );
}

export function badRequest(issues: unknown): Response {
  return json({ ok: false, error: "bad-request", issues }, 400);
}

/** Calls per minute: open reads per IP, drafts per key. One process serves the API, so a map is the whole store. */
const READS_PER_MIN = 120;
export const DRAFTS_PER_MIN = 20;
const buckets = new Map<string, { n: number; resetAt: number }>();

/** Null when the call may go on; otherwise the 429 to send. */
export function limit(bucket: string, cap: number, net: Network): Response | null {
  const now = Date.now();
  const b = buckets.get(bucket);
  if (!b || b.resetAt <= now) {
    buckets.set(bucket, { n: 1, resetAt: now + 60_000 });
    if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    return null;
  }
  b.n += 1;
  if (b.n <= cap) return null;
  const s = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
  return refuse(condition("rate-limited", net, { s }), { retryAfter: s });
}

/**
 * Who a read counts against: the caller's IP, or, for a request the MCP server relays with the shared secret, the MCP
 * client it names (else every MCP user would share the MCP server's one address).
 */
function callerBucket(request: Request): string {
  const secret = process.env.KAKEHIKI_RELAY_SECRET;
  const client = request.headers.get("x-kakehiki-client");
  const relay = request.headers.get("x-kakehiki-relay");
  if (secret && client && relay && same(relay, secret)) return `relay:${client.slice(0, 80)}`;
  return `ip:${ipHash(request)}`;
}

const digest = (s: string) => createHash("sha256").update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export const readLimit = (request: Request, net: Network): Response | null =>
  limit(callerBucket(request), READS_PER_MIN, net);

const cents = (price: number) => Math.round(price * 10_000) / 100;
const lastPrice = (board: Board, asset: Asset): [number, number] | null => {
  let best: [number, number] | null = null;
  for (const [a, ms, price] of board.points) if (a === asset && (!best || ms > best[0])) best = [ms, price];
  return best;
};

/** A series as the API's rounds read it: its live round, its next round with both sides' prices, and any stop. */
function seriesView(board: Board, s: Board["series"][number], nowMs: number) {
  const { asset, cadence } = s;
  const net = board.net;
  const w = windowsAt(cadence, nowMs);
  const closesAt = w.next.startMs - MARKET.nextLaneCloseBeforeStartS * 1000;
  const spot = lastPrice(board, asset);
  const status = board.status;
  const quote = quoteFor({
    status,
    asset,
    cadence,
    lane: "next",
    book: status?.books[bookKey(asset, cadence, w.next.startMs)],
    spot: spot?.[1] ?? null,
    strike: s.live.strike?.price ?? null,
    tauS: (w.live.endMs - nowMs) / 1000,
  });
  const limits = limitsOf(status);
  const side = (q: { price: number; pays: number; room: number }) => ({
    priceCents: cents(q.price),
    pays: Math.round(q.pays * 100) / 100,
    capacityLeft: limits ? houseRoom("next", q, limits) : null,
  });
  const stop = stopOf({
    live: marketLive(net),
    status,
    asset,
    nowMs,
    priceMs: spot?.[0] ?? null,
    streaming: false,
  });
  const stopWords = stop
    ? stopCondition(
        stop,
        net,
        seriesShim(asset, w.live.endMs, spot?.[0] ?? null),
        status,
        nowMs,
        clockFor(SERVER_ZONE),
      )
    : null;
  return {
    asset,
    cadence,
    page: `${APP_URL}/markets/${ASSET_SLUG[asset]}/${cadence}`,
    price: spot ? { value: spot[1], atMs: spot[0] } : null,
    live: {
      startMs: w.live.startMs,
      endMs: w.live.endMs,
      openingPrice: s.live.strike?.price ?? null,
      calls: s.live.positionCount,
    },
    next: {
      startMs: w.next.startMs,
      endMs: w.next.endMs,
      closesAt,
      open: nowMs < closesAt && !stop,
      up: quote ? side(quote.up) : null,
      down: quote ? side(quote.down) : null,
    },
    stop: stopWords ? { condition: stopWords.id, copy: stopWords.copy } : null,
  };
}

/** `stopCondition` reads a few fields of the page's series model; the API fills just those. */
function seriesShim(asset: Asset, liveEndMs: number, spotMs: number | null): SeriesNow {
  return { asset, spotMs, live: { endMs: liveEndMs } } as unknown as SeriesNow;
}

/** rounds.list: every series on a network, its live round and the next round's prices. */
export async function roundsList(net: Network, nowMs = Date.now()) {
  const board = await readBoard(net, nowMs);
  const limits = limitsOf(board.status);
  return {
    ok: true,
    network: net,
    atMs: nowMs,
    live: marketLive(net),
    limits: limits && {
      minStake: limits.minStake,
      perTrade: limits.perTrade,
      perPosition: limits.perPosition,
      openRoom: limits.openRoom,
    },
    series: board.series.map((s) => seriesView(board, s, nowMs)),
  };
}

/**
 * rounds.quote: the next round's price for a side, read from RoundBook's own `quoteNext` (the function the ticket
 * reads when a person confirms), with what it pays per dollar and what the House can still take.
 */
export async function roundsQuote(
  net: Network,
  asset: Asset,
  cadence: Cadence,
  up: boolean,
  nowMs = Date.now(),
) {
  const board = await readBoard(net, nowMs);
  const series = board.series.find((s) => s.asset === asset && s.cadence === cadence);
  if (!series) return null;
  const view = seriesView(board, series, nowMs);
  if (view.stop) return { refusal: condition(view.stop.condition as never, net) };
  if (!view.next.open) return { refusal: closedCondition(net, asset, cadence, view.next.startMs) };
  const wad = await readQuoteNext(net, asset, cadence, up);
  const price = Number(wad) / WAD;
  const sideView = up ? view.next.up : view.next.down;
  return {
    quote: {
      ok: true,
      network: net,
      asset,
      cadence,
      side: up ? "up" : "down",
      round: { startMs: view.next.startMs, endMs: view.next.endMs },
      priceCents: cents(price),
      priceWad: wad.toString(),
      pays: Math.round((1 / price) * 100) / 100,
      capacityLeft: sideView?.capacityLeft ?? null,
      expiresAt: Math.min(nowMs + 30_000, view.next.closesAt),
      lane: "next",
    },
  };
}

function closedCondition(net: Network, asset: Asset, cadence: Cadence, nextStartMs: number): Condition {
  const clock = clockFor(SERVER_ZONE);
  const len = nextStartMs - windowsAt(cadence, nextStartMs - 1).live.startMs;
  return condition("round-next-closed", net, {
    time: clock.clock(nextStartMs),
    nextTime: clock.clock(nextStartMs + len),
    asset: ASSET_SLUG[asset],
    cadence,
  });
}

const NODES: Record<Network, string[]> = {
  testnet: ["0.0.3", "0.0.4", "0.0.5", "0.0.6"],
  mainnet: ["0.0.3", "0.0.4", "0.0.5", "0.0.6"],
};
/** A draft is valid this long after it is made (Hedera's own window). */
const VALID_S = 120;

/** An unsigned transaction for `payer`: frozen bytes any Hedera SDK reads back (`Transaction.fromBytes`) and signs. */
function hederaDraft(
  net: Network,
  payer: string,
  tx: ContractExecuteTransaction | AccountAllowanceApproveTransaction | TokenAssociateTransaction,
  maxFeeHbar: number,
) {
  const id = TransactionId.generate(AccountId.fromString(payer));
  tx.setTransactionId(id)
    .setNodeAccountIds(NODES[net].map((n) => AccountId.fromString(n)))
    .setTransactionValidDuration(VALID_S)
    .setMaxTransactionFee(new Hbar(maxFeeHbar))
    .freeze();
  const validStartMs = id.validStart ? id.validStart.toDate().getTime() : Date.now();
  return {
    bytes: Buffer.from(tx.toBytes()).toString("base64"),
    transactionId: id.toString(),
    validUntil: validStartMs + VALID_S * 1000,
  };
}

export interface DraftInput {
  net: Network;
  asset: Asset;
  cadence: Cadence;
  side: "up" | "down";
  usd: number;
  account: string;
}

/**
 * rounds.draft_enter: the steps an account still needs (allow USDC, a spending limit for the vault), or the `enter`
 * call itself, dry-run on the mirror node from that account first so a draft that would fail is a refusal instead.
 */
export async function draftEnter(input: DraftInput, nowMs = Date.now()): Promise<Response> {
  const { net, asset, cadence, account } = input;
  const up = input.side === "up";
  const book = contractOf(net, "RoundBook");
  const vault = contractOf(net, "HouseVault");
  if (!marketLive(net) || !book || !vault) return refuse(condition("network-not-live", net));
  const snapshot = await readAccount(net, account);
  if (!snapshot) return refuse(condition("account-not-created", net));

  const board = await readBoard(net, nowMs);
  const series = board.series.find((s) => s.asset === asset && s.cadence === cadence);
  if (!series) return badRequest("unknown series");
  const view = seriesView(board, series, nowMs);
  if (view.stop) return refuse(condition(view.stop.condition as never, net), { copy: view.stop.copy });
  if (!view.next.open) return refuse(closedCondition(net, asset, cadence, view.next.startMs));

  const limits = limitsOf(board.status as LiveStatus | null);
  const stake = usdcUnits(input.usd);
  if (limits) {
    const room = (up ? view.next.up : view.next.down)?.capacityLeft ?? null;
    const check = amountCheck({
      net,
      amount: input.usd,
      side: input.side,
      limits,
      room,
      balance: snapshot.usdc === null ? null : Number(snapshot.usdc) / USDC,
    });
    if (check) return refuse(check);
  }

  // Steps first: an account that can't hold USDC, or hasn't let the vault take this much, gets those to sign.
  const usdc = NETWORK_CONFIG[net].usdc;
  const evmCapable = snapshot.keyType === "ECDSA_SECP256K1";
  const steps: unknown[] = [];
  if (snapshot.usdc === null) {
    const c = condition("usdc-not-allowed", net);
    steps.push({
      step: "associate",
      copy: c.copy,
      hedera: hederaDraft(
        net,
        account,
        new TokenAssociateTransaction()
          .setAccountId(AccountId.fromString(account))
          .setTokenIds([TokenId.fromString(usdc)]),
        5,
      ),
    });
  }
  const allowance =
    snapshot.usdc === null ? BigInt(0) : await readUsdcAllowance(net, snapshot.accountId, vault.id);
  if (allowance < stake) {
    const c = condition("spend-limit-short", net, { amount: `$${input.usd.toFixed(2)}` });
    steps.push({
      step: "approve",
      copy: c.copy,
      amountUsd: input.usd,
      hedera: hederaDraft(
        net,
        account,
        new AccountAllowanceApproveTransaction().approveTokenAllowance(
          TokenId.fromString(usdc),
          AccountId.fromString(account),
          ContractId.fromString(vault.id),
          Number(stake),
        ),
        5,
      ),
      evm: evmCapable
        ? {
            to: entityIdToEvmAddress(usdc),
            data: encodeFunctionData({
              abi: erc20Abi,
              functionName: "approve",
              args: [vault.address, stake],
            }),
            gas: 800_000,
            value: "0",
            chainId: NETWORK_CONFIG[net].chainId,
          }
        : null,
    });
  }
  if (steps.length > 0)
    return json({
      ok: true,
      ready: false,
      network: net,
      account,
      steps,
      // Drafts read the account from a mirror node, a few seconds behind consensus: redrafting at once asks again.
      next: "Sign and send these in order. Once each shows on a mirror node (a few seconds after it reaches consensus), call rounds.draft_enter again for the call itself.",
    });

  const wad = await readQuoteNext(net, asset, cadence, up);
  const callInput = {
    lane: "next" as const,
    asset,
    cadence,
    startMs: view.next.startMs,
    up,
    stake,
    heldPrice: Number(wad) / WAD,
    quoteWad: wad,
  };
  const data = callData(callInput);
  const terms = callTerms(callInput);
  const from = callerOf(snapshot.evmAddress) ?? (entityIdToEvmAddress(snapshot.accountId) as Hex);
  const run = await dryRun(net, from, data);
  if (run.kind === "refused") {
    const w = windowsAt(cadence, nowMs);
    const c = refusalCondition(run.revert, {
      net,
      asset,
      cadence,
      lane: "next",
      side: input.side,
      startMs: w.next.startMs,
      endMs: w.next.endMs,
      nextStartMs: w.next.endMs,
      nextEndMs: w.next.endMs + (w.next.endMs - w.next.startMs),
      heldPrice: callInput.heldPrice,
      stake,
      allowance,
      liveOpensAtMs: null,
      nowMs,
      anchorAtMs: board.status?.vault?.anchorAtMs ?? null,
      clock: clockFor(SERVER_ZONE),
    });
    return c
      ? refuse(c)
      : json({ ok: false, error: "contract-refused", message: run.message, revert: run.revert }, 409);
  }
  const tinybarsPerGas = await gasPriceTinybars(net);
  const maxFee = Math.max(2, Math.ceil(feeHbar(run.gas, tinybarsPerGas) * 1.5));
  const hedera = hederaDraft(
    net,
    account,
    new ContractExecuteTransaction()
      .setContractId(ContractId.fromString(book.id))
      .setGas(Number(run.gas))
      .setFunctionParameters(hexToBytes(data)),
    maxFee,
  );
  const price = callInput.heldPrice;
  return json({
    ok: true,
    ready: true,
    network: net,
    account,
    round: { asset, cadence, startMs: view.next.startMs, endMs: view.next.endMs, page: view.page },
    terms: {
      side: input.side,
      stakeUsd: input.usd,
      priceCents: cents(price),
      pays: Math.round((input.usd / price) * 100) / 100,
      minPayoutUsd: terms.minPayout === null ? null : Number(terms.minPayout) / USDC,
    },
    fee: { gas: Number(run.gas), hbarAtMost: feeHbar(run.gas, tinybarsPerGas) },
    hedera,
    evm: evmCapable
      ? {
          to: book.address,
          data,
          gas: Number(run.gas),
          value: "0",
          chainId: NETWORK_CONFIG[net].chainId,
          from,
        }
      : null,
    expiresAt: Math.min(hedera.validUntil, view.next.closesAt),
    sign: "Hedera: Transaction.fromBytes(base64) → sign with the account's key → execute. EVM (ECDSA keys): send `evm` through the JSON-RPC relay.",
  });
}
