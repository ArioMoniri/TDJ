import { emptyMemory } from "@tdj/core";
import { describe, expect, it } from "vitest";
import { deviceOnly, skipUpdate, withDeviceSkips } from "./skips";

const song = { id: "s1", orchestraId: "carlos-di-sarli", singer: "Roberto Rufino", rhythm: "tango" as const };

describe("skips (on device, read-only)", () => {
  it("an early DJ skip of a side counts; late, cortina, rehearsal, error, learning off do not", () => {
    const base = { kind: "track", elapsed: 20, length: 180, song, learn: true };
    const f = skipUpdate(base);
    expect(f).not.toBeNull();
    expect(f!(emptyMemory()).learned?.skips?.s1?.n).toBe(1);
    expect(skipUpdate({ ...base, elapsed: 120 })).toBeNull();
    expect(skipUpdate({ ...base, kind: "cortina" })).toBeNull();
    expect(skipUpdate({ ...base, rehearsal: true })).toBeNull();
    expect(skipUpdate({ ...base, error: true })).toBeNull();
    expect(skipUpdate({ ...base, learn: false })).toBeNull();
    expect(skipUpdate({ ...base, song: null })).toBeNull();
  });
  it("skips never leave the device and come back on load", () => {
    const m = skipUpdate({ kind: "track", elapsed: 1, length: 100, song, learn: true })!(emptyMemory());
    const out = deviceOnly(m);
    expect(out.learned?.skips).toBeUndefined();
    expect(withDeviceSkips(out, m).learned?.skips?.s1).toBeTruthy();
  });
});
