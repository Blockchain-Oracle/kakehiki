/**
 * Takes the owner's free capital out of a House vault: `HouseVault.withdraw(to, amount)` (owner only), which pays
 * only what no open round, pending request or debt needs. Used to move the seed when a new version replaces an old
 * one, and to retire a vault. Defaults to the current version and to all of its free capital, paid to the owner;
 * checks the vault's cash and the recipient's balance on chain after. The key is never printed.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm run withdraw-vault --network testnet --version v1            # all free capital, to the owner
 *   pnpm run withdraw-vault --network testnet --usdc 5 --to 0x…
 */
import { parseArgs } from "node:util";
import { entityIdToEvmAddress, houseVaultAbi, NETWORK_CONFIG, NETWORKS, USDC_DECIMALS } from "@kakehiki/core";
import { PRIORITY, publicClient } from "@kakehiki/hedera";
import { erc20Abi, formatUnits, getAddress, parseUnits } from "viem";
import { z } from "zod";
import { ownerOf, report } from "./owner";

const { values } = parseArgs({
  options: {
    network: { type: "string" },
    version: { type: "string" },
    usdc: { type: "string" },
    to: { type: "string" },
  },
});
const network = z.enum(NETWORKS).parse(values.network);
const { owner, deployment } = ownerOf(network, values.version);
const to = values.to
  ? getAddress(
      z
        .string()
        .regex(/^0x[0-9a-fA-F]{40}$/)
        .parse(values.to),
    )
  : owner.address;
const client = publicClient(network);
const usdc = { address: entityIdToEvmAddress(NETWORK_CONFIG[network].usdc), abi: erc20Abi } as const;
const vault = { address: deployment.contracts.HouseVault.address, abi: houseVaultAbi } as const;
const usd = (v: bigint) => `${formatUnits(v, USDC_DECIMALS)} USDC`;

const [free, cashBefore, toBefore] = await Promise.all([
  client.readContract({ ...vault, functionName: "free" }),
  client.readContract({ ...vault, functionName: "cash" }),
  client.readContract({ ...usdc, functionName: "balanceOf", args: [to] }),
]);
const amount =
  values.usdc === undefined
    ? free
    : parseUnits(
        z
          .string()
          .regex(/^\d+(\.\d{1,6})?$/)
          .parse(values.usdc),
        USDC_DECIMALS,
      );
if (amount <= 0n) throw new Error(`${deployment.version} has ${usd(free)} free; nothing to withdraw`);
if (amount > free)
  throw new Error(`${deployment.version} has only ${usd(free)} free, less than ${usd(amount)}`);

report(
  `withdraw ${usd(amount)} from ${deployment.version} to ${to}`,
  await owner.send({ ...vault, functionName: "withdraw", args: [to, amount] }, PRIORITY.admin),
);

const [cash, principal, toAfter] = await Promise.all([
  client.readContract({ ...vault, functionName: "cash" }),
  client.readContract({ ...vault, functionName: "principal" }),
  client.readContract({ ...usdc, functionName: "balanceOf", args: [to] }),
]);
if (cash !== cashBefore - amount || toAfter !== toBefore + amount) {
  throw new Error(`On chain now: vault cash ${usd(cash)}, recipient ${usd(toAfter)}`);
}
console.log(
  `${deployment.version} on ${network}: cash ${usd(cash)}, principal ${usd(principal)}; ${to} holds ${usd(toAfter)}`,
);
