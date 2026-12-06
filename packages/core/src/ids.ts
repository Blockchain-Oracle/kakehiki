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

/** The entity id behind a long-zero EVM address (a token or contract's own address), or null for any other address. */
export function evmAddressToEntityId(address: `0x${string}`): EntityId | null {
  const hex = address.slice(2).toLowerCase();
  if (hex.length !== 40 || !/^0{24}[0-9a-f]{16}$/.test(hex)) return null;
  return `0.0.${Number.parseInt(hex.slice(24), 16)}` as EntityId;
}
