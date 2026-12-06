/**
 * What an owner signs for a treasury, on their wallet's own path (`wallet/sign.ts`): creating it (`AccountCreate`),
 * proposing a move (`ScheduleCreate`), approving one (`ScheduleSign`, or `signSchedule()` from an EVM wallet by
 * HIP-755) and cancelling one (`ScheduleDelete`). Creating and proposing are Hedera transactions only.
 */
import {
  type CancelBy,
  type EntityId,
  entityIdToEvmAddress,
  type ProposalMove,
  type TreasuryOwner,
} from "@kakehiki/core";
import {
  ownerPublicKey,
  proposalTx,
  SIGN_SCHEDULE_DATA,
  SIGN_SCHEDULE_GAS,
  scheduledMoveTx,
  treasuryCreateTx,
} from "@kakehiki/hedera/treasury-moves";
import { estimateGas } from "wagmi/actions";
import type { Signer } from "@/wallet/account-actions";
import { type Prepared, prepareEvm, prepareNative } from "@/wallet/sign";
import { wagmiConfig } from "@/wallet/wagmi-config";

const CHAIN_ID = { testnet: 296, mainnet: 295 } as const;

export function prepareCreateTreasury(
  signer: Signer,
  input: { owners: TreasuryOwner[]; threshold: number; name: string; initialTinybars: bigint },
): Promise<Prepared> {
  return prepareNative(signer.account, signer.network, (hiero) => treasuryCreateTx(hiero, input));
}

export function preparePropose(
  signer: Signer,
  input: {
    treasury: EntityId;
    move: Exclude<ProposalMove, { kind: "unknown" }>;
    /** Every owner the move may name: the current ones and, for an owner change, the new ones. */
    owners: TreasuryOwner[];
    proposer: TreasuryOwner;
    cancelBy: CancelBy;
    expiresAtS: number;
    memo: string;
  },
): Promise<Prepared> {
  const { network } = signer;
  return prepareNative(signer.account, network, (hiero) => {
    const holder = input.cancelBy === "app" ? null : input.owners.find((o) => o.accountId === input.cancelBy);
    return proposalTx(hiero, {
      network,
      treasury: input.treasury,
      inner: scheduledMoveTx(hiero, network, input.treasury, input.move, input.owners),
      proposerKey: ownerPublicKey(hiero, input.proposer),
      cancelKey: holder ? ownerPublicKey(hiero, holder) : "app",
      expiresAtS: input.expiresAtS,
      memo: input.memo,
    });
  });
}

/** An owner's approval: `ScheduleSign` where the wallet signs Hedera transactions, HIP-755 from an EVM wallet. */
export async function prepareApprove(signer: Signer, scheduleId: EntityId): Promise<Prepared> {
  if (signer.native) {
    return prepareNative(signer.account, signer.network, (hiero) =>
      new hiero.ScheduleSignTransaction().setScheduleId(scheduleId),
    );
  }
  const to = entityIdToEvmAddress(scheduleId);
  let gas = SIGN_SCHEDULE_GAS;
  const from = signer.account.evmAddress;
  if (from) {
    try {
      const estimate = await estimateGas(wagmiConfig(), {
        account: from,
        to,
        data: SIGN_SCHEDULE_DATA,
        chainId: CHAIN_ID[signer.network],
      } as never);
      gas = Math.ceil(Number(estimate) * 1.3);
    } catch {
      // The relay can't simulate it from here: the measured amount, with room.
    }
  }
  return prepareEvm(signer.account, signer.network, { to, data: SIGN_SCHEDULE_DATA, gas: BigInt(gas) });
}

/** The proposer or the cancel holder deletes a waiting proposal (HashPack refuses `ScheduleDelete`; Kabila signs). */
export function prepareCancel(signer: Signer, scheduleId: EntityId): Promise<Prepared> {
  return prepareNative(signer.account, signer.network, (hiero) =>
    new hiero.ScheduleDeleteTransaction().setScheduleId(scheduleId),
  );
}
