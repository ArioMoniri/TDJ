import { lazy, t } from "@/lib/i18n";
/**
 * What a compose is doing while the DJ waits. The engine reports when it enters each of its stages (choose the
 * tandas, order and fit them, the cortinas, the checks and repairs: core ComposeExtras.onPhase); /api/compose returns
 * those times (`composeTiming`) with the night. 2026-12 (DJ round 2, F7): the steps are timed from this device's own
 * measured stages (the median of its last composes), and the estimate is this device's median compose time — with
 * no measurement yet the panel shows the seconds only, never a made-up "usually". The last step holds until the
 * answer arrives; the DJ can cancel at any time.
 */
export const COMPOSE_STEPS = lazy(
  () =>
    [
      t("composeProgress.choosing_tandas"),
      t("composeProgress.ordering"),
      t("composeProgress.cortinas"),
      t("composeProgress.checking_the_night"),
    ] as const,
);
export const PHASES = ["choosing", "ordering", "cortinas", "checking"] as const;
/** where each step starts, as a share of the whole, before this device has measured one */
export const DEFAULT_STARTS = [0, 0.3, 0.45, 0.55];
const KEY = "tdj-compose-timing";
/** the device's last composes kept for the median */
export const TIMING_KEEP = 5;
/** the bar's pace before any measurement (the seconds still tick; no estimate is shown) */
export const DEFAULT_COMPOSE_MS = 15000;

interface Timing {
  ms: number;
  starts: number[];
}

/** the step at `elapsed` ms of an expected `expected` ms, and the bar's share (never full before the answer) */
export function composeStep(
  elapsed: number,
  expected: number,
  starts: readonly number[] = DEFAULT_STARTS,
): { step: number; share: number } {
  const x = Math.max(0, elapsed) / Math.max(1000, expected);
  let step = 0;
  for (let k = 0; k < starts.length; k++) if (x >= starts[k]!) step = k;
  // past the expected time the bar creeps on towards 95 %, never to the end
  const share = x <= 0.9 ? x : Math.min(0.95, 0.9 + (1 - Math.exp(-(x - 0.9) * 2)) * 0.05);
  return { step, share };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : Number.NaN;
};
function read(): Timing[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v)
      ? v.filter((x) => x && Number.isFinite(x.ms) && Array.isArray(x.starts)).slice(0, TIMING_KEEP)
      : [];
  } catch {
    return [];
  }
}

/** this device's median compose time, or null before its first measured compose */
export function expectedComposeMs(): number | null {
  const h = read();
  return h.length ? median(h.map((x) => x.ms)) : null;
}
/** where each step starts on this device (the median share of each measured stage), else the defaults */
export function expectedStarts(): number[] {
  const h = read();
  if (!h.length) return DEFAULT_STARTS;
  const out = PHASES.map((_, k) => median(h.map((x) => x.starts[k] ?? DEFAULT_STARTS[k]!)));
  for (let k = 1; k < out.length; k++) out[k] = Math.max(out[k]!, out[k - 1]!);
  return out;
}
/** the shares at which the engine entered each stage, from the route's timing (ms since the start) */
export function startsFrom(phases: Record<string, number> | undefined, totalMs: number): number[] {
  return PHASES.map((p, k) => {
    const v = phases?.[p];
    return v !== undefined && totalMs > 0 ? Math.min(1, v / totalMs) : DEFAULT_STARTS[k]!;
  });
}
/** remember one compose: the whole wait the DJ saw and the shares of the engine's stages */
export function rememberComposeTiming(ms: number, starts: number[] = DEFAULT_STARTS): void {
  if (!(ms >= 300 && ms <= 120_000)) return;
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([{ ms: Math.round(ms), starts }, ...read()].slice(0, TIMING_KEEP)),
    );
  } catch {}
}
/** (kept for callers that only know the time) */
export const rememberComposeMs = (ms: number) => rememberComposeTiming(ms);
