import { type EntityId, evmAddressToEntityId, type Network } from "@kakehiki/core";
import { mirrorGet } from "@kakehiki/hedera";
import { z } from "zod";
import { positionNft } from "./saucer";

const nftsSchema = z.object({
  nfts: z.array(z.object({ serial_number: z.number().int(), deleted: z.boolean() })),
  links: z.object({ next: z.string().nullable() }),
});

/**
 * The SaucerSwap position NFTs the House holds, by serial, from the mirror node: its position after each range
 * move is a new NFT, and the emptied ones stay with it.
 */
export async function houseNftSerials(network: Network, account: EntityId): Promise<bigint[]> {
  const token = evmAddressToEntityId(await positionNft(network));
  if (!token) throw new Error("The position manager's NFT isn't a Hedera token address");
  const page = await mirrorGet(network, `/accounts/${account}/nfts?token.id=${token}&limit=100`, nftsSchema);
  return (page?.nfts ?? []).filter((n) => !n.deleted).map((n) => BigInt(n.serial_number));
}
