import { BORROW, entityIdToEvmAddress, morphoAbi, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import {
  borrowParams,
  type EvmSigner,
  PRIORITY,
  publicClient,
  readBorrowPosition,
  recentLogs,
  type Sender,
} from "@kakehiki/hedera";
import { decodeEventLog, erc20Abi, type Hex } from "viem";
import type { Decided, DecisionLog } from "../agents/decisions";

const USDC_UNITS = 1_000_000;
const WHBAR_UNITS = 100_000_000;
/** Morpho's liquidation incentive: min(1.15, 1 / (1 − 0.3 × (1 − LLTV))), 1.0741 at our 77% LLTV. */
const lifOf = (lltv: number) => Math.min(1.15, 1 / (1 - 0.3 * (1 - lltv)));
/** Under this the position is the guardian's, not ours: Morpho itself refuses a liquidation at or above 1.00. */
const LIQUIDATE_UNDER = 1;
/** A hair under the collateral's worth, so rounding in Morpho's favour never asks for more than the position holds. */
const SEIZE_MARGIN = 0.995;
const LOG_PAGES = 10;
/** A liquidation that failed waits this long before it is decided again, so one stuck loan can't flood the topic. */
const RETRY_AFTER_MS = 10 * 60_000;

/**
 * The House lends the borrow market's USDC, so it also keeps the market whole: every position whose health falls under
 * 1.00 is liquidated by the House, a third account, the way anyone may on Morpho (flows/defi-jobs.md §3, Liquidatable).
 * A guardian acts at its trigger, from 1.05 up, so a guarded loan only gets here when its guardian couldn't lift it.
 * Borrowers are read from Morpho's own `Borrow` logs on the mirror; each liquidation is Morpho's `Liquidate` event,
 * which the Borrow page, the guardian's tab and its board measure already read. Like every choice the House makes,
 * each liquidation is decided on the House agent's topic before anything is sent, and its result recorded after.
 */
export class Liquidator {
  health = {
    lastRunMs: 0,
    watched: 0,
    liquidatable: 0,
    lastLiquidation: null as string | null,
    lastError: null as string | null,
  };
  private busy = false;
  private readonly retryAt = new Map<string, number>();

  constructor(
    private readonly network: Network,
    private readonly signer: EvmSigner,
    private readonly log: DecisionLog,
  ) {}

  async tick(): Promise<void> {
    const market = BORROW[this.network];
    if (this.busy || !market) return;
    this.busy = true;
    try {
      const borrowers = await this.borrowers(market.Morpho.id, market.marketId as Hex);
      let liquidatable = 0;
      for (const borrower of borrowers) {
        if (borrower.toLowerCase() === this.signer.address.toLowerCase()) continue;
        const position = await readBorrowPosition(this.network, borrower);
        if (
          !position ||
          position.debtUsd <= 0 ||
          position.health === null ||
          position.health >= LIQUIDATE_UNDER
        )
          continue;
        liquidatable += 1;
        if ((this.retryAt.get(borrower) ?? 0) > Date.now()) continue;
        await this.liquidate(borrower, position);
      }
      this.health = {
        ...this.health,
        lastRunMs: Date.now(),
        watched: borrowers.length,
        liquidatable,
        lastError: null,
      };
    } catch (error) {
      this.health.lastError = error instanceof Error ? error.message : String(error);
      console.error(`[liquidator:${this.network}]`, this.health.lastError);
    } finally {
      this.busy = false;
    }
  }

  private async borrowers(morphoId: string, marketId: Hex): Promise<Hex[]> {
    const logs = await recentLogs(this.network, morphoId, 0, marketId, LOG_PAGES, Date.now());
    const out = new Set<Hex>();
    for (const log of logs) {
      try {
        const ev = decodeEventLog({ abi: morphoAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "Borrow") out.add((ev.args.onBehalf as Hex).toLowerCase() as Hex);
      } catch {
        // another event shape
      }
    }
    return [...out];
  }

  /**
   * All of the debt when the collateral covers it with Morpho's incentive (repaid by shares, so nothing is left to the
   * wei); otherwise all of the collateral, and Morpho books what's left as bad debt against the lenders.
   */
  private async liquidate(
    borrower: Hex,
    p: {
      collateralHbar: number;
      debtUsd: number;
      usdPerHbar: number;
      borrowShares: bigint;
      health: number | null;
    },
  ): Promise<void> {
    const market = BORROW[this.network];
    if (!market) return;
    const lltv = Number(market.lltv) / 1e18;
    const lif = lifOf(lltv);
    const coversDebt = p.collateralHbar * p.usdPerHbar * SEIZE_MARGIN >= p.debtUsd * lif;
    const seizedAssets = coversDebt ? 0n : BigInt(Math.floor(p.collateralHbar * WHBAR_UNITS * SEIZE_MARGIN));
    const repaidShares = coversDebt ? p.borrowShares : 0n;
    const needUsd = coversDebt ? p.debtUsd : (p.collateralHbar * SEIZE_MARGIN * p.usdPerHbar) / lif;
    const health = p.health ?? 0;
    const short = `${borrower.slice(0, 6)}…${borrower.slice(-4)}`;
    const decided = await this.log.decide({
      outcome: "act",
      action: "liquidate",
      market: "HBAR/USDC loan · Morpho",
      size: needUsd.toFixed(2),
      px: p.usdPerHbar.toFixed(8),
      why: coversDebt
        ? `Loan ${short} fell to health ${health.toFixed(3)}, under 1.00. The House lends this market, so it repays all $${p.debtUsd.toFixed(2)} and takes the HBAR collateral with Morpho's incentive.`
        : `Loan ${short} fell to health ${health.toFixed(3)} and its collateral no longer covers the debt. The House repays what the HBAR covers; Morpho books the rest as bad debt.`,
      checks: [
        { name: "health under 1.00", limit: "< 1.00", value: health.toFixed(3), pass: true },
        { name: "not the House's own loan", limit: "another account", value: short, pass: true },
        {
          name: "collateral covers the debt",
          limit: `≥ $${(p.debtUsd * lif).toFixed(2)}`,
          value: `$${(p.collateralHbar * p.usdPerHbar).toFixed(2)}`,
          pass: coversDebt,
        },
      ],
      feeds: [{ src: "chainlink:HBAR/USD", price: p.usdPerHbar.toFixed(8), ms: Date.now() }],
      model: null,
      inputs: {
        borrower,
        collateralHbar: p.collateralHbar,
        debtUsd: p.debtUsd,
        usdPerHbar: p.usdPerHbar,
        borrowShares: p.borrowShares.toString(),
        health,
        lltv,
        seizedAssets: seizedAssets.toString(),
        repaidShares: repaidShares.toString(),
      },
    });
    const sender = this.signer.observed({ onSigned: (hash) => this.log.sent(decided, hash) });
    const approve = await this.allowMorpho(sender, market.Morpho.address, needUsd * 1.01);
    if (approve) {
      await this.failed(borrower, decided, approve);
      return;
    }
    const sent = await sender.send(
      {
        address: market.Morpho.address,
        abi: morphoAbi,
        functionName: "liquidate",
        args: [borrowParams(this.network), borrower, seizedAssets, repaidShares, "0x"],
      },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success) {
      await this.failed(borrower, decided, sent.kind === "refused" ? sent.error : "reverted", sent);
      return;
    }
    this.retryAt.delete(borrower);
    this.health.lastLiquidation = sent.hash;
    await this.log.executed(decided, {
      status: "done",
      tx: sent.hash,
      fee: (Number(sent.feeWeibars) / 1e18).toFixed(6),
      fill: coversDebt
        ? `Repaid $${p.debtUsd.toFixed(2)} of ${short}'s debt; seized its collateral with Morpho's incentive`
        : `Seized ${(p.collateralHbar * SEIZE_MARGIN).toFixed(2)} HBAR from ${short}; the rest is bad debt`,
    });
    console.log(
      `[liquidator:${this.network}] liquidated ${borrower} (debt $${p.debtUsd.toFixed(2)}, ${p.collateralHbar.toFixed(2)} HBAR) ${sent.hash}`,
    );
  }

  private async failed(
    borrower: Hex,
    decided: Decided,
    error: string,
    sent?: Awaited<ReturnType<Sender["send"]>>,
  ): Promise<void> {
    this.retryAt.set(borrower, Date.now() + RETRY_AFTER_MS);
    this.health.lastError = `liquidate ${borrower}: ${error}`;
    await this.log.executed(decided, {
      status: sent?.kind === "mined" ? "failed" : "refused",
      tx: sent?.kind === "mined" ? sent.hash : null,
      fee: sent?.kind === "mined" ? (Number(sent.feeWeibars) / 1e18).toFixed(6) : null,
      fill: error,
    });
  }

  /** Approves Morpho for the USDC a liquidation repays, if it isn't already; the refusal when that fails, else null. */
  private async allowMorpho(sender: Sender, morpho: Hex, usdAmount: number): Promise<string | null> {
    const usdc = entityIdToEvmAddress(NETWORK_CONFIG[this.network].usdc) as Hex;
    const units = BigInt(Math.ceil(usdAmount * USDC_UNITS));
    const allowed = (await publicClient(this.network).readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "allowance",
      args: [this.signer.address, morpho],
    })) as bigint;
    if (allowed >= units) return null;
    const sent = await sender.send(
      { address: usdc, abi: erc20Abi, functionName: "approve", args: [morpho, units] },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      return `approve Morpho: ${sent.kind === "refused" ? sent.error : "reverted"}`;
    return null;
  }
}
