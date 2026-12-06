import type { Network } from "@kakehiki/core";
import { hexToBytes } from "viem";
import type { ActiveAccount } from "@/wallet/active-account";
import { type Prepared, prepareEvm, prepareNative } from "@/wallet/sign";
import { contractOf, type Target } from "./call-core";

/** The ticket's call helpers (`./call-core`), and signing on the account's own path. */
export * from "./call-core";

/** Signs and sends a call to RoundBook (or the vault) on the account's own path. */
export function prepareBookCall(
  signer: { account: ActiveAccount; network: Network; native: boolean },
  data: `0x${string}`,
  gas: bigint,
  target: Target = "RoundBook",
): Promise<Prepared> {
  const contract = contractOf(signer.network, target);
  if (!contract) throw new Error("Kakehiki isn't live on this network yet");
  if (signer.native) {
    return prepareNative(signer.account, signer.network, (h) =>
      new h.ContractExecuteTransaction()
        .setContractId(h.ContractId.fromString(contract.id))
        .setGas(Number(gas))
        .setFunctionParameters(hexToBytes(data)),
    );
  }
  return prepareEvm(signer.account, signer.network, { to: contract.address, data, gas });
}
