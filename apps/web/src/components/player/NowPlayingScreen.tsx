"use client";
import "./nowplaying.css";
import type { Song } from "@tdj/core";
import {
  Cast,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FastForward,
  Info,
  ListMusic,
  MessageSquareQuote,
  MoreHorizontal,
  Pause,
  Play,
  Rewind,
  Search,
  Share2,
  Star,
  Volume1,
  Volume2,
} from "lucide-react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { artworkCache, artworkSources, placeholderFor } from "@/lib/artwork";
import { floorReactionOf, floorTap } from "@/lib/favourites";
import { haptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { type Lyrics, lineAt } from "@/lib/lyrics";
import { artColors, dominantColor, onColour, type RGB, shouldDismiss, upNextOf } from "@/lib/nowPlaying";
import { useNowPlayingUi } from "@/lib/nowPlaying/store";
import { openSong } from "@/lib/openSong";
import { orchestraName } from "@/lib/orchestraName";
import { externalSeek, openFind, stepList } from "@/lib/playback";
import { externalAudio, ownAudio, playKey, stopAt, usePlayer } from "@/lib/player";
import { scopeStep } from "@/lib/playScope";
import { useSaving } from "@/lib/power";
import { openSongDetails } from "@/lib/songOpen";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { LyricsGroup } from "../song/LyricsGroup";
import { Artwork } from "../ui/Artwork";
import { SeekBar } from "../ui/SeekBar";
import { usePlayingEntity } from "../ui/TandaArt";
import { rhythmWord } from "../ui/TandaTypeBadge";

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
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    const fallback = hueRgb(placeholderFor(orchestra).hue);
    if (artColors.has(key)) {
      setRgb(artColors.peek(key) ?? fallback);
      return;
    }
    setRgb(fallback);
    const url = artworkSources({ src: null, entity, shipped: null, device: artworkCache() })[0]?.url ?? null;
    setUrl(url);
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
  return { rgb, url };
}

/**
 * 2026-12 — Now Playing, full screen (Apple Music's player; ideas from BitChord's, none of its code): the artwork
 * runs edge to edge across the top and fades into its own colour (darkened until white text keeps AA); title and
 * orchestra with a favourite and a ••• menu, the current lyric line (a tap opens the lyrics), the seek bar, plain
 * transport glyphs, volume, then Up Next (always shown) and the song's About / Rhythm / Video. A swipe down (or the chevron, or Escape) folds it back.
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
  const [view, setView] = useState<"main" | "lyrics">("main");
  const [menu, setMenu] = useState(false);
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const canPickOutput =
    typeof navigator !== "undefined" &&
    !!(navigator.mediaDevices as unknown as { selectAudioOutput?: unknown } | undefined)?.selectAudioOutput;
  const pickOutput = async () => {
    try {
      const md = navigator.mediaDevices as unknown as {
        selectAudioOutput: () => Promise<{ deviceId: string; label: string }>;
      };
      const dev = await md.selectAudioOutput();
      const el = document.querySelector("audio") as
        | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
        | null;
      await el?.setSinkId?.(dev.deviceId);
      toast(t("nowPlaying.output_set", { name: dev.label || "" }));
    } catch {}
  };
  const root = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  const { rgb, url: coverUrl } = useArtColor(track?.id ?? null, entity, track?.orchestra ?? "");
  const playlist = useStore((s) => s.playlist);
  const memory = useStore((s) => s.memory);
  const dragY = useMotionValue(0);
  // a drag starts on the artwork or the head, never on the seek bar or the volume; it follows the finger (down
  // only), and on release closes past the threshold or springs back (lib/nowPlaying → shouldDismiss)
  const grab = (e: React.PointerEvent) => {
    if (reduced || e.button !== 0) return;
    const sc = root.current?.querySelector<HTMLElement>(".np-scroll");
    if (sc && sc.scrollTop > 4) return;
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

  // focus in, Escape out (the lyrics view first), the page under it does not scroll
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>("[data-np-close]")?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (viewRef.current === "lyrics") setView("main");
      else setOpen(false);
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

  const items = list?.items ?? [];
  const up = useMemo(() => upNextOf(items, list?.index ?? 0, 12), [items, list?.index]);
  if (!track) return null;
  const external = externalAudio(track.source);
  const own = ownAudio(track.source);
  const total = stopAt(track, queue, list?.clipSec) ?? (duration || 30);
  const canPrev = !!list && scopeStep(list.scope, list.items.length, list.index, -1) !== null;
  const canNext = !!list && scopeStep(list.scope, list.items.length, list.index, 1) !== null;
  const song = entity && "rhythm" in entity ? (entity as Song) : null;
  const artist = orchestraName({ orchestra: track.orchestra, singer: track.singer });
  const cortina = track.kind === "cortina";
  // the tint under the blurred cover (and the whole backdrop without one): the artwork colour, deep and dark
  const bg = onColour(rgb ?? [60, 60, 70]).map((c) => Math.round(c * 0.45)) as RGB;
  const bgCss = `rgb(${bg[0]} ${bg[1]} ${bg[2]})`;
  const from = list?.label ?? queue?.label ?? track.where ?? null;
  const sourceLabel = queue
    ? t("miniPlayer.of", { label: queue.label, p1: queue.index + 1, length: queue.tracks.length })
    : track.source.kind === "cue"
      ? t("play.headphones")
      : cortina && track.stopSec
        ? t("miniPlayer.cortina_s", { stopSec: Math.round(track.stopSec - (track.startSec ?? 0)) })
        : track.source.kind === "preview"
          ? t("miniPlayer.30_s_preview")
          : track.source.kind === "file"
            ? t("play.your_file")
            : track.source.kind === "spotify-full"
              ? t("play.full_track")
              : t("miniPlayer.spotify");
  // the favourite: the dancers' "full floor" for this song in tonight's set (lib/favourites, the Booth's own record)
  const favTanda = (up.position?.tanda ?? list?.items[list.index]?.tanda ?? -1) + 1;
  const favOk = !!playlist && !!song && favTanda > 0 && !!playlist.tandas[favTanda - 1];
  const fav =
    favOk && song
      ? floorReactionOf(memory, playlist, { scope: "song", tanda: favTanda, songId: song.id }) === "full"
      : false;
  const toggleFav = () => {
    if (!favOk || !playlist || !song) {
      toast(t("nowPlaying.fav_needs_set"));
      return;
    }
    haptic(8);
    useStore
      .getState()
      .updateMemory((m) => floorTap(m, playlist, { scope: "song", tanda: favTanda, song, reaction: "full" }));
    toast(fav ? t("fav.cleared_toast") : t("nowPlaying.fav_added"));
  };
  const lines = lyrics?.lines ?? [];
  const li = lines.length ? lineAt(lines, position) : -1;
  const nowLine = li >= 0 ? lines[li]?.text : lyrics?.plain?.split("\n").find((l) => l.trim());
  const share = async () => {
    setMenu(false);
    const text = `${track.title} — ${artist}`;
    try {
      if (navigator.share) await navigator.share({ title: track.title, text });
      else {
        await navigator.clipboard.writeText(text);
        toast(t("nowPlaying.copied"));
      }
    } catch {}
  };
  const details = () => {
    setMenu(false);
    close();
    if (song) openSongDetails(song);
    else openSong({ id: track.id, title: track.title });
  };

  return (
    <motion.div
      ref={root}
      className="np-screen"
      role="dialog"
      aria-modal="true"
      aria-label={t("miniPlayer.now_playing")}
      data-testid="now-playing"
      data-view={view}
      data-saving={saving || undefined}
      style={{ "--np-bg": bgCss, y: dragY } as unknown as React.CSSProperties}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 60 }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 120 }}
      transition={reduced ? { duration: 0.18 } : { type: "spring", stiffness: 380, damping: 38 }}
    >
      <div className="np-backdrop" aria-hidden data-testid="np-backdrop">
        {coverUrl && !saving ? (
          // biome-ignore lint/performance/noImgElement: the cover, blurred once by the compositor as the backdrop
          <img src={coverUrl} alt="" referrerPolicy="no-referrer" decoding="async" />
        ) : null}
      </div>
      <div className="np-scroll">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a drag / long-press surface; its actions are buttons too ((i), the chevron) */}
        <div
          className="np-hero"
          onPointerDown={(e) => {
            grab(e);
            // a long press on the artwork opens the song's details (DNA, credits, transitions, versions)
            const x0 = e.clientX;
            const y0 = e.clientY;
            const timer = window.setTimeout(() => {
              off();
              haptic(8);
              details();
            }, 550);
            const moved = (ev: PointerEvent) => {
              if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 10) off();
            };
            const off = () => {
              window.clearTimeout(timer);
              window.removeEventListener("pointermove", moved);
              window.removeEventListener("pointerup", off);
            };
            window.addEventListener("pointermove", moved);
            window.addEventListener("pointerup", off);
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <motion.div
            className="np-art"
            layoutId={reduced ? undefined : NP_ART_LAYOUT}
            data-paused={!playing || undefined}
            data-testid="np-art"
          >
            <Artwork entity={entity} orchestra={track.orchestra} size={640} />
          </motion.div>
          <div className="np-fade" aria-hidden />
          <div className="np-top">
            <button
              type="button"
              className="np-ctl np-grab-btn"
              data-np-close
              data-testid="np-close"
              aria-label={t("nowPlaying.close")}
              onClick={close}
            >
              <span className="np-grabber" aria-hidden />
              <ChevronDown size={18} strokeWidth={2.4} className="np-chev" aria-hidden />
            </button>
            {from && (
              <p className="np-from" data-testid="np-from">
                {t("nowPlaying.playing_from", { from })}
              </p>
            )}
          </div>
        </div>

        <div className="np-content">
          <div className="np-titlerow">
            <div className="np-meta min-w-0">
              <h2 className="np-title" data-testid="np-title" lang="es">
                {track.title}
              </h2>
              <p className="np-artist" data-testid="np-artist" lang="es">
                {artist}
                {track.singer ? <span> · {track.singer}</span> : null}
              </p>
            </div>
            <button
              type="button"
              className="np-ctl np-glass"
              aria-pressed={fav}
              aria-label={t("nowPlaying.favourite")}
              data-testid="np-fav"
              onClick={toggleFav}
            >
              <Star size={20} fill={fav ? "currentColor" : "none"} />
            </button>
            <div className="relative">
              <button
                type="button"
                className="np-ctl np-glass"
                aria-haspopup="menu"
                aria-expanded={menu}
                aria-label={t("nowPlaying.more")}
                data-testid="np-more"
                onClick={() => setMenu((v) => !v)}
              >
                <MoreHorizontal size={20} />
              </button>
              {menu && (
                <div className="np-menu" role="menu" data-testid="np-menu">
                  <button type="button" role="menuitem" onClick={details} data-testid="np-details">
                    <Info size={18} /> {t("build.song_details")}
                  </button>
                  {song && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="np-find"
                      onClick={() => {
                        setMenu(false);
                        openFind(song);
                      }}
                    >
                      <Search size={18} /> {t("nowPlaying.find")}
                    </button>
                  )}
                  <button type="button" role="menuitem" onClick={() => void share()} data-testid="np-share">
                    <Share2 size={18} /> {t("nowPlaying.share")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="np-lyrics-open"
                    onClick={() => {
                      setMenu(false);
                      setView("lyrics");
                    }}
                  >
                    <ExternalLink size={18} /> {t("now.tab_lyrics")}
                  </button>
                </div>
              )}
            </div>
          </div>

          <p className="np-status" data-testid="np-status">
            {(
              [
                ["np-rhythm", song ? rhythmWord(song.rhythm) : null],
                ["np-year", track.year ? String(track.year) : null],
                [
                  "np-place",
                  up.position
                    ? t("nowPlaying.place", {
                        tanda: up.position.tanda + 1,
                        n: up.position.n,
                        of: up.position.of,
                      })
                    : (track.where ?? null),
                ],
                [
                  "np-cortina-left",
                  cortina ? t("nowPlaying.cortina_left", { left: fmt(Math.max(0, total - position)) }) : null,
                ],
                ["np-source-shown", track.source.kind !== "preview" ? sourceLabel : null],
              ] as const
            )
              .filter(([, x]) => !!x)
              .map(([id, x], i) => (
                <span key={id} data-testid={id}>
                  {i ? " · " : ""}
                  {x}
                </span>
              ))}
            <span className="sr-only" data-testid="np-source">
              {sourceLabel}
            </span>
          </p>

          <button
            type="button"
            className="np-lyricline"
            data-testid="np-lyric-preview"
            aria-label={t("nowPlaying.open_lyrics")}
            onClick={() => setView("lyrics")}
          >
            <span className="min-w-0 flex-1 truncate">
              {nowLine ?? (song ? t("nowPlaying.lyrics_tap") : t("nowPlaying.no_lyrics"))}
            </span>
            <ChevronRight size={18} aria-hidden />
          </button>

          <div className="np-seek">
            <SeekBar
              value={Math.min(position, total)}
              max={total}
              onSeek={(sec) => (external ? void externalSeek(sec) : seek(sec))}
              label={t("miniPlayer.position")}
              hint={t("miniPlayer.seek_hint")}
              testId="np-seek"
            />
            <div className="np-times">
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
              <Rewind size={46} fill="currentColor" strokeWidth={0} />
            </button>
            <button
              type="button"
              className="np-ctl np-big"
              aria-label={playing ? t("miniPlayer.pause") : t("miniPlayer.play")}
              data-testid="np-toggle"
              data-playing={playing || undefined}
              onClick={() => {
                haptic(4);
                toggle();
              }}
            >
              {playing ? (
                <Pause size={58} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={58} fill="currentColor" strokeWidth={0} />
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
              <FastForward size={46} fill="currentColor" strokeWidth={0} />
            </button>
          </div>

          {own && (
            <div className="np-volume">
              <Volume1 size={16} aria-hidden />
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
              <Volume2 size={16} aria-hidden />
            </div>
          )}

          <div className="np-bottom" data-testid="np-bottom">
            <button
              type="button"
              className="np-ctl"
              aria-label={t("nowPlaying.lyrics")}
              data-testid="np-lyrics-btn"
              onClick={() => setView("lyrics")}
            >
              <MessageSquareQuote size={22} />
            </button>
            <button
              type="button"
              className="np-ctl"
              aria-label={t("nowPlaying.output")}
              data-testid="np-output"
              disabled={!canPickOutput || !own}
              title={canPickOutput ? undefined : t("nowPlaying.output_system")}
              onClick={() => void pickOutput()}
            >
              <Cast size={22} />
            </button>
            <button
              type="button"
              className="np-ctl"
              aria-label={t("nowPlaying.up_next")}
              data-testid="np-queue-btn"
              onClick={() =>
                root.current
                  ?.querySelector('[data-testid="np-upnext"]')
                  ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" })
              }
            >
              <ListMusic size={22} />
            </button>
          </div>

          <section className="np-section" aria-label={t("nowPlaying.up_next")} data-testid="np-upnext">
            <h3 className="np-h">
              {t("nowPlaying.up_next")}
              {up.nextTanda !== null ? (
                <span className="np-h-sub" data-testid="np-next-tanda">
                  {" "}
                  · {t("nowPlaying.next_tanda", { tanda: up.nextTanda + 1 })}
                </span>
              ) : null}
            </h3>
            {up.rows.length ? (
              <ol className="np-queue">
                {up.rows.map(({ item: it, at, startsTanda }) => (
                  <li key={playKey(it)} data-testid="np-upnext-row">
                    {startsTanda !== undefined ? (
                      <p className="np-tanda-mark">{t("nowPlaying.tanda", { tanda: startsTanda + 1 })}</p>
                    ) : null}
                    <button
                      type="button"
                      className="np-row"
                      onClick={() => {
                        haptic(4);
                        void stepList(at - (list?.index ?? 0));
                      }}
                    >
                      <span className="np-row-art">
                        <Artwork
                          entity={it.kind === "song" ? it.song : it.cortina}
                          orchestra={it.kind === "song" ? it.song.orchestra : it.cortina.artist}
                          size={44}
                        />
                      </span>
                      <span className="min-w-0 flex-1 text-left">
                        <span className="np-row-t">
                          {it.kind === "song" ? it.song.title : it.cortina.title}
                        </span>
                        <span className="np-row-s">
                          {it.kind === "song"
                            ? orchestraName(it.song)
                            : `${t("nowPlaying.cortina")} · ${it.cortina.artist}`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="np-dim">{t("nowPlaying.nothing_next")}</p>
            )}
          </section>
        </div>
      </div>

      {/* the lyrics: mounted all along (the preview line reads them), shown full screen on demand */}
      <div className="np-lyrics" data-testid="np-lyrics" hidden={view !== "lyrics"}>
        <div className="np-backdrop" aria-hidden>
          {coverUrl && !saving ? (
            // biome-ignore lint/performance/noImgElement: the same blurred cover behind the lyrics
            <img src={coverUrl} alt="" referrerPolicy="no-referrer" decoding="async" />
          ) : null}
        </div>
        <div className="np-lyrics-head">
          <span className="np-lyrics-art">
            <Artwork entity={entity} orchestra={track.orchestra} size={44} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="np-row-t">{track.title}</span>
            <span className="np-row-s">{artist}</span>
          </span>
          <button
            type="button"
            className="np-ctl np-glass"
            aria-label={t("nowPlaying.close_lyrics")}
            data-testid="np-lyrics-close"
            onClick={() => setView("main")}
          >
            <ChevronDown size={20} />
          </button>
        </div>
        <div className="np-lyrics-body">
          {song ? (
            <LyricsGroup song={song} big onLyrics={setLyrics} />
          ) : (
            <p className="np-dim">{t("nowPlaying.no_lyrics")}</p>
          )}
        </div>
      </div>
    </motion.div>
  );
}
