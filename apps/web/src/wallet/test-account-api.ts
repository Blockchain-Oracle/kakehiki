/**
 * What the test-account routes answer (`/api/test-account`), shared by the routes and the page. Amounts travel as
 * strings (base units), because JSON has no bigint.
 */
import type { ConditionId } from "@kakehiki/core";

export type TestAccountState = "requested" | "created" | "associated" | "funded" | "out" | "failed";

export interface TestAccountView {
  state: TestAccountState;
  accountId: string | null;
  evmAddress: string;
  createTxId: string | null;
  associateTxId: string | null;
  fundTxId: string | null;
  hbarGranted: string | null;
  usdcGranted: string | null;
  failure: string | null;
}

export interface TestAccountAnswer {
  account: TestAccountView | null;
  /** Whether the funder can fund one more account right now. */
  open: boolean;
  /** Why not, when it can't: `test-funds-out`, `test-account-limit`, `test-account-ip-limit`. */
  condition?: ConditionId;
}

export interface TopUpView {
  id: string;
  state: "requested" | "sent" | "out" | "failed";
  txId: string | null;
}

export interface TopUpAnswer {
  topUp: TopUpView | null;
  /** When the next top-up is allowed (ISO time), if not now. */
  nextAt: string | null;
  open: boolean;
  condition?: ConditionId;
}
