import {
  AccountId,
  Client,
  ContractExecuteTransaction,
  ContractId,
  PrecheckStatusError,
  PrivateKey,
  ScheduleCreateTransaction,
  Status,
  Timestamp,
  TopicCreateTransaction,
  TopicId,
  TopicMessageSubmitTransaction,
  TransactionId,
  TransactionReceiptQuery,
} from "@hiero-ledger/sdk";
import type { EntityId, Network } from "@kakehiki/core";
import { type Hex, hexToBytes } from "viem";

/** Testnet nodes answer BUSY often; the SDK retries across nodes (spike.md #6). */
const MAX_ATTEMPTS = 30;
/** Proof bytes as hex fit in a few 1 KB chunks; Hedera allows up to 20 per message. */
const MAX_CHUNKS = 20;

/** An account that signs and pays Hedera-native transactions (HCS messages, schedules). */
export interface Operator {
  network: Network;
  accountId: EntityId;
  /** ECDSA private key, hex: the same key signs its EVM transactions. */
  privateKey: Hex;
}

/** A Hedera SDK client paying from `operator`. Close it when done. */
export function sdkClient(operator: Operator): Client {
  const client = operator.network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  return client
    .setOperator(AccountId.fromString(operator.accountId), PrivateKey.fromStringECDSA(operator.privateKey))
    .setMaxAttempts(MAX_ATTEMPTS);
}

/** Creates an HCS topic only `operator` can write to. */
export async function createTopic(client: Client, operator: Operator, memo: string): Promise<EntityId> {
  const key = PrivateKey.fromStringECDSA(operator.privateKey).publicKey;
  const response = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(key).execute(client);
  const receipt = await response.getReceipt(client);
  if (!receipt.topicId) throw new Error(`TopicCreate returned no topic id (${receipt.status.toString()})`);
  return receipt.topicId.toString() as EntityId;
}

export interface Submitted {
  /** The first chunk's sequence number: where the message starts on the topic. */
  sequence: number;
  chunks: number;
  transactionId: string;
}

/** Posts a message, chunked when over 1 KB; resolves once every chunk reached consensus. */
export async function submitTopicMessage(
  client: Client,
  topicId: EntityId,
  message: string,
): Promise<Submitted> {
  const responses = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(topicId))
    .setMessage(message)
    .setMaxChunks(MAX_CHUNKS)
    .executeAll(client);
  const receipts = await Promise.all(responses.map((r) => r.getReceipt(client)));
  const first = receipts[0]?.topicSequenceNumber;
  if (!first) throw new Error(`TopicMessageSubmit to ${topicId} returned no sequence number`);
  return {
    sequence: first.toNumber(),
    chunks: responses.length,
    transactionId: responses[0]?.transactionId.toString() ?? "",
  };
}

/**
 * How long a transaction id can be sent (the SDK's default valid duration). Within it, sending the same id again is
 * safe: the network answers DUPLICATE_TRANSACTION if the first one landed. After it, only the mirror node can say.
 */
export const TRANSACTION_VALID_S = 120;

/** A transaction id made before a record's first send and kept for every retry, so a record lands at most once. */
export function newTransactionId(operator: Operator): string {
  return TransactionId.generate(AccountId.fromString(operator.accountId)).toString();
}

/** Seconds since a transaction id's valid start. */
export function transactionIdAgeS(transactionId: string, nowMs: number): number {
  const start = TransactionId.fromString(transactionId).validStart;
  if (!start) throw new Error(`Transaction id ${transactionId} has no valid start`);
  return nowMs / 1000 - start.seconds.toNumber();
}

/**
 * Posts one record (a single chunk, at most 1,024 bytes) under a transaction id chosen beforehand. If that id
 * already reached consensus (a retry after a lost answer or a restart), returns the first send's sequence number
 * instead of posting twice.
 */
export async function submitRecord(
  client: Client,
  topicId: EntityId,
  message: string,
  transactionId: string,
): Promise<{ sequence: number }> {
  const id = TransactionId.fromString(transactionId);
  const tx = new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(topicId))
    .setMessage(message)
    .setMaxChunks(1)
    .setTransactionId(id)
    .freezeWith(client);
  let receipt: Awaited<ReturnType<TransactionReceiptQuery["execute"]>>;
  try {
    receipt = await (await tx.execute(client)).getReceipt(client);
  } catch (error) {
    if (!(error instanceof PrecheckStatusError && error.status === Status.DuplicateTransaction)) throw error;
    receipt = await new TransactionReceiptQuery().setTransactionId(id).execute(client);
  }
  const sequence = receipt.topicSequenceNumber;
  if (!sequence)
    throw new Error(`Record ${transactionId} on ${topicId}: ${receipt.status.toString()}, no sequence`);
  return { sequence: sequence.toNumber() };
}

export interface Scheduled {
  scheduleId: EntityId;
  transactionId: string;
  /** Tinybars the creation cost. */
  feeTinybar: bigint;
}

/**
 * Schedules a contract call for Hedera to run at `runAtS`, paid by `operator` (whose signature on the create is
 * also the scheduled call's). The measured path for the void backstop (spike.md #6, #16: ≈ 2.15 HBAR, on time).
 */
export async function scheduleContractCall(
  client: Client,
  call: { contractId: EntityId; data: Hex; gas: number; runAtS: number; memo: string },
): Promise<Scheduled> {
  const inner = new ContractExecuteTransaction()
    .setContractId(ContractId.fromString(call.contractId))
    .setGas(call.gas)
    .setFunctionParameters(hexToBytes(call.data));
  const response = await new ScheduleCreateTransaction()
    .setScheduledTransaction(inner)
    .setExpirationTime(new Timestamp(call.runAtS, 0))
    .setWaitForExpiry(true)
    .setScheduleMemo(call.memo)
    .execute(client);
  const record = await response.getRecord(client);
  if (!record.receipt.scheduleId) {
    throw new Error(`ScheduleCreate returned no schedule id (${record.receipt.status.toString()})`);
  }
  return {
    scheduleId: record.receipt.scheduleId.toString() as EntityId,
    transactionId: response.transactionId.toString(),
    feeTinybar: BigInt(record.transactionFee.toTinybars().toString()),
  };
}
