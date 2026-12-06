/**
 * Points the deployed market at its House agent, from the owner's key:
 *   RoundBook.setHouse(house)            who may set σ, the half step and the tilt
 *   HouseVault.setRoles(guardian, house) who receives the settlement fee; the guardian stays as it is
 * Each call is skipped when already set and checked on chain after. The key is never printed.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm run set-house --network testnet --house 0x…
 */
import { parseArgs } from "node:util";
import { houseVaultAbi, NETWORKS, roundBookAbi } from "@kakehiki/core";
import { PRIORITY, publicClient } from "@kakehiki/hedera";
import { getAddress, isAddressEqual } from "viem";
import { z } from "zod";
import { ownerOf, report } from "./owner";

const { values } = parseArgs({ options: { network: { type: "string" }, house: { type: "string" } } });
const network = z.enum(NETWORKS).parse(values.network);
const house = getAddress(
  z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/)
    .parse(values.house),
);
const { owner, deployment } = ownerOf(network);
const client = publicClient(network);
const book = { address: deployment.contracts.RoundBook.address, abi: roundBookAbi } as const;
const vault = { address: deployment.contracts.HouseVault.address, abi: houseVaultAbi } as const;

if (isAddressEqual(await client.readContract({ ...book, functionName: "house" }), house)) {
  console.log(`RoundBook.house is already ${house}`);
} else {
  report(
    "RoundBook.setHouse",
    await owner.send({ ...book, functionName: "setHouse", args: [house] }, PRIORITY.admin),
  );
}

const guardian = await client.readContract({ ...vault, functionName: "guardian" });
if (isAddressEqual(await client.readContract({ ...vault, functionName: "house" }), house)) {
  console.log(`HouseVault.house is already ${house}`);
} else {
  report(
    "HouseVault.setRoles",
    await owner.send({ ...vault, functionName: "setRoles", args: [guardian, house] }, PRIORITY.admin),
  );
}

const [bookHouse, vaultHouse, vaultGuardian] = await Promise.all([
  client.readContract({ ...book, functionName: "house" }),
  client.readContract({ ...vault, functionName: "house" }),
  client.readContract({ ...vault, functionName: "guardian" }),
]);
if (
  !isAddressEqual(bookHouse, house) ||
  !isAddressEqual(vaultHouse, house) ||
  !isAddressEqual(vaultGuardian, guardian)
) {
  throw new Error(
    `On chain now: book house ${bookHouse}, vault house ${vaultHouse}, guardian ${vaultGuardian}`,
  );
}
console.log(`${deployment.version} on ${network}: House ${house}, guardian ${guardian}`);
