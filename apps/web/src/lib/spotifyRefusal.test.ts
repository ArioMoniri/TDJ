import { describe, expect, it } from "vitest";
import { cleanSpotifyClientId, spotifyRefusalText, validSpotifyClientId } from "./spotifyOwnApp";

const ID = "0123456789abcdef0123456789abcdef";

describe("a pasted Client ID", () => {
  it.each([
    [ID],
    [` ${ID}\n`],
    [`Client ID ${ID}`],
    [`Client ID: ${ID}`],
    [`\u00a0${ID}\u200b`],
    [ID.toUpperCase()],
    ["01234567 89abcdef 01234567 89abcdef"],
    [`Client ID\n${ID}\nClient secret ••••`],
  ])("%j is the ID", (raw) => {
    const v = cleanSpotifyClientId(raw);
    expect(v).toBe(ID);
    expect(validSpotifyClientId(v)).toBe(true);
  });
  it("a secret-looking or short value is still refused", () => {
    expect(validSpotifyClientId(cleanSpotifyClientId("not-a-client-id"))).toBe(false);
    expect(validSpotifyClientId(cleanSpotifyClientId("abc"))).toBe(false);
  });
});

describe("a refused sign-in says Spotify's words and the one thing to check", () => {
  it("a wrong redirect names the exact URI", () => {
    const s = spotifyRefusalText("redirect", "invalid_client: Invalid redirect URI");
    expect(s).toContain("Invalid redirect URI");
    expect(s).toContain("tdj://spotify-callback");
  });
  it("each reason has its own advice", () => {
    const all = ["redirect", "client", "premium", "not_listed", "denied", "failed"].map((w) =>
      spotifyRefusalText(w),
    );
    expect(new Set(all).size).toBe(all.length);
    expect(
      spotifyRefusalText("premium", "Active premium subscription required for the owner of the app."),
    ).toMatch(/Premium/);
  });
});
