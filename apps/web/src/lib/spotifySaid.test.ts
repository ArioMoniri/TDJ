import { describe, expect, it } from "vitest";
import { spotifySaid } from "./spotifySaid";

describe("spotifySaid", () => {
  it("shows Spotify's own sentence, not the request path and the JSON around it", () => {
    expect(
      spotifySaid(
        '/v1/me: 403 {"error":{"status":403,"message":"Check settings on developer.spotify.com/dashboard, the user may not be registered."}}',
      ),
    ).toBe("Check settings on developer.spotify.com/dashboard, the user may not be registered.");
    expect(
      spotifySaid('/v1/me: 403 {"error":"invalid_grant","error_description":"Refresh token revoked"}'),
    ).toBe("Refresh token revoked");
  });
  it("keeps a plain or cut-off answer readable", () => {
    expect(spotifySaid("/v1/me: 403 User not registered in the Developer Dashboard")).toBe(
      "User not registered in the Developer Dashboard",
    );
    expect(spotifySaid('/v1/me: 403 {"error":{"status":403,"mess')).toBe('{"error":{"status":403,"mess');
  });
});
