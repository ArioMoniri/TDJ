"use client";
import "./nowplaying.css";
import {
  ChevronDown,
  Info,
  ListMusic,
  MessageSquareQuote,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
} from "lucide-react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { artworkCache, artworkSources, placeholderFor } from "@/lib/artwork";
import { haptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { artColors, backdropTint, dominantColor, type RGB, shouldDismiss } from "@/lib/nowPlaying";
import { useNowPlayingUi } from "@/lib/nowPlaying/store";
import { openSong } from "@/lib/openSong";
import { orchestraName } from "@/lib/orchestraName";
import { externalSeek, stepList } from "@/lib/playback";
import { externalAudio, ownAudio, playKey, stopAt, usePlayer } from "@/lib/player";
import { scopeStep } from "@/lib/playScope";
import { useSaving } from "@/lib/power";
import { openSongDetails } from "@/lib/songOpen";
import type { Song } from "@/lib/types";
import { LyricsGroup } from "../song/LyricsGroup";
import { Artwork } from "../ui/Artwork";
import { SeekBar } from "../ui/SeekBar";
import { usePlayingEntity } from "../ui/TandaArt";

/** the morph between the mini player's cover and the big artwork (motion's shared layout) */
export const NP_ART_LAYOUT = "np-artwork";

const fmt = (s: number) => {
  const n = Math.max(0, Math.floor(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
};

const hueRgb = (hue: number): RGB => {
  // hsl(hue 45% 45%) → rgb, enough for a tint
  const s = 0.45;
  const l = 0.45;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [f(0), f(8), f(4)];
};

/**
 * The artwork's colour for this track, read ONCE from a 24 × 24 canvas and kept (lib/nowPlaying → artColors); a
 * cover the canvas may not read (no CORS) falls back to the orchestra's placeholder hue. No per-frame work.
 */
export function useArtColor(
  key: string | null,
  entity: ReturnType<typeof usePlayingEntity> | null,
  orchestra: string,
) {
  const [rgb, setRgb] = useState<RGB | null>(() => (key ? (artColors.peek(key) ?? null) : null));
  useEffect(() => {
    if (!key) return;
    const fallback = hueRgb(placeholderFor(orchestra).hue);
    if (artColors.has(key)) {
      setRgb(artColors.peek(key) ?? fallback);
      return;
    }
    setRgb(fallback);
    const url = artworkSources({ src: null, entity, shipped: null, device: artworkCache() })[0]?.url;
    if (!url || typeof document === "undefined") {
      artColors.get(key, () => fallback);
      return;
    }
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      const c = artColors.get(key, () => {
        try {
          const cv = document.createElement("canvas");
          cv.width = 24;
          cv.height = 24;
          const ctx = cv.getContext("2d", { willReadFrequently: true });
          if (!ctx) return fallback;
          ctx.drawImage(img, 0, 0, 24, 24);
          return dominantColor(ctx.getImageData(0, 0, 24, 24).data) ?? fallback;
        } catch {
          return fallback; // a tainted canvas
        }
      });
      if (live) setRgb(c);
    };
    img.onerror = () => {
      artColors.get(key, () => fallback);
    };
    img.src = url;
    return () => {
      live = false;
    };
  }, [key, entity, orchestra]);
  return rgb;
}

/**
 * 2026-12 — Now Playing, full screen (Apple Music's player; ideas from BitChord's, none of its code): the artwork
 * grows out of the mini player's cover, over a soft blur of the artwork's own colour; title, orchestra and singer,
 * the seek bar, transport, volume, and Lyrics / Up Next. A swipe down (or the chevron, or Escape) folds it back.
 * Opening and closing it never changes what plays. Glass only on the controls; Reduce Motion fades; Battery saver
 * drops the blurred backdrop. The Booth's night is not here: it has its own screen.
 */
export function NowPlayingScreen() {
  const open = useNowPlayingUi((s) => s.open);
  const setOpen = useNowPlayingUi((s) => s.setOpen);
  const hasTrack = usePlayer((s) => !!s.track && s.track.source.kind !== "spotify");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // the player went away: so does the screen
  useEffect(() => {
    if (!hasTrack && open) setOpen(false);
  }, [hasTrack, open, setOpen]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>{open && hasTrack && <Screen key="np" />}</AnimatePresence>,
    document.body,
  );
}

function Screen() {
  const { track, playing, position, duration, queue, list, toggle, seek } = usePlayer();
  const setOpen = useNowPlayingUi((s) => s.setOpen);
  const volume = useNowPlayingUi((s) => s.volume);
  const setVolume = useNowPlayingUi((s) => s.setVolume);
  const reduced = useReducedMotion();
  const saving = useSaving();
  const entity = usePlayingEntity();
  const [panel, setPanel] = useState<"none" | "lyrics" | "queue">("none");
  const [dark, setDark] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const dragY = useMotionValue(0);
  // a drag starts on the head, the artwork or the titles, never on the seek bar or the volume; it follows the
  // finger (down only), and on release closes past the threshold or springs back (lib/nowPlaying → shouldDismiss)
  const grab = (e: React.PointerEvent) => {
    if (reduced || e.button !== 0) return;
    const y0 = e.clientY;
    let last = { y: y0, t: performance.now() };
    let vy = 0;
    const move = (ev: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(1, now - last.t);
      vy = vy * 0.6 + ((ev.clientY - last.y) / dt) * 0.4;
      last = { y: ev.clientY, t: now };
      dragY.set(Math.max(0, ev.clientY - y0));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (shouldDismiss(dragY.get(), vy, window.innerHeight || 800)) {
        haptic(4);
        close();
      } else animate(dragY, 0, { type: "spring", stiffness: 500, damping: 40 });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const close = () => setOpen(false);
  const rgb = useArtColor(track?.id ?? null, entity, track?.orchestra ?? "");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const read = () => {
      const h = document.documentElement;
      setDark(h.classList.contains("dark") || h.dataset.theme === "dark" || (!h.dataset.theme && mq.matches));
    };
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  // focus in, Escape out, the page under it does not scroll
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>("[data-np-close]")?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", key);
    const html = document.documentElement;
    html.dataset.nowPlaying = "1";
    return () => {
      window.removeEventListener("keydown", key);
      delete html.dataset.nowPlaying;
      prev?.focus?.({ preventScroll: true });
    };
  }, [setOpen]);

  if (!track) return null;
  const external = externalAudio(track.source);
  const own = ownAudio(track.source);
  const total = stopAt(track, queue, list?.clipSec) ?? (duration || 30);
  const canPrev = !!list && scopeStep(list.scope, list.items.length, list.index, -1) !== null;
  const canNext = !!list && scopeStep(list.scope, list.items.length, list.index, 1) !== null;
  const song = entity && "rhythm" in entity ? (entity as Song) : null;
  const artist = orchestraName({ orchestra: track.orchestra, singer: track.singer });
  const sub = [track.singer, track.year].filter(Boolean).join(" · ");
  const tint = rgb ? backdropTint(rgb, dark) : undefined;
  const upNext = list ? list.items.slice(list.index + 1, list.index + 8) : [];

  return (
    <motion.div
      ref={root}
      className="np-screen"
      role="dialog"
      aria-modal="true"
      aria-label={t("miniPlayer.now_playing")}
      data-testid="now-playing"
      data-panel={panel}
      data-saving={saving || undefined}
      style={{ "--np-tint": tint, y: dragY } as unknown as React.CSSProperties}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 60 }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 120 }}
      transition={reduced ? { duration: 0.18 } : { type: "spring", stiffness: 380, damping: 38 }}
    >
      <div className="np-backdrop" aria-hidden data-testid="np-backdrop" />
      <div className="np-inner">
        <div className="np-head" onPointerDown={grab}>
          <button
            type="button"
            className="np-ctl np-glass"
            data-np-close
            data-testid="np-close"
            aria-label={t("nowPlaying.close")}
            onClick={close}
          >
            <ChevronDown size={22} strokeWidth={2.2} />
          </button>
          <span className="np-grabber" aria-hidden />
          <button
            type="button"
            className="np-ctl np-glass"
            data-testid="np-details"
            aria-label={t("miniPlayer.song_details", { title: track.title })}
            onClick={() => {
              close();
              if (song) openSongDetails(song);
              else openSong({ id: track.id, title: track.title });
            }}
          >
            <Info size={20} />
          </button>
        </div>

        <div className="np-body" onPointerDown={panel === "none" ? grab : undefined}>
          <motion.div
            className="np-art"
            layoutId={reduced ? undefined : NP_ART_LAYOUT}
            data-small={panel !== "none" || undefined}
            data-paused={!playing || undefined}
            data-testid="np-art"
          >
            <Artwork entity={entity} orchestra={track.orchestra} size={320} />
          </motion.div>

          {panel === "lyrics" && (
            <div className="np-panel" data-testid="np-lyrics">
              {song ? (
                <LyricsGroup song={song} big />
              ) : (
                <p className="text-callout text-[var(--label-2)]">{t("nowPlaying.no_lyrics")}</p>
              )}
            </div>
          )}
          {panel === "queue" && (
            <div className="np-panel" data-testid="np-queue">
              <p className="text-footnote font-semibold uppercase tracking-wide text-[var(--label-2)]">
                {t("nowPlaying.up_next")}
              </p>
              {upNext.length ? (
                <ol className="np-queue">
                  {upNext.map((it) => {
                    const s = it.kind === "song" ? it.song : null;
                    return (
                      <li key={playKey(it)}>
                        <span className="text-body block truncate">
                          {it.kind === "song" ? it.song.title : it.cortina.title}
                        </span>
                        <span className="text-footnote block truncate text-[var(--label-2)]">
                          {s ? orchestraName(s) : t("nowPlaying.cortina")}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="text-callout text-[var(--label-2)]">{t("nowPlaying.nothing_next")}</p>
              )}
            </div>
          )}
        </div>

        <div className="np-meta" onPointerDown={grab}>
          <h2 className="text-title3 truncate font-semibold" data-testid="np-title">
            {track.title}
          </h2>
          <p className="text-body truncate text-[var(--label-2)]" data-testid="np-artist">
            {artist}
          </p>
          {(sub || track.where) && (
            <p className="text-footnote truncate text-[var(--label-3)]">
              {[sub, track.where].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        <div className="np-seek">
          <SeekBar
            value={Math.min(position, total)}
            max={total}
            onSeek={(sec) => (external ? void externalSeek(sec) : seek(sec))}
            label={t("miniPlayer.position")}
            hint={t("miniPlayer.seek_hint")}
            testId="np-seek"
          />
          <div className="np-times text-caption1 tabular-nums text-[var(--label-2)]">
            <span data-testid="np-elapsed">{fmt(position)}</span>
            <span>-{fmt(Math.max(0, total - position))}</span>
          </div>
        </div>

        <div className="np-transport">
          <button
            type="button"
            className="np-ctl np-big"
            aria-label={t("play.previous")}
            disabled={!canPrev}
            data-testid="np-prev"
            onClick={() => {
              haptic(4);
              void stepList(-1);
            }}
          >
            <SkipBack size={30} fill="currentColor" strokeWidth={0} />
          </button>
          <button
            type="button"
            className="np-ctl np-play"
            aria-label={playing ? t("miniPlayer.pause") : t("miniPlayer.play")}
            data-testid="np-toggle"
            data-playing={playing || undefined}
            onClick={() => {
              haptic(4);
              toggle();
            }}
          >
            {playing ? (
              <Pause size={40} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={40} fill="currentColor" strokeWidth={0} />
            )}
          </button>
          <button
            type="button"
            className="np-ctl np-big"
            aria-label={t("play.next")}
            disabled={!canNext}
            data-testid="np-next"
            onClick={() => {
              haptic(4);
              void stepList(1);
            }}
          >
            <SkipForward size={30} fill="currentColor" strokeWidth={0} />
          </button>
        </div>

        {own && (
          <div className="np-volume">
            <Volume1 size={16} aria-hidden className="text-[var(--label-2)]" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => setVolume(Number(e.currentTarget.value))}
              aria-label={t("nowPlaying.volume")}
              data-testid="np-volume"
              style={{ "--np-vol": `${Math.round(volume * 100)}%` } as React.CSSProperties}
            />
            <Volume2 size={16} aria-hidden className="text-[var(--label-2)]" />
          </div>
        )}

        <div className="np-foot">
          <button
            type="button"
            className="np-ctl np-glass"
            aria-pressed={panel === "lyrics"}
            aria-label={t("nowPlaying.lyrics")}
            data-testid="np-lyrics-toggle"
            onClick={() => setPanel((p) => (p === "lyrics" ? "none" : "lyrics"))}
          >
            <MessageSquareQuote size={20} />
          </button>
          <button
            type="button"
            className="np-ctl np-glass"
            aria-pressed={panel === "queue"}
            aria-label={t("nowPlaying.up_next")}
            data-testid="np-queue-toggle"
            onClick={() => setPanel((p) => (p === "queue" ? "none" : "queue"))}
          >
            <ListMusic size={20} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}
