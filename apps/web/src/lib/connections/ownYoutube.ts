import { youtubeMyPlaylists, youtubePlaylistId, youtubeReadPlaylist } from "@/lib/playlistSources";
import { ApiError } from "@/lib/providerApi";
import {
  addYoutubeItems,
  checkYoutube,
  createYoutubePlaylist,
  isQuotaError,
  syncYoutube,
  YOUTUBE_BUDGET_MS,
  youtubeCall,
  youtubeUrl,
} from "@/lib/youtubeApi";
import { YOUTUBE_BATCH } from "@/lib/youtubePlan";

/**
 * 2026-12 — YouTube account features in the apps with the DJ's own Google client (Settings → Connections → Google;
 * lib/connections/ownOAuth.ts), on the device, with no TDJ server: a night's playlist on YouTube (batch by batch,
 * read back and put right), the exported playlists' sync, "Find a video" with the account, and "Import a playlist"
 * from YouTube. The page's `/api/google/youtube` and `/api/google/youtube/import` are answered here, in the same
 * shapes as the server's routes (app/api/google/youtube), so the Export sheet, the playlist sync and the import read
 * one answer either way.
 */

export const OWN_YOUTUBE_PATHS = ["/api/google/youtube", "/api/google/youtube/import"] as const;
export const isOwnYoutubePath = (path: string) => (OWN_YOUTUBE_PATHS as readonly string[]).includes(path);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** Google said the token lacks the YouTube permission: the DJ signs in again (Settings asks for it). */
const needsScope = (e: unknown) =>
  e instanceof ApiError &&
  e.status === 403 &&
  /insufficient|scope|PERMISSION_DENIED/i.test(e.body || e.message);

function failure(e: unknown): Response {
  if (needsScope(e))
    return json({ error: "needs_scope", scope: "youtube", login: "/settings#connections" }, 403);
  if (isQuotaError(e)) return json({ error: "quota" }, 429);
  if (e instanceof ApiError && e.status === 401) return json({ error: "Not connected with Google" }, 401);
  return json({ error: (e as Error)?.message || "YouTube failed" }, 502);
}

const ID = /^[A-Za-z0-9_-]{1,120}$/;

/**
 * One of the YouTube routes, with `access` the DJ's own Google token (null: not signed in). `now` for tests.
 */
export async function ownYoutubeRoute(
  path: string,
  method: string,
  bodyText: string | null,
  access: string | null,
  now: () => number = Date.now,
): Promise<Response> {
  if (!access) return json({ error: "Not connected with Google", login: "/settings#connections" }, 401);
  const started = now();
  const yt = (() => {
    const call = youtubeCall(access);
    return <T>(p: string) => call<T>("GET", p);
  })();
  let body: Record<string, unknown> | null = null;
  if (bodyText) {
    try {
      body = JSON.parse(bodyText);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
  }
  try {
    if (path === "/api/google/youtube/import") {
      if (method === "GET") return json({ playlists: await youtubeMyPlaylists(yt) });
      const id = typeof body?.link === "string" ? youtubePlaylistId(body.link) : null;
      if (!id) return json({ error: "not_a_playlist" }, 400);
      return json(await youtubeReadPlaylist(yt, id));
    }
    if (path !== "/api/google/youtube" || method !== "POST" || !body)
      return json({ error: "Not found" }, 404);
    if (body.verify === true) {
      const playlistId =
        typeof body.playlistId === "string" && ID.test(body.playlistId) ? body.playlistId : null;
      const sync = body.sync === true;
      const expected = Array.isArray(body.expected)
        ? (body.expected as Array<{ videoId?: unknown; query?: unknown }>)
            .slice(0, 400)
            .filter(
              (x) =>
                (typeof x?.videoId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(x.videoId)) ||
                (sync && x?.videoId === "" && typeof x?.query === "string" && !!x.query.trim()),
            )
            .map((x) => ({ videoId: x.videoId as string, query: String(x.query ?? "").slice(0, 200) }))
        : null;
      if (!playlistId || !expected) return json({ error: "playlistId and expected required" }, 400);
      const region =
        typeof body.region === "string" && /^[A-Z]{2}$/.test(body.region) ? body.region : undefined;
      const check = sync
        ? await syncYoutube(access, playlistId, expected, region, { deadline: started + YOUTUBE_BUDGET_MS })
        : await checkYoutube(access, playlistId, expected, region);
      return json({ app: "youtube", id: playlistId, url: youtubeUrl(playlistId), check });
    }
    if (typeof body.search === "string") {
      const q = body.search.trim().slice(0, 200);
      if (!q) return json({ error: "search required" }, 400);
      const r = await yt<{
        items?: Array<{
          id?: { videoId?: string };
          snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } };
        }>;
      }>(
        `/youtube/v3/search?${new URLSearchParams({ part: "snippet", type: "video", maxResults: "5", videoEmbeddable: "true", q })}`,
      );
      const videos = (r.items ?? [])
        .filter((x) => typeof x.id?.videoId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(x.id.videoId))
        .map((x) => ({
          videoId: x.id!.videoId!,
          title: x.snippet?.title ?? "",
          channel: x.snippet?.channelTitle ?? "",
          thumb: x.snippet?.thumbnails?.medium?.url ?? null,
        }));
      return json({ videos });
    }
    const queries = Array.isArray(body.queries)
      ? (body.queries as unknown[]).filter((q): q is string => typeof q === "string" && !!q.trim())
      : null;
    if (!queries?.length) return json({ error: "queries required" }, 400);
    if (queries.length > YOUTUBE_BATCH)
      return json({ error: `at most ${YOUTUBE_BATCH} queries per request` }, 400);
    const playlistId =
      typeof body.playlistId === "string" && ID.test(body.playlistId) ? body.playlistId : null;
    const tandas = typeof body.tandas === "number" ? body.tandas : 0;
    const includeCortinas = body.includeCortinas !== false;
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 150) : "TDJ";
    const pl = playlistId
      ? { id: playlistId, url: youtubeUrl(playlistId) }
      : await createYoutubePlaylist(access, {
          name,
          description: `${tandas} tandas composed with TDJ, cortinas ${includeCortinas ? "included" : "excluded"}.`,
          isPublic: body.isPublic === true,
        });
    const r = await addYoutubeItems(
      access,
      pl.id,
      queries.map((q) => q.slice(0, 200)),
      { deadline: started + YOUTUBE_BUDGET_MS },
    );
    return json({ app: "youtube", ...pl, ...r, created: !playlistId });
  } catch (e) {
    return failure(e);
  }
}
