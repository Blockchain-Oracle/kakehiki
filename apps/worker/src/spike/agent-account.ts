/**
 * S00 spike: the agent account model from PLAN §2, measured on testnet.
 *
 * An owner (a plain ECDSA account, like a wallet user) and an agent whose key is
 * ThresholdKey(1 of {agent key, owner key}). The owner grants the agent an allowance (its budget);
 * the agent spends through it and calls a contract on its own key; the owner then revokes the
 * allowance alone, the agent's next spend is refused, and the owner sweeps the agent's float alone.
 * Every step prints its transaction id, its fee and the outcome.
 *
 * Usage: tsx src/spike/agent-account.ts <file for the throwaway keys> [SpikeSink address]
 * The throwaway keys are written to that file (mode 600) so a run that fails halfway can be swept.
 */
import { writeFileSync } from "node:fs";
import {
  AccountAllowanceApproveTransaction,
  AccountCreateTransaction,
  type AccountId,
  Client,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  KeyList,
  PrivateKey,
  type Transaction,
  TransferTransaction,
} from "@hiero-ledger/sdk";

const KEYS_FILE = process.argv[2];
const SINK = process.argv[3] ?? "0xBde48e330d53DeD9Aec772C5c9444E89c2a7C04E";
const MAX_ATTEMPTS = 30;
if (!KEYS_FILE) throw new Error("usage: agent-account.ts <keys file> [sink]");
const operatorId = process.env.HEDERA_TESTNET_OPERATOR_ID;
const operatorKey = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!operatorId || !operatorKey) throw new Error("HEDERA_TESTNET_OPERATOR_ID/KEY are not set");

const operator = Client.forTestnet()
  .setOperator(operatorId, PrivateKey.fromStringECDSA(operatorKey))
  .setMaxAttempts(MAX_ATTEMPTS);
/** Fees the agent account itself paid, so its float is known without querying a busy node. */
let agentFeesTinybar = 0n;

async function run(label: string, client: Client, tx: Transaction): Promise<void> {
  try {
    const response = await tx.execute(client);
    const record = await response.getRecord(client);
    if (client === agentClient) {
      agentFeesTinybar += BigInt(record.transactionFee.toTinybars().toString());
    }
    const gas = record.contractFunctionResult?.gasUsed;
    console.log(
      `${label}: ${record.receipt.status} · fee ${record.transactionFee.toString()}` +
        `${gas ? ` · gas used ${gas.toString()}` : ""} · ${response.transactionId.toString()}`,
    );
  } catch (error) {
    const status = (error as { status?: { toString(): string } }).status;
    console.log(`${label}: REFUSED ${status?.toString() ?? (error as Error).message}`);
  }
}

async function createAccount(label: string, build: AccountCreateTransaction): Promise<AccountId> {
  const response = await build.execute(operator);
  const receipt = await response.getReceipt(operator);
  const record = await response.getRecord(operator);
  if (!receipt.accountId) throw new Error(`${label}: no account id`);
  console.log(
    `${label}: ${receipt.accountId.toString()} · fee ${record.transactionFee.toString()} · ${response.transactionId.toString()}`,
  );
  return receipt.accountId;
}

const ownerKey = PrivateKey.generateECDSA();
const agentKey = PrivateKey.generateECDSA();
writeFileSync(KEYS_FILE, `OWNER_KEY=${ownerKey.toStringRaw()}\nAGENT_KEY=${agentKey.toStringRaw()}\n`, {
  mode: 0o600,
});
const AGENT_START = new Hbar(2);

const owner = await createAccount(
  "owner account (ECDSA with alias, like a wallet)",
  new AccountCreateTransaction().setECDSAKeyWithAlias(ownerKey).setInitialBalance(new Hbar(10)),
);
const agent = await createAccount(
  "agent account (1 of {agent key, owner key})",
  new AccountCreateTransaction()
    .setKeyWithoutAlias(KeyList.of(agentKey.publicKey, ownerKey.publicKey).setThreshold(1))
    .setInitialBalance(AGENT_START)
    .setAccountMemo("kakehiki spike agent"),
);

const ownerClient = Client.forTestnet().setOperator(owner, ownerKey).setMaxAttempts(MAX_ATTEMPTS);
const agentClient = Client.forTestnet().setOperator(agent, agentKey).setMaxAttempts(MAX_ATTEMPTS);
writeFileSync(KEYS_FILE, `OWNER_ID=${owner.toString()}\nAGENT_ID=${agent.toString()}\n`, { flag: "a" });
const payee = operatorId;

await run(
  "1. owner grants the agent a 3 HBAR allowance (owner signs and pays)",
  ownerClient,
  new AccountAllowanceApproveTransaction().approveHbarAllowance(owner, agent, new Hbar(3)),
);
await run(
  "2. agent spends 1 HBAR of the owner's money through it (agent key only)",
  agentClient,
  new TransferTransaction().addApprovedHbarTransfer(owner, new Hbar(-1)).addHbarTransfer(payee, new Hbar(1)),
);
await run(
  "3. agent calls a contract on its own key (ContractExecute, msg.sender = its long-zero address)",
  agentClient,
  new ContractExecuteTransaction()
    .setContractId(ContractId.fromEvmAddress(0, 0, SINK))
    .setGas(60_000)
    .setFunction("ping"),
);
await run(
  "4. owner revokes the allowance alone (approve 0; owner signs and pays)",
  ownerClient,
  new AccountAllowanceApproveTransaction().approveHbarAllowance(owner, agent, new Hbar(0)),
);
await run(
  "5. agent tries to spend again",
  agentClient,
  new TransferTransaction().addApprovedHbarTransfer(owner, new Hbar(-1)).addHbarTransfer(payee, new Hbar(1)),
);

const float = Hbar.fromTinybars((BigInt(AGENT_START.toTinybars().toString()) - agentFeesTinybar).toString());
await run(
  `6. owner sweeps the agent's whole float (${float.toString()}) with the owner key alone`,
  ownerClient,
  new TransferTransaction().addHbarTransfer(agent, float.negated()).addHbarTransfer(owner, float),
);
const mirror = await fetch(
  `https://testnet.mirrornode.hedera.com/api/v1/balances?account.id=${agent.toString()}`,
);
const after = ((await mirror.json()) as { balances: { balance: number }[] }).balances[0]?.balance;
console.log(`agent balance after the sweep (mirror, may lag a few seconds): ${after} tinybar`);
console.log(`agent EVM address (long-zero): 0x${agent.toSolidityAddress()}`);

for (const client of [operator, ownerClient, agentClient]) client.close();
