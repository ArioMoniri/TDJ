import { ApiError, api } from "@/lib/providerApi";
import { verifyYoutube, type YoutubeCheck, type YtCall, type YtExpected, ytRetry } from "@/lib/youtubeVerify";

/**
 * The YouTube Data API with a DJ's own Google token: playlists built batch by batch, read back and put right
 * (lib/youtubeVerify.ts). Shared by the server's routes (/api/google/youtube, lib/server/google.ts) and the apps,
 * which call it with the DJ's own Google client from the device (lib/connections/ownYoutube.ts).
 */
const API = () => (process.env.GOOGLE_API_URL ?? "https://www.googleapis.com").replace(/\/$/, "");
const google = <T>(access: string, path: string, init: RequestInit = {}) =>
  api<T>(access, `${API()}${path}`, init);

export const isQuotaError = (e: unknown) =>
  e instanceof ApiError &&
  e.status === 403 &&
  /quotaExceeded|dailyLimitExceeded|rateLimitExceeded|quota/i.test(e.body || e.message);

/** How long one YouTube request may keep searching; the rest of the batch comes back as `skipped` with `timeout`. */
export const YOUTUBE_BUDGET_MS = 20_000;
export const youtubeUrl = (id: string) => `https://www.youtube.com/playlist?list=${id}`;

/** An empty playlist (50 quota units); the items are added batch by batch with `addYoutubeItems`. */
export async function createYoutubePlaylist(
  access: string,
  p: { name: string; description: string; isPublic: boolean },
): Promise<{ id: string; url: string }> {
  const pl = await google<{ id: string }>(access, "/youtube/v3/playlists?part=snippet,status", {
    method: "POST",
    body: JSON.stringify({
      snippet: { title: p.name, description: p.description },
      status: { privacyStatus: p.isPublic ? "public" : "private" },
    }),
  });
  return { id: pl.id, url: youtubeUrl(pl.id) };
}

export interface YoutubeAddResult {
  added: number;
  /** what went in, by the query's place in this batch (the Export sheet checks the playlist against it) */
  videos: Array<{ at: number; videoId: string }>;
  /** searched, nothing found */
  missing: string[];
  /** not searched: the quota ran out (`quota`) or the time budget did (`timeout`) */
  skipped: string[];
  quota: boolean;
  timeout: boolean;
}
/**
 * YouTube: one search (100/day/project) + one playlistItems insert (50 units) per track. The daily quota is
 * shared by every TDJ user, so the loop stops at the first quota error and reports what was left out (`skipped`)
 * separately from what was not found (`missing`). It also stops at `deadline` so a request never outlives the
 * function; the Export sheet sends the next batch.
 */
export async function addYoutubeItems(
  access: string,
  playlistId: string,
  queries: string[],
  o: { deadline?: number } = {},
): Promise<YoutubeAddResult> {
  const deadline = o.deadline ?? Date.now() + YOUTUBE_BUDGET_MS;
  // a short rate error (403 rateLimitExceeded, 429) is waited out with backoff, never counted as "not found";
  // the daily quota is not retried here: it ends the batch (`quota`)
  const yt = ytRetry(youtubeCall(access), { maxRetries: 3, retryQuota: false });
  const videos: Array<{ at: number; videoId: string }> = [];
  let added = 0;
  let quota = false;
  let timeout = false;
  const missing: string[] = [];
  const skipped: string[] = [];
  for (const [at, q] of queries.entries()) {
    if (!quota && !timeout && Date.now() >= deadline) timeout = true;
    if (quota || timeout) {
      skipped.push(q);
      continue;
    }
    try {
      const s = await yt<{ items?: Array<{ id?: { videoId?: string } }> }>(
        "GET",
        `/youtube/v3/search?${new URLSearchParams({ part: "snippet", type: "video", maxResults: "1", q })}`,
      );
      const videoId = s.items?.[0]?.id?.videoId;
      if (!videoId) {
        missing.push(q);
        continue;
      }
      // one insert after the other, in running order
      await yt("POST", "/youtube/v3/playlistItems?part=snippet", {
        snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } },
      });
      videos.push({ at, videoId });
      added++;
    } catch (e) {
      if (isQuotaError(e)) {
        quota = true;
        skipped.push(q);
      } else if (e instanceof ApiError && e.status !== 401) missing.push(q);
      else throw e;
    }
  }
  return { added, videos, missing, skipped, quota, timeout };
}

/** The YouTube Data API with the DJ's own Google token, as lib/youtubeVerify.ts calls it. */
export const youtubeCall =
  (access: string): YtCall =>
  <T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown) =>
    google<T>(access, path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

/**
 * 2026-11 (the exported playlists' sync): the rows the playlist does not know a video for yet (a song swapped in)
 * are searched (100 units each, stopping at the first quota error), then the playlist is put right in place by the
 * verify (moves, inserts, removals: lib/youtubeVerify.ts). Rows still without a video are left out.
 */
export async function syncYoutube(
  access: string,
  playlistId: string,
  rows: Array<{ videoId: string; query: string }>,
  region?: string,
  o: { deadline?: number } = {},
): Promise<YoutubeCheck & { searched: number }> {
  const deadline = o.deadline ?? Date.now() + YOUTUBE_BUDGET_MS;
  const yt = ytRetry(youtubeCall(access), { maxRetries: 3, retryQuota: false });
  let searched = 0;
  let quota = false;
  const resolved: Array<{ videoId: string; query: string }> = [];
  for (const r of rows) {
    if (r.videoId) {
      resolved.push(r);
      continue;
    }
    if (quota || Date.now() >= deadline || !r.query) continue;
    try {
      const s = await yt<{ items?: Array<{ id?: { videoId?: string } }> }>(
        "GET",
        `/youtube/v3/search?${new URLSearchParams({ part: "snippet", type: "video", maxResults: "1", q: r.query })}`,
      );
      searched++;
      const videoId = s.items?.[0]?.id?.videoId;
      if (videoId) resolved.push({ videoId, query: r.query });
    } catch (e) {
      if (isQuotaError(e)) quota = true;
      else if (!(e instanceof ApiError) || e.status === 401) throw e;
    }
  }
  const check = await checkYoutube(access, playlistId, resolved, region);
  return { ...check, searched, ...(quota ? { quota: true } : {}) };
}

/** Reads the playlist back with the DJ's token and puts it right (lib/youtubeVerify.ts). */
export function checkYoutube(
  access: string,
  playlistId: string,
  expected: YtExpected[],
  region?: string,
): Promise<YoutubeCheck> {
  return verifyYoutube(youtubeCall(access), playlistId, expected, { region });
}

/** The whole set in one request (older callers): the playlist, then as many items as the time budget allows. */
export async function youtubePlaylist(
  access: string,
  p: { name: string; description: string; isPublic: boolean; queries: string[] },
): Promise<{ id: string; url: string } & YoutubeAddResult> {
  const deadline = Date.now() + YOUTUBE_BUDGET_MS;
  const pl = await createYoutubePlaylist(access, p);
  return { ...pl, ...(await addYoutubeItems(access, pl.id, p.queries, { deadline })) };
}
