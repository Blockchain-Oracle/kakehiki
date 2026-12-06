/** Spike: read a plan's history and an agent's orders from the jobs contracts' logs, as the agent's home does. */
import { dcaSchedulerAbi, JOBS } from "@kakehiki/core";
import { agentOrders, dcaRuns, publicClient } from "@kakehiki/hedera";
import type { Hex } from "viem";

const net = "testnet" as const;
const jobs = JOBS[net];
if (!jobs) throw new Error("no jobs on testnet");
const count = Number(
  await publicClient(net).readContract({
    address: jobs.DcaScheduler.address,
    abi: dcaSchedulerAbi,
    functionName: "planCount",
  }),
);
console.log("plans", count);
for (let id = 1; id <= count; id++) console.log("plan", id, await dcaRuns(net, id));
const agent = (process.argv[2] ?? "0x0000000000000000000000000000000000000000") as Hex;
console.log("orders for", agent, await agentOrders(net, agent));
