"use client";
import { useEffect } from "react";
import { APP_ARTWORK, playerMeta, positionState } from "@/lib/nowPlayingMeta";
import { boothNightRunning, stepList } from "@/lib/playback";
import { ownAudio, stopAt, usePlayer } from "@/lib/player";
import { scopeStep } from "@/lib/playScope";

/**
 * 2026-12 (the owner: "support notch"): the mini player's song in the system's Now Playing — the lock screen and
 * the Dynamic Island on an iPhone, Control Center, the Mac's menu bar, a browser's media hub — with Play / Pause,
 * Previous / Next inside what the play covers, and the scrubber. Only for the sound this page makes itself (a
 * preview or the DJ's file): a Spotify device names its own track, and while a night runs the Booth owns the
 * session (a pre-listen in the headphones must not rename what the room hears).
 */
export function usePlayerSession() {
  const track = usePlayer((s) => s.track);
  const playing = usePlayer((s) => s.playing);
  const list = usePlayer((s) => s.list);
  const queue = usePlayer((s) => s.queue);
  const own = ownAudio(track?.source);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!track || !own || boothNightRunning()) return;
    const ms = navigator.mediaSession;
    const handle = (a: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, fn);
      } catch {}
    };
    try {
      const m = playerMeta(track, list?.scopeLabel ?? list?.label ?? queue?.label);
      ms.metadata = new MediaMetadata({ ...m, artwork: APP_ARTWORK });
    } catch {}
    const p = usePlayer.getState;
    const step = (d: 1 | -1) =>
      list && list.scope?.kind !== "one" && scopeStep(list.scope, list.items.length, list.index, d) !== null;
    handle("play", () => usePlayer.setState({ playing: true }));
    handle("pause", () => p().pause());
    handle("stop", () => p().pause());
    handle("previoustrack", step(-1) ? () => void stepList(-1) : null);
    handle("nexttrack", queue ? () => p().next() : step(1) ? () => void stepList(1) : null);
    handle("seekto", (d) => {
      if (typeof d.seekTime === "number") p().seek(d.seekTime);
    });
    return () => {
      // a night that started meanwhile has the session now: leave it alone
      if (boothNightRunning()) return;
      for (const a of ["play", "pause", "stop", "previoustrack", "nexttrack", "seekto"] as const)
        handle(a, null);
      try {
        ms.metadata = null;
        ms.playbackState = "none";
        ms.setPositionState?.();
      } catch {}
    };
  }, [track, own, list, queue]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!track || !own || boothNightRunning()) return;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [track, own, playing]);

  // the scrubber: at a start, a pause, a seek and every 5 s (the system runs its own clock in between)
  const slot = usePlayer((s) => Math.floor(s.position / 5));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `slot` and `playing` are the moments to report
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!track || !own || boothNightRunning()) return;
    const s = usePlayer.getState();
    const total = stopAt(s.track, s.queue, s.list?.clipSec) ?? s.duration;
    const st = positionState(total, s.position);
    if (!st) return;
    try {
      navigator.mediaSession.setPositionState?.(st);
    } catch {}
  }, [track, own, slot, playing]);
}
