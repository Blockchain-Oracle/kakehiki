import { type Asset, type Cadence, evmAddressToEntityId, HOUSE_AGENT_NAME } from "@kakehiki/core";
import type { CallRow } from "@kakehiki/db";
import type { Clock } from "@/clock/clock";
import { MARKETS } from "@/copy/web";
import { formatUsdc } from "./format";

/** One call as the Window chart draws it: a face on the price at the second it entered, ringed in its side's colour. */
export interface ChartFace {
  key: string;
  /** When it entered; a call made before the round opened sits on the open mark. */
  ms: number;
  side: "up" | "down";
  /** The active account's own call: a pink ring around it. */
  you: boolean;
  /** An agent's face (the House's or another agent's); null for a person, drawn as their colour disc. */
  src: string | null;
  /** The person's disc seed (their address), as their avatar everywhere else. */
  seed: string;
  /** Who, which side, how much, when: the face's tooltip and its line for screen readers. */
  label: string;
}

/** An agent's face as an image the canvas can draw: its name, or its address until it has one (S03). */
export const faceSrc = (seed: string) => `/api/face?seed=${encodeURIComponent(seed)}`;

export function ownerName(owner: string): string {
  return evmAddressToEntityId(owner as `0x${string}`) ?? `${owner.slice(0, 6)}…${owner.slice(-4)}`;
}

/**
 * Who made a call, the same on the chart and in every list of calls: you, the House's own call (its face), an agent's
 * (its face, "Agent …"), or a person (their colour disc, their account).
 */
export function caller(
  call: Pick<CallRow, "owner" | "agent" | "ownerId" | "agentName" | "agentId">,
  house: string | null,
  mine: readonly string[],
): { you: boolean; who: string; src: string | null; href: string | null } {
  const you = mine.includes(call.owner);
  const byHouse = house !== null && (call.owner === house || call.agent === house);
  const who = you
    ? MARKETS.you
    : byHouse
      ? HOUSE_AGENT_NAME
      : call.agentName
        ? call.agentName
        : call.agent
          ? MARKETS.agentCall(ownerName(call.agent))
          : (call.ownerId ?? ownerName(call.owner));
  // A named agent shows its own picture (on Hedera) and opens its page; an unknown agent keeps its generated face.
  const src = byHouse
    ? faceSrc(HOUSE_AGENT_NAME)
    : call.agentId
      ? `/api/agents/${call.agentId}/picture`
      : call.agent
        ? faceSrc(call.agent)
        : null;
  const href = !byHouse && call.agentId ? `/agents/${call.agentId}` : null;
  return { you, who, src, href };
}

/**
 * The faces on one round: every call on it (people and agents on the same line), oldest first so the newest draws on
 * top. An agent's call shows the agent's face; the House's own calls show the House's; a person's shows their disc.
 */
export function faces(
  calls: readonly CallRow[],
  round: { asset: Asset; cadence: Cadence; startMs: number },
  house: string | null,
  mine: readonly string[],
  clock: Clock,
): ChartFace[] {
  return calls
    .filter((c) => c.asset === round.asset && c.cadence === round.cadence && c.startMs === round.startMs)
    .sort((a, b) => a.enteredAtMs - b.enteredAtMs)
    .map((c) => {
      const { you, who, src } = caller(c, house, mine);
      const side = c.side === "up" ? MARKETS.up : MARKETS.down;
      return {
        key: String(c.positionId),
        ms: c.enteredAtMs,
        side: c.side,
        you,
        src,
        seed: c.owner,
        label: `${who} · ${side} · ${formatUsdc(c.stake)} · ${clock.clock(c.enteredAtMs, true)}`,
      };
    });
}
