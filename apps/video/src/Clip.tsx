/**
 * "Clip": one README clip, Recordly-style, made in this repository. A raw capture from `pnpm media`
 * (apps/web/scripts/media/recorder.ts: the frames and an event track) is inset on a padded page of the print look
 * (docs/store/ART_DIRECTION.md): warm paper (ink for a dark screen), the folio line, a spot of rose. A laptop's
 * capture is a rounded window with a soft shadow; an iPad's or an iPhone's sits in its flat device. Inside it the
 * camera zooms in on what the hand is doing and back out (planned from the events, edicion/Recording.tsx →
 * autoFocus), with a touch of blur while it moves, a smooth cursor (or a touch) and click ripples. The page itself
 * stays still. Waits recorded with `fast()` play back compressed.
 * Input: public/raw/<name>.{mp4,json} (+ the pair's files for two DJs side by side).
 */
import { useMemo } from "react";
import { AbsoluteFill, type CalculateMetadataFunction } from "remotion";
import { deviceBox, FlatDevice, type Frame, fitScale } from "./edicion/Device";
import { useFaces } from "./edicion/fonts";
import { type Ground, INK, ON } from "./edicion/ink";
import { Disc, Folio, Halftone, Record } from "./edicion/Print";
import { loadTrack, outLength, Recording, type Track } from "./edicion/Recording";

export const FPS = 60;
export const W = 1600;
export const H = 1000;

export type { Track } from "./edicion/Recording";
export type ClipProps = { name: string; tracks?: Track[] };

/** the folio's words for each clip, in the README's order */
export const CLIP_WORDS: Record<string, string> = {
  compose: "Compose the night",
  booth: "The Booth",
  build: "Build by hand",
  search: "Find a song",
  "ai-edit": "Edit in words",
  rooms: "Two DJs, one room",
  share: "Share a night",
};

export const calculateClipMetadata: CalculateMetadataFunction<ClipProps> = async ({ props }) => {
  const main = await loadTrack(props.name);
  const tracks = [main, ...(main.pair ? [await loadTrack(main.pair)] : [])];
  return {
    durationInFrames: Math.ceil((outLength(main) / 1000) * FPS),
    props: { ...props, tracks },
  };
};

/** the phone's status bar, in points: a phone capture is taken without its room and the frame draws it */
export const STATUS_PT = 54;
const FRAME: Record<Track["kind"], Frame> = { desktop: "window", tablet: "tablet", phone: "phone" };
/** the frame a recording is shown in: a window for a laptop's, the flat device for a touch screen's */
export const screenOf = (t: Track, desktop: Frame = "window") => ({
  frame: t.kind === "desktop" ? desktop : FRAME[t.kind],
  sw: t.width,
  sh: t.height + (t.kind === "phone" ? STATUS_PT : 0),
  status: t.kind === "phone" ? STATUS_PT : 0,
});

const TOP = 104;
const PAD = 60;
/** a frame on the page: its outer box's top left, px per point, and the size of the capture in it */
type Place = { x: number; y: number; k: number; w: number; h: number };
function places(tracks: Track[]): Place[] {
  const at = (t: Track, x0: number, w: number): Place => {
    const s = screenOf(t);
    const k = fitScale(s.frame, s.sw, s.sh, w, H - TOP - PAD);
    const b = deviceBox(s.frame, s.sw, s.sh);
    return {
      x: x0 + (w - b.w * k) / 2,
      y: TOP + (H - TOP - PAD - b.h * k) / 2,
      k,
      w: t.width * k,
      h: t.height * k,
    };
  };
  if (tracks.length === 2) return [at(tracks[0]!, 70, 1080), at(tracks[1]!, 1190, 340)];
  return [at(tracks[0]!, 90, W - 180)];
}

export const Clip = ({ name, tracks }: ClipProps) => {
  const ready = useFaces();
  const ts = tracks ?? [];
  const main = ts[0];
  const pl = useMemo(() => places(ts), [ts]);
  const ground: Ground = main?.dark ? "ink" : "paper";
  if (!main || !ready) return <AbsoluteFill style={{ background: ON[ground].bg }} />;
  const names = Object.keys(CLIP_WORDS);
  const first = pl[0]!;
  const s0 = screenOf(main);
  const b0 = deviceBox(s0.frame, s0.sw, s0.sh);
  return (
    <AbsoluteFill style={{ background: ON[ground].bg, overflow: "hidden" }}>
      {ground === "paper" ? (
        <>
          <Halftone
            x={0}
            y={H * 0.6}
            w={W}
            h={H * 0.4}
            color="rgba(11,10,16,.15)"
            dot={10}
            fade="linear-gradient(to top,#000,transparent 88%)"
          />
          <Disc cx={W - 30} cy={H * 0.44} r={165} color={INK.rose} />
        </>
      ) : (
        <Record cx={first.x + 20} cy={first.y + b0.h * first.k} r={230} />
      )}
      {ts.map((t, i) => {
        const s = screenOf(t);
        const p = pl[i]!;
        return (
          <FlatDevice
            key={t.name}
            frame={s.frame}
            sw={s.sw}
            sh={s.sh}
            k={p.k}
            x={p.x}
            y={p.y}
            ground={ground}
            dark={t.dark}
            status={s.status}
            band={s.status ? (t.bg ?? (t.dark ? "#000" : "#f2f2f7")) : undefined}
          >
            <Recording track={t} w={p.w} h={p.h} zoom={ts.length > 1 ? "none" : "auto"} />
          </FlatDevice>
        );
      })}
      <Folio
        W={W}
        top={44}
        margin={60}
        size={19}
        ground={ground}
        left={CLIP_WORDS[name] ?? name}
        right={names.includes(name) ? `Nº ${names.indexOf(name) + 1} / ${names.length}` : undefined}
      />
    </AbsoluteFill>
  );
};
