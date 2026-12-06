import type { TestAccountRow } from "@kakehiki/db";
import { readFunderStatus } from "@kakehiki/db";
import type { TestAccountView } from "@/wallet/test-account-api";
import { db } from "./db";

/** Test accounts exist on Testnet only (D6). */
export const TEST_NET = "testnet" as const;

export function view(row: TestAccountRow): TestAccountView {
  return {
    state: row.state,
    accountId: row.accountId,
    evmAddress: row.evmAddress,
    createTxId: row.createTxId,
    associateTxId: row.associateTxId,
    fundTxId: row.fundTxId,
    hbarGranted: row.hbarGranted?.toString() ?? null,
    usdcGranted: row.usdcGranted?.toString() ?? null,
    failure: row.failure,
  };
}

/** Whether the funder is running and its stock covers one more grant. A funder silent for 2 min counts as out. */
export async function funderOpen(): Promise<boolean> {
  const status = await readFunderStatus(db(), TEST_NET);
  if (!status) return false;
  const fresh = Date.now() - status.updatedAt.getTime() < 120_000;
  return fresh && status.grantsLeft > 0;
}
