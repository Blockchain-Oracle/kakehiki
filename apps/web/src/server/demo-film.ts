import { cacheLife } from "next/cache";
import { FILM, oembedUrl, youtubeId } from "@/demo/film";

/** The film's YouTube id when it can play in an embed right now, else null (the player's place shows the cover). */
export async function readFilm(): Promise<string | null> {
  const id = youtubeId(process.env.DEMO_VIDEO || FILM.youtube);
  return id && (await filmPlayable(id)) ? id : null;
}

/**
 * Whether YouTube lets the film play in an embed, so /demo never shows its "Video unavailable" box. One answer is
 * reused for five minutes. When YouTube can't be asked (a timeout, a rate limit, no network) the answer says nothing
 * about the video, so the player stays. oEmbed: 401 private or embedding off, 403 forbidden, 404 removed, 400 not a video.
 */
async function filmPlayable(id: string): Promise<boolean> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3_600 });
  try {
    const res = await fetch(oembedUrl(id), { signal: AbortSignal.timeout(3_000) });
    return ![400, 401, 403, 404].includes(res.status);
  } catch {
    return true;
  }
}
