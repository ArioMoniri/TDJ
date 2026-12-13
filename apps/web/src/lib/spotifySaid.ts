/** Spotify's own words out of a failed call ("/v1/me: 403 {"error":{"message":"…"}}"), else the text as it came. */
export function spotifySaid(raw: string): string {
  const at = raw.indexOf("{");
  if (at >= 0) {
    try {
      const j = JSON.parse(raw.slice(at)) as {
        error?: { message?: string } | string;
        error_description?: string;
      };
      const m = typeof j.error === "string" ? (j.error_description ?? j.error) : j.error?.message;
      if (m) return m;
    } catch {}
  }
  return raw.replace(/^\S*: \d{3} /, "");
}
