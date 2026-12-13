/**
 * 2026-12 — one clock for the Booth and the dancers' Floor screens. A viewer used to carry the Booth's position
 * forward with `now − at`, its own wall clock minus the Booth's: two devices a few seconds apart showed the song a
 * few seconds off (and a viewer behind the Booth froze at the said position). The room's server now answers its
 * clock (`now`, ms) with every hearts answer; the Booth and each screen keep an estimate of THEIR offset to it
 * (server − mine), the Booth says when it spoke in server time (`atServer`), and the viewer reads it back on its own
 * clock. Nothing new leaves the device: the same requests, one more number in the answer.
 *
 * The estimate is the classic one: a request sent at `t0` and answered at `t1` saw the server's clock somewhere in
 * between, so `offset ≈ serverNow − (t0 + t1) / 2`, off by at most half the round trip. The sample with the LOWEST
 * round trip is the best one; the last few are kept (and none older than `maxAgeMs`), so a clock that is set, or
 * drifts, is followed.
 */
export interface ClockSample {
  /** server − mine (ms) */
  offsetMs: number;
  /** the round trip it was measured over (ms) */
  rttMs: number;
  /** when (my clock, ms) */
  at: number;
}
export interface ServerClock {
  /** a request sent at `t0` and answered at `t1` (my clock, ms) that carried the server's `serverNow`; false: not usable */
  sample(t0: number, t1: number, serverNow: unknown): boolean;
  /** server − mine (ms) from the lowest-round-trip sample kept; null before the first */
  offset(now?: number): number | null;
  best(now?: number): ClockSample | null;
}

export function serverClock(o: { keep?: number; maxAgeMs?: number; maxRttMs?: number } = {}): ServerClock {
  const keep = o.keep ?? 8;
  const maxAge = o.maxAgeMs ?? 10 * 60_000;
  const maxRtt = o.maxRttMs ?? 10_000;
  let samples: ClockSample[] = [];
  const best = (now = Date.now()): ClockSample | null => {
    let b: ClockSample | null = null;
    for (const s of samples) if (now - s.at <= maxAge && (!b || s.rttMs < b.rttMs)) b = s;
    // every sample is old (a screen that slept): the newest is still better than none
    return b ?? samples[samples.length - 1] ?? null;
  };
  return {
    sample(t0, t1, serverNow) {
      if (typeof serverNow !== "number" || !Number.isFinite(serverNow) || serverNow <= 0) return false;
      const rtt = t1 - t0;
      // (a negative round trip: the clock was set in between; a huge one says nothing)
      if (!Number.isFinite(rtt) || rtt < 0 || rtt > maxRtt) return false;
      samples.push({ offsetMs: serverNow - (t0 + t1) / 2, rttMs: rtt, at: t1 });
      samples = samples.filter((s) => t1 - s.at <= maxAge).slice(-keep);
      return true;
    },
    best,
    offset: (now) => best(now)?.offsetMs ?? null,
  };
}
