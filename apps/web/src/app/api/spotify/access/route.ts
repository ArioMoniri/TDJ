import { NextResponse } from "next/server";
import { requestOrigin } from "@/lib/server/cookies";
import { hostedEnabled, sessionState } from "@/lib/server/spotify";
export const dynamic = "force-dynamic";

/**
 * The short-lived access token of the hosted Spotify session for the Web Playback SDK's `getOAuthToken` callback
 * (round7-booth.md §8.2): the same `{ access, expires }` that `/me` returns, without the profile round trip. The
 * refresh token never leaves the sealed cookie; a refresh on the way out re-seals it.
 */
export async function GET(req: Request) {
  if (!(await hostedEnabled()))
    return NextResponse.json({ error: "Hosted Spotify login is not enabled" }, { status: 404 });
  const origin = await requestOrigin(req);
  const s = await sessionState(req, origin);
  // 2026-12: Spotify's token endpoint could not be reached: not a 401 (the Booth keeps the token it holds)
  if (s === "unreachable")
    return NextResponse.json(
      { error: "Spotify could not be reached" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  if (s === "none") return NextResponse.json({ error: "Not logged in with Spotify" }, { status: 401 });
  const res = NextResponse.json(
    { access: s.session.access, expires: s.session.expires },
    { headers: { "cache-control": "no-store" } },
  );
  if (s.setCookie) res.headers.append("set-cookie", s.setCookie);
  return res;
}
