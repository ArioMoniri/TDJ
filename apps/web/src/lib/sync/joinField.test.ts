import { describe, expect, it } from "vitest";
import { canJoin, fromJoinField, joinFieldValue, newCode } from "./code";

// DJ round 5: the field rewrote what was typed to "tango-…" silently and Join looked enabled while it only said
// "17 more characters": the prefix is fixed text beside the field, and Join waits for a valid code
describe("the join field", () => {
  const code = newCode();
  it("shows the code without its fixed prefix, and keeps the typed body as typed groups", () => {
    expect(joinFieldValue(code)).toBe(code.slice("tango-".length));
    const body = code.slice(6).replace(/-/g, "").toUpperCase().slice(0, 9);
    expect(fromJoinField(body)).toBe(code.slice(0, "tango-xxxx-xxxx-x".length));
    expect(joinFieldValue(fromJoinField(body))).toBe(code.slice(6, "tango-xxxx-xxxx-x".length));
  });
  it("a pasted whole code or link still reads", () => {
    expect(fromJoinField(code)).toBe(code);
    expect(fromJoinField(`https://x.example/settings#sync=${code.toUpperCase()}`)).toBe(code);
  });
  it("a body starting with t (a code character) is never taken for the prefix", () => {
    expect(joinFieldValue(fromJoinField("t"))).toBe("t");
  });
  it("Join only for a valid code", () => {
    expect(canJoin(code)).toBe(true);
    expect(canJoin(code.slice(0, 12))).toBe(false);
    expect(canJoin(code.replace(/.$/, (c) => (c === "0" ? "1" : "0")))).toBe(false);
    expect(canJoin("")).toBe(false);
  });
});
