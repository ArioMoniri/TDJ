import { describe, expect, it } from "vitest";
import { shareOrigin } from "./share";

describe("a night's https link", () => {
  it("is this site's on the web", () => {
    expect(shareOrigin("https:", "https://tdj.example", "")).toBe("https://tdj.example");
  });
  it("in the apps: the build's web address, or none (the tdj:// link and the file still work)", () => {
    expect(shareOrigin("tauri:", "null", "https://web.example/")).toBe("https://web.example");
    expect(shareOrigin("tauri:", "null", "")).toBeNull();
    expect(shareOrigin("tauri:", "null", "http://insecure.example")).toBeNull();
  });
});
