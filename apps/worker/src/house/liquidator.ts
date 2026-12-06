import { BORROW, entityIdToEvmAddress, morphoAbi, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import {
  borrowParams,
  type EvmSigner,
  PRIORITY,
  publicClient,
  readBorrowPosition,
  recentLogs,
} from "@kakehiki/hedera";
import { decodeEventLog, erc20Abi, type Hex } from "viem";

const USDC_UNITS = 1_000_000;
const WHBAR_UNITS = 100_000_000;
/** Morpho's liquidation incentive: min(1.15, 1 / (1 − 0.3 × (1 − LLTV))), 1.0741 at our 77% LLTV. */
const lifOf = (lltv: number) => Math.min(1.15, 1 / (1 - 0.3 * (1 - lltv)));
/** Under this the position is the guardian's, not ours: Morpho itself refuses a liquidation at or above 1.00. */
const LIQUIDATE_UNDER = 1;
/** A hair under the collateral's worth, so rounding in Morpho's favour never asks for more than the position holds. */
const SEIZE_MARGIN = 0.995;
const LOG_PAGES = 10;

/**
 * The House lends the borrow market's USDC, so it also keeps the market whole: every position whose health falls under
 * 1.00 is liquidated by the House, a third account, the way anyone may on Morpho (flows/defi-jobs.md §3, Liquidatable).
 * A guardian acts at its trigger, from 1.05 up, so a guarded loan only gets here when its guardian couldn't lift it.
 * Borrowers are read from Morpho's own `Borrow` logs on the mirror; each liquidation is Morpho's `Liquidate` event,
 * which the Borrow page, the guardian's tab and its board measure already read.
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

  constructor(
    private readonly network: Network,
    private readonly signer: EvmSigner,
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
    p: { collateralHbar: number; debtUsd: number; usdPerHbar: number; borrowShares: bigint },
  ): Promise<void> {
    const market = BORROW[this.network];
    if (!market) return;
    const lltv = Number(market.lltv) / 1e18;
    const coversDebt = p.collateralHbar * p.usdPerHbar * SEIZE_MARGIN >= p.debtUsd * lifOf(lltv);
    const seizedAssets = coversDebt ? 0n : BigInt(Math.floor(p.collateralHbar * WHBAR_UNITS * SEIZE_MARGIN));
    const repaidShares = coversDebt ? p.borrowShares : 0n;
    const needUsd = coversDebt ? p.debtUsd : (p.collateralHbar * SEIZE_MARGIN * p.usdPerHbar) / lifOf(lltv);
    await this.allowMorpho(market.Morpho.address, needUsd * 1.01);
    const sent = await this.signer.send(
      {
        address: market.Morpho.address,
        abi: morphoAbi,
        functionName: "liquidate",
        args: [borrowParams(this.network), borrower, seizedAssets, repaidShares, "0x"],
      },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      throw new Error(
        `liquidate ${borrower}: ${sent.kind === "refused" ? sent.error : `reverted ${sent.kind === "mined" ? sent.hash : ""}`}`,
      );
    this.health.lastLiquidation = sent.hash;
    console.log(
      `[liquidator:${this.network}] liquidated ${borrower} (debt $${p.debtUsd.toFixed(2)}, ${p.collateralHbar.toFixed(2)} HBAR) ${sent.hash}`,
    );
  }

  private async allowMorpho(morpho: Hex, usdAmount: number): Promise<void> {
    const usdc = entityIdToEvmAddress(NETWORK_CONFIG[this.network].usdc) as Hex;
    const units = BigInt(Math.ceil(usdAmount * USDC_UNITS));
    const allowed = (await publicClient(this.network).readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "allowance",
      args: [this.signer.address, morpho],
    })) as bigint;
    if (allowed >= units) return;
    const sent = await this.signer.send(
      { address: usdc, abi: erc20Abi, functionName: "approve", args: [morpho, units] },
      PRIORITY.admin,
    );
    if (sent.kind !== "mined" || !sent.success)
      throw new Error(`approve Morpho: ${sent.kind === "refused" ? sent.error : "reverted"}`);
  }
}
