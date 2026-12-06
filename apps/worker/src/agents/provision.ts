import {
  AccountCreateTransaction,
  AccountId,
  AccountUpdateTransaction,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  KeyList,
  PrivateKey,
  PublicKey,
  TransactionId,
} from "@hiero-ledger/sdk";
import {
  type EntityId,
  ERC8004_IDENTITY,
  entityIdToEvmAddress,
  erc8004IdentityAbi,
  floatOf,
  type Network,
} from "@kakehiki/core";
import { agentFaceSvg } from "@kakehiki/core/faces";
import { type Db, schema } from "@kakehiki/db";
import { accountKey, contractIdOf, createdEntity, type Operator, sdkClient } from "@kakehiki/hedera";
import { and, eq, inArray } from "drizzle-orm";
import { bytesToHex, decodeEventLog, encodeFunctionData, type Hex, hexToBytes } from "viem";
import {
  agentClient,
  agentProfile,
  agentUaid,
  createAgentTopic,
  DECISION_TOPIC_MEMO,
  keyFromRaw,
  writeHcs1,
} from "./identity";
import { openKey, sealKey } from "./keys";

type AgentRow = typeof schema.agents.$inferSelect;

/** Where an agent is on its way to Hedera; each step is stored before the next starts, so a restart resumes. */
export const PUBLISH_STEPS = [
  "key",
  "account",
  "topic",
  "picture",
  "profile",
  "memo",
  "erc8004",
  "policy",
] as const;
export type PublishStep = (typeof PUBLISH_STEPS)[number];

/** The picture the owner chose: a generated face (D56) or an upload already cut to 256 px in their browser. */
export type PictureChoice = { kind: "face"; roll: number } | { kind: "upload"; mime: string; base64: string };

const REGISTER_GAS = 400_000;

/**
 * Takes agents the web app wrote as `publishing` through their identity on Hedera, one step at a time (flows/agents.md
 * §1 Publish): its own key (sealed), its own account (key 1 of {agent, owner} when the owner's key is known), its
 * decision topic, its picture (HCS-1), its profile (HCS-11 with an HCS-14 UAID), the account memo pointing at the
 * profile and, on testnet, ERC-8004. Then it waits for its owner's `AgentPolicy.set` on chain to go live.
 */
export class Provisioner {
  lastError: string | null = null;
  private busy = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly operator: Operator,
    private readonly appUrl: string,
  ) {}

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const rows = await this.db
        .select()
        .from(schema.agents)
        .where(and(eq(schema.agents.net, this.network), inArray(schema.agents.state, ["publishing"])));
      for (const row of rows) {
        try {
          await this.advance(row);
        } catch (error) {
          this.lastError = `${row.name}: ${error instanceof Error ? error.message : String(error)}`;
          console.error(`[agents:${this.network}] publish ${row.name}`, this.lastError);
          await this.note(row.id, { publishError: this.lastError.slice(0, 300) });
        }
      }
    } finally {
      this.busy = false;
    }
  }

  private async note(id: string, patch: Record<string, unknown>): Promise<void> {
    const [row] = await this.db
      .select({ settings: schema.agents.settings })
      .from(schema.agents)
      .where(eq(schema.agents.id, id));
    await this.db
      .update(schema.agents)
      .set({ settings: { ...(row?.settings ?? {}), ...patch } })
      .where(eq(schema.agents.id, id));
  }

  private async step(
    id: string,
    step: number,
    set: Partial<AgentRow>,
    patch: Record<string, unknown> = {},
  ): Promise<void> {
    const [row] = await this.db
      .select({ settings: schema.agents.settings })
      .from(schema.agents)
      .where(eq(schema.agents.id, id));
    await this.db
      .update(schema.agents)
      .set({
        ...set,
        publishStep: step,
        settings: { ...(row?.settings ?? {}), ...patch, publishError: null },
      })
      .where(eq(schema.agents.id, id));
  }

  private keyOf(row: AgentRow): PrivateKey {
    if (!row.keyCiphertext || !row.keyNonce) throw new Error("no sealed key");
    return keyFromRaw(openKey(row.id, { ciphertext: row.keyCiphertext, nonce: row.keyNonce }));
  }

  private async advance(initial: AgentRow): Promise<void> {
    let row = initial;
    const reload = async () => {
      const [fresh] = await this.db.select().from(schema.agents).where(eq(schema.agents.id, row.id));
      if (!fresh) throw new Error("agent vanished");
      row = fresh;
    };
    const settings = () => row.settings as Record<string, unknown>;

    // 0 → 1: its own key, sealed and stored before anything uses it.
    if (row.publishStep < 1) {
      const key = PrivateKey.generateECDSA();
      const sealed = sealKey(row.id, key.toBytesRaw());
      await this.step(row.id, 1, { keyCiphertext: sealed.ciphertext, keyNonce: sealed.nonce });
      await reload();
    }
    const key = this.keyOf(row);

    // 1 → 2: its own account, paid by our operator, with the HBAR float for its fees.
    if (row.publishStep < 2) {
      const ownerKey = await accountKey(this.network, row.ownerAccount as EntityId).catch(() => null);
      const owner =
        ownerKey?.type === "ED25519"
          ? PublicKey.fromStringED25519(ownerKey.key)
          : ownerKey?.type === "ECDSA_SECP256K1"
            ? PublicKey.fromStringECDSA(ownerKey.key)
            : null;
      let txId = settings().accountTxId as string | undefined;
      let accountId: EntityId | null = null;
      if (txId) {
        const found = await createdEntity(this.network, txId);
        if (found?.result === "SUCCESS" && found.entity) accountId = found.entity;
        else if (found) txId = undefined;
        else if (Date.now() / 1000 - Number(txId.split("@")[1]?.split(".")[0]) < 180)
          return; // mirror lag: next tick
        else txId = undefined;
      }
      if (!accountId) {
        const client = sdkClient(this.operator);
        try {
          const id = TransactionId.generate(AccountId.fromString(this.operator.accountId));
          await this.note(row.id, { accountTxId: id.toString(), ownerKeyInThreshold: owner !== null });
          const tx = new AccountCreateTransaction()
            .setTransactionId(id)
            .setInitialBalance(new Hbar(floatOf(row.kind).startHbar))
            .setAccountMemo(`kakehiki agent ${row.name}`.slice(0, 100));
          if (owner) tx.setKeyWithoutAlias(KeyList.of(key.publicKey, owner).setThreshold(1));
          else tx.setKeyWithoutAlias(key.publicKey);
          const receipt = await (await tx.execute(client)).getReceipt(client);
          if (!receipt.accountId) throw new Error(`AccountCreate: ${receipt.status.toString()}`);
          accountId = receipt.accountId.toString() as EntityId;
        } finally {
          client.close();
        }
      }
      await this.step(row.id, 2, { accountId, evmAddress: entityIdToEvmAddress(accountId).toLowerCase() });
      await reload();
    }
    const accountId = row.accountId as EntityId;
    const client = agentClient(this.network, accountId, key);
    try {
      // 2 → 3: its decision topic (submit key: the agent's), which is also its HCS-10 outbound topic.
      if (row.publishStep < 3) {
        const topic = await createAgentTopic(client, key, DECISION_TOPIC_MEMO);
        await this.step(row.id, 3, { decisionTopicId: topic });
        await reload();
      }
      // 3 → 4: its picture as an HCS-1 file.
      if (row.publishStep < 4) {
        const picture = (settings().picture as PictureChoice | undefined) ?? { kind: "face", roll: 0 };
        const file =
          picture.kind === "upload"
            ? { bytes: Uint8Array.from(Buffer.from(picture.base64, "base64")), mime: picture.mime }
            : {
                bytes: new TextEncoder().encode(agentFaceSvg(row.name, { roll: picture.roll })),
                mime: "image/svg+xml",
              };
        const written = await writeHcs1(client, key, file.bytes, file.mime);
        await this.step(
          row.id,
          4,
          { pictureTopicId: written.topicId },
          { pictureMessages: written.messages },
        );
        await reload();
      }
      // 4 → 5: the HCS-14 UAID and the HCS-11 profile, itself an HCS-1 file.
      if (row.publishStep < 5) {
        const uaid = agentUaid(this.network, accountId, row.name);
        const profile = agentProfile({
          name: row.name,
          bio: String(settings().bio ?? ""),
          uaid,
          pictureHrl: `hcs://1/${row.pictureTopicId}`,
          decisionTopicId: row.decisionTopicId as EntityId,
          kind: row.kind,
          owner: row.ownerAccount as EntityId,
          appUrl: `${this.appUrl}/agents/${row.id}`,
        });
        const written = await writeHcs1(client, key, profile, "application/json");
        await this.step(row.id, 5, { profileTopicId: written.topicId, uaid });
        await reload();
      }
      // 5 → 6: the account memo points at the profile (HCS-11); the agent's key alone meets the 1-of-2.
      if (row.publishStep < 6) {
        const receipt = await (
          await new AccountUpdateTransaction()
            .setAccountId(accountId)
            .setAccountMemo(`hcs-11:hcs://1/${row.profileTopicId}`)
            .execute(client)
        ).getReceipt(client);
        if (receipt.status.toString() !== "SUCCESS")
          throw new Error(`AccountUpdate: ${receipt.status.toString()}`);
        await this.step(row.id, 6, {});
        await reload();
      }
      // 6 → 7: ERC-8004 on testnet, from its own account (its wallet is the registered owner).
      if (row.publishStep < 7) {
        const registry = ERC8004_IDENTITY[this.network];
        let erc8004Id: string | null = null;
        if (registry) {
          const contract = await contractIdOf(this.network, registry as Hex);
          if (!contract) throw new Error("ERC-8004 registry not found on the mirror");
          const data = encodeFunctionData({
            abi: erc8004IdentityAbi,
            functionName: "register",
            args: [`${this.appUrl}/api/agents/${row.id}/erc8004`],
          });
          const response = await new ContractExecuteTransaction()
            .setContractId(ContractId.fromString(contract))
            .setGas(REGISTER_GAS)
            .setFunctionParameters(hexToBytes(data))
            .execute(client);
          const record = await response.getRecordQuery().execute(client);
          for (const log of record.contractFunctionResult?.logs ?? []) {
            try {
              const [first, ...rest] = log.topics.map((t) => bytesToHex(t));
              if (!first) continue;
              const decoded = decodeEventLog({
                abi: erc8004IdentityAbi,
                data: bytesToHex(log.data),
                topics: [first, ...rest],
              });
              if (decoded.eventName === "Registered") erc8004Id = decoded.args.agentId.toString();
              if (decoded.eventName === "Transfer" && !erc8004Id) erc8004Id = decoded.args.tokenId.toString();
            } catch {
              // another contract's log
            }
          }
          await this.note(row.id, { erc8004Tx: response.transactionId.toString() });
        }
        await this.step(row.id, 7, { erc8004Id });
        await reload();
      }
    } finally {
      client.close();
    }
    // 7: waiting for the owner's AgentPolicy.set; `PolicyWatch` makes it active.
  }
}

/** The owner's float top-up, the House's own agents and Delete need the agent's key only through here. */
export function agentKeyOf(row: Pick<AgentRow, "id" | "keyCiphertext" | "keyNonce">): PrivateKey {
  if (!row.keyCiphertext || !row.keyNonce) throw new Error("no sealed key");
  return keyFromRaw(openKey(row.id, { ciphertext: row.keyCiphertext, nonce: row.keyNonce }));
}
