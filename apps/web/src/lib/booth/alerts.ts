/**
 * 2026-12 (the owner: "notification if is supported n needed"). A DJ who dances while the night plays needs to
 * hear about two things when T-DJ is not the window in front, and nothing else:
 *   - "stopped": the music was held by something the DJ did not do (a call, a plug-out, the system taking the
 *     output: lib/booth/guard.ts `heldFor`). The room is silent until someone presses Resume.
 *   - "ending": ten minutes of the night are left.
 * Song and tanda changes are not notified: the lock screen, the Dynamic Island and the menu bar's Now Playing
 * already say the song and "Tanda 3 of 25" (lib/nowPlayingMeta.ts), and 80 banners a night would be noise.
 *
 * Off by default (Settings → Booth), permission asked only when the DJ turns it on, never shown while the app is
 * in front. Pure: the store feeds `NightAlerts.step` on its clock, `mayNotify` decides, lib/notify.ts shows.
 */
export type AlertKind = "stopped" | "ending";

/** "the night ends in 10 min" */
export const ENDING_SEC = 600;

export interface NightTick {
  /** a night is running (started and not ended) */
  started: boolean;
  /** the music sounds (a song or a cortina), not paused or between nights */
  live: boolean;
  /** why the guard holds the night (null: it does not) */
  heldFor: string | null;
  /** planned seconds to the end of the night */
  remainingSec: number;
}

export class NightAlerts {
  private prev: NightTick | null = null;
  private saidEnding = false;

  /** The alerts this tick raises, each at most once per cause. */
  step(now: NightTick): AlertKind[] {
    const prev = this.prev;
    this.prev = now;
    if (!now.started) {
      this.saidEnding = false;
      return [];
    }
    const out: AlertKind[] = [];
    // a hold begins: only when the night was running a tick ago (a hold found at load is not news)
    if (now.heldFor && prev?.started && !prev.heldFor) out.push("stopped");
    // the last ten minutes begin: the clock crossed the line while the music sounds (a night shorter than that, a
    // resume inside it, or an end moved earlier by hand past the line and back, say nothing twice)
    if (
      !this.saidEnding &&
      now.live &&
      prev?.started &&
      prev.remainingSec > ENDING_SEC &&
      now.remainingSec <= ENDING_SEC &&
      now.remainingSec > 0
    ) {
      this.saidEnding = true;
      out.push("ending");
    }
    return out;
  }
}

export interface NotifyGate {
  /** Settings → Booth → Tell me when the music stops */
  enabled: boolean;
  /** the Notification API's permission ("unsupported" where there is none) */
  permission: "granted" | "denied" | "default" | "unsupported";
  /** the page is visible */
  visible: boolean;
  /** the window has the keyboard focus */
  focused: boolean;
}

/** Never while T-DJ is the window in front: the Booth's own banner says it there. */
export function mayNotify(g: NotifyGate): boolean {
  return g.enabled && g.permission === "granted" && !(g.visible && g.focused);
}
