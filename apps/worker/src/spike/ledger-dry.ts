// Builds a finished day's ledger record the way the worker will, and prints it; nothing is signed or sent.
import {
  currentDeployment,
  DAY_MS,
  dayStartMs,
  ledgerFields,
  ledgerRecord,
  OUR_ACCOUNTS,
} from "@kakehiki/core";
import { createDb, ledgerInputs } from "@kakehiki/db";
import { houseLedgerDay } from "@kakehiki/hedera";

const day = process.argv[2] ?? "2026-12-04";
const net = "testnet" as const;
const url = process.env.DATABASE_URL ?? "";
if (!new URL(url).hostname.startsWith("127.0.0.1")) throw new Error("local database only");
const { db, pool } = createDb(url);
const ours = OUR_ACCOUNTS[net];
const deployment = currentDeployment(net);
if (!ours.house || !ours.houseTopic || !deployment) throw new Error("no House");
const fromMs = dayStartMs(day);
const { post, ...inputs } = await ledgerInputs(
  db,
  net,
  deployment.version,
  ours.house,
  ours.houseTopic,
  ours.all,
  fromMs,
  fromMs + DAY_MS,
  day,
);
const ledger = await houseLedgerDay({
  net,
  day,
  nowMs: Date.now(),
  house: ours.house,
  topic: ours.houseTopic,
  ourIds: ours.all,
  ...inputs,
});
const body = ledgerRecord(await ledgerFields(ledger, ours.house, Date.now()), null);
console.log("final", ledger.final, "posted", post, "bytes", new TextEncoder().encode(body).length);
console.log(body);
await pool.end();
