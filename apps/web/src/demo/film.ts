/**
 * What /demo plays: the narrated demo on YouTube. The link is DEMO_VIDEO in the server's environment, else
 * `FILM.youtube`; until either names a video anyone can embed, /demo shows the cover in the player's place.
 * Chapters are where each part starts on the film's timeline, in whole seconds (YouTube's `start` takes no fractions).
 */
export type Chapter = { at: number; title: string };

export const FILM: { youtube: string; length: string; chapters: Chapter[] } = {
  youtube: "",
  length: "",
  chapters: [],
};

/** A YouTube watch, share, embed or Shorts link, or a bare id → the id; null for anything else. */
export function youtubeId(v: string | undefined | null): string | null {
  if (!v) return null;
  const m = v.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m?.[1] ?? (/^[\w-]{11}$/.test(v.trim()) ? v.trim() : null);
}

/** Through YouTube's no-cookie player, so nothing is stored until Play; `start` jumps there and plays. */
export const embedUrl = (id: string, start: number | null) =>
  `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1${start === null ? "" : `&start=${start}&autoplay=1`}`;

export const watchUrl = (id: string) => `https://youtu.be/${id}`;

/** YouTube's oEmbed answers 200 only for a video anyone with the link can play in an embed. */
export const oembedUrl = (id: string) =>
  `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;

/** 65 → "1:05". */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
