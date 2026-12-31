import { useSyncExternalStore } from "react";
import type { TestCode, TestOutcome } from "./testConnection";

/**
 * 2026-12 (DJ round 2, F3): the last "Test connection" answer of each provider, so every place that shows a status
 * (the Connections row, its sheet's header, Settings → AI, Keys and agents) says what the last test said: Connected,
 * Key rejected, Couldn't reach, or Not tested. On this device only (localStorage); never sent anywhere.
 *
 * A result belongs to the key it was made with: `fp` is a short fingerprint of the key (a hash, never the key), so a
 * new key reads as "Not tested" until it is tested. In the apps the key is the Keychain's mark; saving a new one
 * there forgets the result (`forgetTest`).
 */
export type Verdict = "connected" | "rejected" | "unreachable" | "untested";
export interface LastTest {
  ok: boolean;
  code: TestCode;
  status?: number;
  fp: string;
  at: number;
}
export const LAST_TEST_KEY = "tdj.lasttest";
export const LAST_TEST_EVENT = "tdj:lasttest";

/** FNV-1a of the key, 8 hex digits: tells one key from another, gives nothing of it away */
export function fingerprint(key: string | null | undefined): string {
  const k = (key ?? "").trim();
  if (!k) return "";
  let h = 0x811c9dc5;
  for (let i = 0; i < k.length; i++) {
    h ^= k.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** what a test's answer means for the status line */
export function verdictOf(code: TestCode | null | undefined): Verdict {
  if (!code) return "untested";
  if (code === "ok") return "connected";
  if (code === "offline" || code === "down" || code === "no_server") return "unreachable";
  return "rejected";
}

const store = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};
function readAll(): Record<string, LastTest> {
  try {
    const j = JSON.parse(store()?.getItem(LAST_TEST_KEY) ?? "{}");
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, LastTest>) : {};
  } catch {
    return {};
  }
}
function writeAll(all: Record<string, LastTest>) {
  try {
    store()?.setItem(LAST_TEST_KEY, JSON.stringify(all));
  } catch {}
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(LAST_TEST_EVENT));
  } catch {}
}

/** `id`: "youtube", "ai:anthropic", "lyrics:musixmatch", "dropbox", … */
export function recordTest(id: string, fp: string, o: Pick<TestOutcome, "ok" | "code" | "status">) {
  writeAll({ ...readAll(), [id]: { ok: o.ok, code: o.code, status: o.status, fp, at: Date.now() } });
}
export function forgetTest(id: string) {
  const all = readAll();
  if (!(id in all)) return;
  delete all[id];
  writeAll(all);
}
/** the last result for this key; null when never tested, or tested with another key */
export function lastTest(id: string, fp: string): LastTest | null {
  const r = readAll()[id];
  return r && r.fp === fp ? r : null;
}
export const verdictFor = (id: string, fp: string): Verdict => verdictOf(lastTest(id, fp)?.code);

let version = 0;
const subscribe = (cb: () => void) => {
  const on = () => {
    version++;
    cb();
  };
  window.addEventListener(LAST_TEST_EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(LAST_TEST_EVENT, on);
    window.removeEventListener("storage", on);
  };
};
/** re-renders when any test result changes; read the results with lastTest / verdictFor */
export function useLastTests(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}
