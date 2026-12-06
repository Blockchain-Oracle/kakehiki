/** Reads the testnet jobs contracts as the worker does: prices through the guard, open orders, plan count. */
import { dcaSchedulerAbi, JOBS } from "@kakehiki/core";
import { jobPrices, openOrderIds, publicClient, readWhbarUsdcPool } from "@kakehiki/hedera";

const jobs = JOBS.testnet;
if (!jobs) throw new Error("no testnet jobs deployment");
const [prices, ids, plans, pool] = await Promise.all([
  jobPrices("testnet", jobs),
  openOrderIds("testnet"),
  publicClient("testnet").readContract({
    address: jobs.DcaScheduler.address,
    abi: dcaSchedulerAbi,
    functionName: "planCount",
  }),
  readWhbarUsdcPool("testnet"),
]);
console.log({ prices, openOrders: ids, planCount: Number(plans), poolLiquidity: pool?.liquidity.toString() });
