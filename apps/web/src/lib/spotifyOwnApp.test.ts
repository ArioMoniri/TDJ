import { describe, expect, it } from "vitest";
import { cleanSpotifyClientId, refusalChecklist, validSpotifyClientId } from "./spotifyOwnApp";

describe("the refusal checklist (own Spotify app)", () => {
  it("names the exact redirect URI, the account e-mail, Premium and one app per account, in order", () => {
    const lines = refusalChecklist({ app: true });
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain("tdj://spotify-callback");
    expect(lines[0]).not.toContain("tdj://spotify-callback/");
    expect(lines[1]).toMatch(/e-mail/i);
    expect(lines[2]).toMatch(/Premium/);
    expect(lines[3]).toMatch(/one app/i);
    for (const l of lines) expect(l).not.toMatch(/^connectors\./);
  });
  it("names this site's callback in a browser", () => {
    expect(refusalChecklist({ app: false, origin: "https://tdj.example/" })[0]).toContain(
      "https://tdj.example/callback",
    );
  });
});

describe("a pasted Client ID", () => {
  it("is accepted as the dashboard copies it", () => {
    const id = "0123456789abcdef0123456789abcdef";
    for (const raw of [id, ` ${id}\n`, `Client ID\n${id}`, `${id.toUpperCase()}`, `\u200B${id}\uFEFF`]) {
      const v = cleanSpotifyClientId(raw);
      expect(validSpotifyClientId(v), raw).toBe(true);
    }
  });
});
