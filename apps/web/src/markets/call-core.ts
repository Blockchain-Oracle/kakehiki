/**
 * The pure half of a call on a round (no wallet), shared by the ticket and the outside-agent API (A3): a call as the page puts it to Hedera: the exact next-lane price from RoundBook, a dry run on the mirror
 * node's own EVM that answers the gas it needs or the contract's refusal (before any wallet is asked), the network fee
 * that gas costs, and the signed call itself on the account's path (a Hedera `ContractExecute` for the test key and
 * HashPack or Kabila, an EVM transaction through wagmi otherwise). The entry math is the desk's (S01): the next lane
 * accepts 2% less payout than quoted for skew moved by others; a live request's limit is the held price plus 2¢ (D53).
 */
import {
  ASSETS,
  type Asset,
  CADENCES,
  type Cadence,
  currentDeployment,
  type EntityId,
  HBAR_DECIMALS,
  houseVaultAbi,
  MARKET,
  NETWORK_CONFIG,
  type Network,
  roundBookAbi,
} from "@kakehiki/core";
import { decodeFunctionResult, encodeFunctionData, type Hex } from "viem";

const WAD = BigInt(10) ** BigInt(18);
const USDC = 1e6;
/** The next lane takes up to 2% less payout than quoted, for skew others move while you sign (S01 desk). */
const NEXT_SLIPPAGE_PCT = BigInt(98);
/** Gas headroom over the mirror node's estimate: Hedera keeps unused gas only above 80% of the limit. */
const GAS_HEADROOM_PCT = BigInt(120);
/** Bounds on the limit: a call never costs less than an `enter`, nor runs away on a bad estimate. */
const GAS_FLOOR = BigInt(200_000);
const GAS_CEILING = BigInt(1_500_000);
/** Hedera charges at least this share of the gas limit (HIP-185). */
const CHARGED_SHARE = 0.8;

export function roundBook(network: Network): { id: EntityId; address: Hex } | null {
  return contractOf(network, "RoundBook");
}

/** The contracts a page calls: RoundBook for calls, sell-backs, fills and collects; the vault for a payment waiting. */
export type Target = "RoundBook" | "HouseVault";

export function contractOf(network: Network, name: Target): { id: EntityId; address: Hex } | null {
  const deployment = currentDeployment(network);
  return deployment ? (deployment.contracts[name] as { id: EntityId; address: Hex }) : null;
}

/** USDC base units for dollars, to the cent. */
export const usdcUnits = (dollars: number) => BigInt(Math.round(dollars * 100)) * BigInt(USDC / 100);

/** A price per share (0–1) as RoundBook's WAD, to the micro-cent. */
const wadOf = (price: number) => BigInt(Math.round(price * 1e6)) * BigInt(10) ** BigInt(12);

type CallAnswer = { ok: true; result: Hex } | { ok: false; revert: Hex | null; message: string };

/** A call run on the mirror node's EVM, at the latest block or a given one: its result, or the contract's revert data. */
async function mirrorCall(
  network: Network,
  call: { from?: Hex; to: Hex; data: Hex; estimate: boolean; block?: number },
): Promise<CallAnswer> {
  const { block, ...rest } = call;
  const response = await fetch(`${NETWORK_CONFIG[network].mirrorUrl}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ ...rest, block: block === undefined ? "latest" : `0x${block.toString(16)}` }),
    signal: AbortSignal.timeout(8_000),
  });
  const body = (await response.json().catch(() => null)) as {
    result?: string;
    _status?: { messages?: { message?: string; data?: string }[] };
  } | null;
  if (response.ok && body?.result) return { ok: true, result: body.result as Hex };
  const first = body?._status?.messages?.[0];
  const data = first?.data && /^0x[0-9a-fA-F]{8,}$/.test(first.data) ? (first.data as Hex) : null;
  return { ok: false, revert: data, message: first?.message ?? `HTTP ${response.status}` };
}

/** The next lane's price for a side as RoundBook quotes it now (WAD per share). */
export async function readQuoteNext(network: Network, asset: Asset, cadence: Cadence, up: boolean) {
  const book = roundBook(network);
  if (!book) throw new Error("Kakehiki isn't live on this network yet");
  const answer = await mirrorCall(network, {
    to: book.address,
    data: encodeFunctionData({
      abi: roundBookAbi,
      functionName: "quoteNext",
      args: [ASSETS.indexOf(asset), BigInt(CADENCES[cadence]), up],
    }),
    estimate: false,
  });
  if (!answer.ok) throw new Error(`quoteNext: ${answer.message}`);
  return decodeFunctionResult({ abi: roundBookAbi, functionName: "quoteNext", data: answer.result });
}

/**
 * The second RoundBook stamped a live request or a sell-back with, the one its fill window [t + 1 s, t + 3 s) counts
 * from. It is Hedera's `block.timestamp`, the start of the transaction's record-file block, up to 2 s before the
 * transaction's own consensus time (6 Dec 16:30 UTC: request 3 stamped …656, consensus …658.3), so it is read from
 * the contract rather than worked out from the mirror's timestamp, at the block that holds the request (the block
 * before it still shows it empty). Null if the read fails.
 */
export async function requestCreatedAt(
  network: Network,
  kind: "entry" | "sell",
  id: bigint,
  block?: number,
): Promise<number | null> {
  const book = roundBook(network);
  if (!book) return null;
  const functionName = kind === "entry" ? "requests" : "sells";
  try {
    const answer = await mirrorCall(network, {
      to: book.address,
      data: encodeFunctionData({ abi: roundBookAbi, functionName, args: [id] }),
      estimate: false,
      block,
    });
    if (!answer.ok) return null;
    const request = decodeFunctionResult({ abi: roundBookAbi, functionName, data: answer.result }) as {
      createdAt: number | bigint;
    };
    const createdAt = Number(request.createdAt);
    return createdAt > 0 ? createdAt : null;
  } catch {
    return null;
  }
}

export interface CallInput {
  lane: "next" | "live";
  asset: Asset;
  cadence: Cadence;
  /** The round's start, ms. */
  startMs: number;
  up: boolean;
  stake: bigint;
  /** The price the review held, per share. */
  heldPrice: number;
  /** Next lane: RoundBook's exact quote for this side (WAD), read when the person confirms. */
  quoteWad?: bigint;
}

/**
 * The most a live call pays per share: the cents the review showed (rounded up, as every ask is shown) plus the slack
 * (D53), so "up to 55¢" on screen is exactly the limit sent and a fill at 54.97¢ goes through.
 */
export function liveLimit(heldPrice: number): number {
  const shownCents = Math.ceil(heldPrice * 100 - 1e-9);
  return Math.min(Math.round(shownCents + MARKET.heldPriceSlack * 100) / 100, MARKET.ceilingPrice);
}

/** What a call promises, before it is signed: the payout it accepts at the least, or the most it pays per share. */
export function callTerms(input: CallInput): { minPayout: bigint | null; maxPrice: number | null } {
  if (input.lane === "next") {
    const price = input.quoteWad ?? wadOf(input.heldPrice);
    const pays = (input.stake * WAD) / price;
    return { minPayout: (pays * NEXT_SLIPPAGE_PCT) / BigInt(100), maxPrice: null };
  }
  return {
    minPayout: null,
    maxPrice: liveLimit(input.heldPrice),
  };
}

/** The calldata: `enter` on the next lane, `requestEnter` on the live one. */
export function callData(input: CallInput): Hex {
  const asset = ASSETS.indexOf(input.asset);
  const cadence = BigInt(CADENCES[input.cadence]);
  const startTs = BigInt(Math.floor(input.startMs / 1000));
  const terms = callTerms(input);
  if (input.lane === "next") {
    return encodeFunctionData({
      abi: roundBookAbi,
      functionName: "enter",
      args: [asset, cadence, startTs, input.up, input.stake, terms.minPayout ?? BigInt(0)],
    });
  }
  return encodeFunctionData({
    abi: roundBookAbi,
    functionName: "requestEnter",
    args: [asset, cadence, startTs, input.up, input.stake, wadOf(terms.maxPrice ?? MARKET.ceilingPrice)],
  });
}

/** Sell a live position back: the house fills it at fair minus the spread, and at least `minProceeds` (D53). */
export function sellData(positionId: bigint, minProceeds: bigint): Hex {
  return encodeFunctionData({
    abi: roundBookAbi,
    functionName: "requestSellBack",
    args: [positionId, minProceeds],
  });
}

/** Pay these positions what they're owed (a win, or a voided round's stake), finishing their rounds first if they can. */
export function collectData(positionIds: readonly bigint[]): Hex {
  return encodeFunctionData({ abi: roundBookAbi, functionName: "collect", args: [positionIds] });
}

/** Take a payment the vault kept (D31, D41): everything owed to the caller, sent to `to`. */
export function claimData(to: Hex): Hex {
  return encodeFunctionData({ abi: houseVaultAbi, functionName: "claim", args: [to] });
}

export type DryRun =
  | { kind: "ok"; gas: bigint }
  /** RoundBook or the vault refused: its revert data (null when Hedera gave none). */
  | { kind: "refused"; revert: Hex | null; message: string };

/**
 * How often a review whose dry run was refused asks again while it stays open: a refusal can clear on its own (the
 * opening price turns final, the House resumes), and the mirror node's clock trails consensus by a few seconds.
 */
export const RECHECK_REFUSAL_MS = 3_000;

/** A dry-run query's `refetchInterval`: again while refused, never once it passes. */
export const recheckWhileRefused = (query: { state: { data?: { run: DryRun } } }) =>
  query.state.data?.run.kind === "refused" ? RECHECK_REFUSAL_MS : false;

/**
 * Runs the call on the mirror node as `from` would send it: the gas it needs, with headroom, or the contract's own
 * refusal. Nothing is signed. A mirror node that doesn't answer throws: the page says so rather than guessing.
 */
export async function dryRun(
  network: Network,
  from: Hex,
  data: Hex,
  target: Target = "RoundBook",
): Promise<DryRun> {
  const contract = contractOf(network, target);
  if (!contract) throw new Error("Kakehiki isn't live on this network yet");
  const answer = await mirrorCall(network, { from, to: contract.address, data, estimate: true });
  if (!answer.ok) {
    if (answer.revert || answer.message === "CONTRACT_REVERT_EXECUTED") {
      return { kind: "refused", revert: answer.revert, message: answer.message };
    }
    throw new Error(`The mirror node couldn't run the call: ${answer.message}`);
  }
  const estimate = BigInt(answer.result);
  const gas = (estimate * GAS_HEADROOM_PCT) / BigInt(100);
  return { kind: "ok", gas: gas < GAS_FLOOR ? GAS_FLOOR : gas > GAS_CEILING ? GAS_CEILING : gas };
}

/** Hedera's gas price now, in tinybars per gas (the mirror node's fee schedule), cached a minute. */
let gasPriceCache: { network: Network; at: number; tinybars: number } | null = null;
export async function gasPriceTinybars(network: Network): Promise<number> {
  if (gasPriceCache?.network === network && Date.now() - gasPriceCache.at < 60_000) {
    return gasPriceCache.tinybars;
  }
  const response = await fetch(`${NETWORK_CONFIG[network].mirrorUrl}/api/v1/network/fees`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`network/fees: HTTP ${response.status}`);
  const body = (await response.json()) as { fees: { gas: number; transaction_type: string }[] };
  const fee = body.fees.find((f) => f.transaction_type === "EthereumTransaction") ?? body.fees[0];
  if (!fee) throw new Error("network/fees: no gas price");
  gasPriceCache = { network, at: Date.now(), tinybars: fee.gas };
  return fee.gas;
}

/** The network fee a gas limit costs, in HBAR: Hedera charges at least 80% of the limit (D52). */
export function feeHbar(gas: bigint, tinybarsPerGas: number): number {
  return (Number(gas) * CHARGED_SHARE * tinybarsPerGas) / 10 ** HBAR_DECIMALS;
}

/** The address RoundBook sees as the caller: the account's EVM alias, else its long-zero form. */
export function callerOf(evmAddress: Hex | null): Hex | null {
  return evmAddress ? (evmAddress.toLowerCase() as Hex) : null;
}
