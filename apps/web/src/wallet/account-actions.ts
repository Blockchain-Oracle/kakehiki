/**
 * What the account panel does with an account: let it hold USDC, set or revoke the Kakehiki vault's spending limit,
 * send, move the test account's funds to a wallet, and ask for the day's test funds. Each is prepared on the account's
 * own signing path (`sign.ts`) and sent through the shared flow (`src/flow/run.ts`), which writes it down first.
 */
import {
  currentDeployment,
  type EntityId,
  entityIdToEvmAddress,
  HBAR_DECIMALS,
  MIN_FEE_HBAR,
  NETWORK_CONFIG,
  type Network,
} from "@kakehiki/core";
import { type Abi, encodeFunctionData, erc20Abi } from "viem";
import type { ActiveAccount } from "./active-account";
import type { AccountSnapshot } from "./mirror";
import { readUsdcAllowance } from "./mirror";
import { type Prepared, prepareEvm, prepareNative } from "./sign";
import type { TopUpAnswer } from "./test-account-api";

/**
 * Gas for associate and approve through the token's EVM facade: they cost about 770k gas (approve estimated live on
 * 5 Dec at 770,656), more than the relay's estimate leaves room for. Hedera charges at least 80% of the limit.
 */
const HTS_GAS = BigInt(1_000_000);
const TEN = BigInt(10);
/** HBAR the test account keeps when it moves its funds, for the transfer's own fee. */
const KEEP_TINYBARS = TEN ** BigInt(HBAR_DECIMALS - 1);

/** HIP-719: an account associates a token by calling `associate()` on the token's own address. */
const ASSOCIATE_ABI = [
  {
    type: "function",
    name: "associate",
    inputs: [],
    outputs: [{ type: "int64" }],
    stateMutability: "nonpayable",
  },
] as const satisfies Abi;

export interface Signer {
  account: ActiveAccount;
  network: Network;
  /** Signs Hedera transactions (the test key, or HashPack/Kabila's Hedera side); otherwise EVM calls through wagmi. */
  native: boolean;
}

/** The Kakehiki vault: the contract that holds USDC and spends it for your calls; null before it's deployed. */
export function vault(network: Network): { id: EntityId; address: `0x${string}` } | null {
  const deployment = currentDeployment(network);
  return deployment ? deployment.contracts.HouseVault : null;
}

/** "Allow USDC": the account can hold USDC from now on (the first signature also activates a new account). */
export function allowUsdc(signer: Signer): Promise<Prepared> {
  return allowToken(signer, "USDC");
}

/** The account can hold this token from now on: a Hedera association, or HIP-719 `associate()` from an EVM wallet. */
export function allowToken({ account, network, native }: Signer, token: "USDC" | "WHBAR"): Promise<Prepared> {
  const usdc = token === "USDC" ? NETWORK_CONFIG[network].usdc : NETWORK_CONFIG[network].whbar;
  if (native) {
    return prepareNative(account, network, (h) =>
      new h.TokenAssociateTransaction()
        .setAccountId(h.AccountId.fromString(account.accountId as string))
        .setTokenIds([h.TokenId.fromString(usdc)]),
    );
  }
  return prepareEvm(account, network, {
    to: entityIdToEvmAddress(usdc),
    data: encodeFunctionData({ abi: ASSOCIATE_ABI, functionName: "associate" }),
    gas: HTS_GAS,
  });
}

/** What the vault may still take from this account, in USDC base units. */
export async function readSpendingLimit(network: Network, owner: EntityId): Promise<bigint> {
  const spender = vault(network);
  return spender ? readUsdcAllowance(network, owner, spender.id) : BigInt(0);
}

/** Sets the vault's spending limit to `units` (0 revokes). */
export function setSpendingLimit(
  { account, network, native }: Signer,
  units: bigint,
  /** The contract the limit is for: the vault, a DeFi job's contract, Morpho or the guardian. */
  to: { id: EntityId; address: `0x${string}` } | null = vault(network),
  /** The token it lets the contract take: USDC, or WHBAR for collateral. */
  token: "USDC" | "WHBAR" = "USDC",
): Promise<Prepared> {
  const spender = to;
  if (!spender) throw new Error("Kakehiki isn't live on this network yet");
  const usdc = token === "WHBAR" ? NETWORK_CONFIG[network].whbar : NETWORK_CONFIG[network].usdc;
  if (native) {
    return prepareNative(account, network, (h) =>
      new h.AccountAllowanceApproveTransaction().approveTokenAllowance(
        h.TokenId.fromString(usdc),
        h.AccountId.fromString(account.accountId as string),
        h.ContractId.fromString(spender.id),
        Number(units),
      ),
    );
  }
  return prepareEvm(account, network, {
    to: entityIdToEvmAddress(usdc),
    data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender.address, units] }),
    gas: HTS_GAS,
  });
}

export type SendToken = "HBAR" | "USDC" | "WHBAR";

/** The HTS token behind a send token; null for HBAR itself. */
function tokenOf(network: Network, token: SendToken): EntityId | null {
  if (token === "USDC") return NETWORK_CONFIG[network].usdc;
  if (token === "WHBAR") return NETWORK_CONFIG[network].whbar;
  return null;
}

/** Whether an account can receive this token now: HBAR always; a token when associated or a free slot takes it. */
export function canReceive(account: AccountSnapshot, token: SendToken): boolean {
  if (token === "HBAR") return true;
  const held = token === "USDC" ? account.usdc : account.whbar;
  return held !== null || account.autoAssociations !== 0;
}

/** The most the test account can send: HBAR net of a fee reserve, USDC whole. */
export function maxSendable(snapshot: AccountSnapshot, token: SendToken): bigint {
  if (token === "USDC") return snapshot.usdc ?? BigInt(0);
  if (token === "WHBAR") return snapshot.whbar ?? BigInt(0);
  const reserve = KEEP_TINYBARS;
  return snapshot.tinybars > reserve ? snapshot.tinybars - reserve : BigInt(0);
}

/** HBAR on Hedera's EVM side counts in weibars: 10^10 to the tinybar. */
const WEIBARS_PER_TINYBAR = TEN ** BigInt(10);

/**
 * Send HBAR, USDC or WHBAR to an account (`0.0.x`) or EVM address, signed by the account's own path: a native
 * transfer for the test key and HashPack or Kabila's Hedera side; through wagmi otherwise, as an HBAR value transfer
 * or the token's ERC-20 `transfer`. An EVM address with no account yet gets one from the HBAR that arrives. On the
 * EVM path a `0.0.x` is sent to its own EVM address when the mirror node gives one (`toEvm`): Hedera refuses a value
 * transfer to the long-zero form of an account that has an EVM alias (`INVALID_ALIAS_KEY`, seen live on 5 Dec).
 */
export function sendFunds(
  { account, network, native }: Signer,
  to: string,
  token: SendToken,
  units: bigint,
  toEvm: string | null = null,
): Promise<Prepared> {
  const tokenId = tokenOf(network, token);
  if (native) {
    const from = account.accountId as string;
    return prepareNative(account, network, (h) => {
      const destination = to.startsWith("0x")
        ? h.AccountId.fromEvmAddress(0, 0, to)
        : h.AccountId.fromString(to);
      const tx = new h.TransferTransaction();
      if (!tokenId) {
        const amount = h.Hbar.fromTinybars(units.toString());
        return tx.addHbarTransfer(from, amount.negated()).addHbarTransfer(destination, amount);
      }
      return tx
        .addTokenTransfer(tokenId, from, -Number(units))
        .addTokenTransfer(tokenId, destination, Number(units));
    });
  }
  const recipient = (
    to.startsWith("0x") ? to : (toEvm ?? entityIdToEvmAddress(to as EntityId))
  ) as `0x${string}`;
  if (!tokenId) return prepareEvm(account, network, { to: recipient, value: units * WEIBARS_PER_TINYBAR });
  // No fixed gas here: Hedera charges at least 80% of the limit, and a transfer needs about 39k gas (estimated live
  // on 5 Dec), not the ~770k that associate and approve do. viem estimates it through the relay.
  return prepareEvm(account, network, {
    to: entityIdToEvmAddress(tokenId),
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, units] }),
  });
}

/**
 * Keep my work: the test account's HBAR (less the fee), USDC and WHBAR go to the wallet in one transfer. A token moves
 * only when the wallet can take it (associated, or free token slots); otherwise it stays and the caller says so.
 */
export async function moveTestFunds(
  signer: Signer,
  from: AccountSnapshot,
  to: AccountSnapshot,
): Promise<{ prepared: Prepared; usdcMoved: boolean }> {
  const hbar = maxSendable(from, "HBAR");
  const moves = (["USDC", "WHBAR"] as const)
    .map((token) => ({
      token,
      tokenId: tokenOf(signer.network, token) as EntityId,
      units: maxSendable(from, token),
    }))
    .filter((move) => move.units > BigInt(0) && canReceive(to, move.token));
  const usdcMoved = moves.some((move) => move.token === "USDC");
  const prepared = await prepareNative(signer.account, signer.network, (h) => {
    const amount = h.Hbar.fromTinybars(hbar.toString());
    const tx = new h.TransferTransaction()
      .addHbarTransfer(from.accountId, amount.negated())
      .addHbarTransfer(to.accountId, amount);
    for (const move of moves) {
      tx.addTokenTransfer(move.tokenId, from.accountId, -Number(move.units)).addTokenTransfer(
        move.tokenId,
        to.accountId,
        Number(move.units),
      );
    }
    return tx;
  });
  return { prepared, usdcMoved };
}

/** At least this much HBAR is needed for network fees (`no-hbar-fees`). */
export const MIN_FEE_TINYBARS = BigInt(MIN_FEE_HBAR) * TEN ** BigInt(HBAR_DECIMALS);

async function topUpApi(init?: RequestInit, query = ""): Promise<TopUpAnswer> {
  const response = await fetch(`/api/test-account/top-up${query}`, {
    ...init,
    headers: { "content-type": "application/json" },
  });
  const body = (await response.json().catch(() => null)) as TopUpAnswer | null;
  if (!body) throw new Error(`Kakehiki's server answered ${response.status}`);
  return body;
}

/** When this test account can next get test funds; null means now. */
export async function nextTopUp(accountId: EntityId): Promise<{ nextAt: Date | null; open: boolean }> {
  const answer = await topUpApi(undefined, `?accountId=${accountId}`);
  return { nextAt: answer.nextAt ? new Date(answer.nextAt) : null, open: answer.open };
}

/** Asks for the day's test funds and waits for the funder to send them. */
export async function getTestFunds(accountId: EntityId): Promise<TopUpAnswer> {
  let answer = await topUpApi({ method: "POST", body: JSON.stringify({ accountId }) });
  const id = answer.topUp?.id;
  if (!id) return answer;
  const deadline = Date.now() + 60_000;
  while (answer.topUp?.state === "requested" && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    answer = await topUpApi(undefined, `?id=${id}`);
  }
  return answer;
}
