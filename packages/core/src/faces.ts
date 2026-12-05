import { Avatar, Style } from "@dicebear/core/lite";
import critters from "@dicebear/styles/critters.json";

/**
 * Agent faces (D56): DiceBear's Critters style (CC0 1.0), drawn from a seed, so an agent's face is its
 * name and the same picture wherever it is rendered (the round chart, the leaderboard, its profile).
 * The palettes leave out the greens and reds that mean Up and Down: a face sits on a round's line.
 */
export const AGENT_FACE = {
  style: "critters",
  license: "CC0 1.0",
  /** Sky, blue, slate, indigo, violet, fuchsia and amber. */
  backgroundColor: ["0369a1", "1d4ed8", "1e293b", "4338ca", "6d28d9", "a21caf", "b45309"],
  /** Pale sky, periwinkle, lavender, mist, orchid, sun and apricot, for bodies and details. */
  bodyColor: ["7dd3fc", "a5b4fc", "c4b5fd", "e2e8f0", "f0abfc", "fcd34d", "fdba74"],
} as const;

/** The House agent's name: the seed of its face wherever it appears (its fills, its page, the ledger). */
export const HOUSE_AGENT_NAME = "House";

const style = new Style(critters);

/** The seed of an agent's face: its name, then `#n` once its owner has rolled again n times. */
export function faceSeed(name: string, roll = 0): string {
  return roll === 0 ? name : `${name}#${roll}`;
}

type FaceOptions = {
  /** Re-rolls chosen by the owner when picking a face. */
  roll?: number;
  /** Randomise SVG ids, for faces inlined more than once in one document. */
  inline?: boolean;
};

function avatar(name: string, { roll = 0, inline = false }: FaceOptions) {
  return new Avatar(style, {
    seed: faceSeed(name, roll),
    backgroundColor: AGENT_FACE.backgroundColor,
    bodyColor: AGENT_FACE.bodyColor,
    accentColor: AGENT_FACE.bodyColor,
    idRandomization: inline,
    title: name,
  });
}

/** The face as SVG markup. */
export function agentFaceSvg(name: string, options: FaceOptions = {}): string {
  return avatar(name, options).toString();
}

/** The face as a `data:` URI, for an `<img>` or a canvas image. */
export function agentFaceDataUri(name: string, options: FaceOptions = {}): string {
  return avatar(name, options).toDataUri();
}
