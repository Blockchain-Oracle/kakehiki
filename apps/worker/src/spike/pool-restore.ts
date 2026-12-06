/**
 * Testnet only, by hand: trades our WHBAR/USDC pool back to Chainlink's price when an outside swap has left it with no
 * liquidity at its price (6 Dec 15:36 UTC: a 5.14 WHBAR sale pushed it to the lowest tick). The same trade the House
 * makes in its pool tick (A10, `tradePoolTo`), from the operator's USDC: the House skips it below its $0.40 minimum
 * unless a DCA or order job is waiting. The swap carries the oracle's √price as its limit, so it stops there.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm exec tsx src/spike/pool-restore.ts --serial 540 --usdc 0.45
 */
import { parseArgs } from "node:util";
import {
  EvmSigner,
  jobPrices,
  jobsOf,
  readWhbarUsdcPool,
  tradeStart,
  usdPerHbarToSqrtPriceX96,
} from "@kakehiki/hedera";
import type { Hex } from "viem";
import { balancesOf, readPosition, tradePoolTo } from "../house/saucer";

const { values } = parseArgs({ options: { serial: { type: "string" }, usdc: { type: "string" } } });
const serial = BigInt(values.serial ?? "0");
const maxUsdcIn = BigInt(Math.round(Number(values.usdc ?? "0") * 1e6));
if (serial <= 0n || maxUsdcIn <= 0n) throw new Error("--serial N --usdc X are required");
const key = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!key) throw new Error("HEDERA_TESTNET_OPERATOR_KEY is not set");
const signer = new EvmSigner("testnet", (key.startsWith("0x") ? key : `0x${key}`) as Hex);

const jobs = jobsOf("testnet");
if (!jobs) throw new Error("no jobs deployment on testnet");
const before = await jobPrices("testnet", jobs);
const pool = await readWhbarUsdcPool("testnet");
if (!pool) throw new Error("no pool");
const position = await readPosition("testnet", serial);
const start = tradeStart(pool, position);
if (!start) throw new Error(`position #${serial} has no liquidity to trade through`);
const target = usdPerHbarToSqrtPriceX96(BigInt(Math.round(before.oraclePrice * 1e8)), 8, pool.whbarIsToken0);
const held = await balancesOf("testnet", signer.address);
console.log(
  `before: pool $${before.poolPrice} · oracle $${before.oraclePrice} · gap ${before.gapBps} bps · operator ${Number(held.usdc) / 1e6} USDC`,
);
const traded = await tradePoolTo(signer, { ...pool, ...start }, target, { maxHbarIn: 0n, maxUsdcIn });
if ("blocked" in traded) throw new Error(traded.blocked);
const r = traded.result;
if (r.kind === "refused") throw new Error(`refused: ${r.error}`);
console.log(
  `${traded.tokenIn} in ${traded.amountIn} (≈ ${traded.estimatedOut} out): ${r.hash} · success ${r.success}`,
);
const after = await jobPrices("testnet", jobs);
console.log(`after: pool $${after.poolPrice} · oracle $${after.oraclePrice} · gap ${after.gapBps} bps`);
