/** A Hedera entity id such as `0.0.456858`. */
export type EntityId = `${number}.${number}.${number}`;

/** The long-zero EVM address of a Hedera entity (shard and realm 0). */
export function entityIdToEvmAddress(id: EntityId): `0x${string}` {
  const [shard, realm, num] = id.split(".").map(Number);
  if (shard !== 0 || realm !== 0 || num === undefined || !Number.isSafeInteger(num)) {
    throw new Error(`Unsupported entity id ${id}`);
  }
  return `0x${num.toString(16).padStart(40, "0")}`;
}
