/**
 * A real screen recording on a screen: the raw capture of the Recorder (apps/web/scripts/media/recorder.ts:
 * `<name>.mp4` at 60 fps and 2× pixels, `<name>.json` with the cursor's eased path, the clicks, the focus points and
 * the waits to compress) played back with the waits shortened, the cursor (or a finger's touch) and the click
 * ripples drawn over it. `zoom: "inside"` moves a camera inside the screen: it eases in on what is being used and
 * back out, as a person leans in, while the device around it stays put.
 */
import { useMemo } from "react";
import { Freeze, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { INK } from "./ink";

import { autoFocus, cursorAt, outLength, type Piece, pieces, type Track, toSrc } from "./track";

export * from "./track";

export const loadTrack = async (name: string) =>
  (await (await fetch(staticFile(`raw/${name}.json`))).json()) as Track;

function Arrow({ press, size }: { press: number; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{
        position: "absolute",
        left: -size / 6,
        top: -size / 10,
        transform: `scale(${1 - press * 0.18})`,
        transformOrigin: `${size / 6}px ${size / 10}px`,
        filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))",
      }}
    >
      <path
        d="M5 3l14 8.2-6.1 1.3 3.7 7.1-2.6 1.3-3.6-7.1L5 18.6z"
        fill="#111"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** where a recording's CSS px land on the stage: x, y of its top left and px per CSS px */
export type Place = { x: number; y: number; s: number };

/** the cursor (or a finger's touch, shown round a tap) and the click ripples, in the brand's rose */
export function Pointer({
  t,
  place,
  src,
  scale = 1,
}: {
  t: Track;
  place: Place;
  src: number;
  scale?: number;
}) {
  const p = cursorAt(t, src);
  const x = place.x + p.x * place.s;
  const y = place.y + p.y * place.s;
  let press = 0;
  const ripples: React.ReactNode[] = [];
  for (const c of t.clicks) {
    const dtm = src - c.t;
    if (dtm > -140 && dtm < 0) press = Math.max(press, 1 + dtm / 140);
    if (dtm >= 0 && dtm < 180) press = Math.max(press, 1 - dtm / 180);
    if (dtm >= 0 && dtm < 600) {
      const k = dtm / 600;
      const e = 1 - (1 - k) ** 3;
      const r = (8 + e * (t.pointer === "touch" ? 46 : 38)) * scale;
      ripples.push(
        <div
          key={c.t}
          style={{
            position: "absolute",
            left: place.x + c.x * place.s - r,
            top: place.y + c.y * place.s - r,
            width: r * 2,
            height: r * 2,
            borderRadius: r,
            border: `${3 * scale}px solid ${INK.roseOnInk}`,
            background: "rgba(224,85,122,.18)",
            opacity: 1 - k,
          }}
        />,
      );
    }
  }
  if (t.pointer === "touch") {
    // a finger shows only around a tap
    const near = t.clicks.map((c) => src - c.t).find((d) => d > -260 && d < 320);
    const o = near === undefined ? 0 : near < 0 ? 1 + near / 260 : 1 - near / 320;
    const d = 44 * scale;
    return (
      <>
        {ripples}
        <div
          style={{
            position: "absolute",
            left: x - d / 2,
            top: y - d / 2,
            width: d,
            height: d,
            borderRadius: d / 2,
            background: "rgba(255,255,255,.55)",
            border: `${2 * scale}px solid rgba(0,0,0,.25)`,
            opacity: Math.max(0, o),
            transform: `scale(${1 - press * 0.15})`,
          }}
        />
      </>
    );
  }
  return (
    <>
      {ripples}
      <div style={{ position: "absolute", left: x, top: y }}>
        <Arrow press={press} size={30 * scale} />
      </div>
    </>
  );
}

/** the recording's frames, the compressed waits played fast; fills a w × h box */
export function Footage({ track, w, h }: { track: Track; w: number; h: number }) {
  const { fps } = useVideoConfig();
  const ps = useMemo(() => pieces(track), [track]);
  return (
    <>
      {ps.map((p) => {
        const from = Math.round((p.out0 / 1000) * fps);
        const dur = Math.max(1, Math.round((p.out1 / 1000) * fps) - from);
        return (
          <Sequence key={p.out0} from={from} durationInFrames={dur} layout="none">
            <OffthreadVideo
              src={staticFile(`raw/${track.name}.mp4`)}
              trimBefore={Math.round((p.src0 / 1000) * fps)}
              playbackRate={(p.src1 - p.src0) / (p.out1 - p.out0)}
              muted
              style={{ position: "absolute", left: 0, top: 0, width: w, height: h, display: "block" }}
            />
          </Sequence>
        );
      })}
    </>
  );
}

type Cam = { x: number; y: number; z: number };
/**
 * The camera inside the screen: a critically damped follow of the focus points (CSS px of the page), frame by frame
 * from the recording's first, so any frame is the same in every render. `floor` is the least zoom (a tall cut of a
 * wide page stays in on the cursor), `gain` scales the recorded zooms.
 */
function insideCamera(
  t: Track,
  ps: Piece[],
  frames: number,
  fps: number,
  floor: number,
  gain: number,
  focus: Track["focus"],
): Cam[] {
  const out: Cam[] = [];
  let x = t.width / 2;
  let y = t.height / 2;
  let z = floor;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  const k = 30;
  const d = 2 * Math.sqrt(k);
  const dt = 1 / fps;
  for (let f = 0; f < frames; f++) {
    const src = toSrc(ps, (f / fps) * 1000);
    const fo = [...focus].reverse().find((p) => p.t <= src) ?? focus[0] ?? { x, y, zoom: 1 };
    const wide = fo.zoom <= 1.001;
    const tz = Math.max(floor, wide ? 1 : 1 + (fo.zoom - 1) * gain);
    const at = wide && tz > 1 ? cursorAt(t, src) : fo;
    const hw = t.width / (2 * tz);
    const hh = t.height / (2 * tz);
    const tx = Math.min(t.width - hw, Math.max(hw, at.x));
    const ty = Math.min(t.height - hh, Math.max(hh, at.y));
    for (let s = 0; s < 4; s++) {
      const h = dt / 4;
      vx += (k * (tx - x) - d * vx) * h;
      vy += (k * (ty - y) - d * vy) * h;
      vz += (k * (tz - z) - d * vz) * h;
      x += vx * h;
      y += vy * h;
      z += vz * h;
    }
    // the page's edges never come inside the screen, whatever the spring is doing
    const zz = Math.max(1, z);
    const cw = t.width / (2 * zz);
    const ch = t.height / (2 * zz);
    out.push({
      x: Math.min(t.width - cw, Math.max(cw, x)),
      y: Math.min(t.height - ch, Math.max(ch, y)),
      z: zz,
    });
  }
  return out;
}

/**
 * A recording filling a w × h screen, with the pointer over it. It starts at frame `from` of the timeline it is in
 * (negative: already running) and holds its first frame before that and its last frame after its end, so a page
 * can show the screen before the recording starts and after it is over.
 */
export function Recording({
  track,
  w,
  h,
  zoom = "none",
  autoZoom = 1.7,
  floor = 1,
  gain = 1,
  pointer = true,
  from = 0,
}: {
  track: Track;
  w: number;
  h: number;
  /** "inside": the recorder's own focus points; "auto": zooms planned from the events (autoFocus) */
  zoom?: "none" | "inside" | "auto";
  autoZoom?: number;
  floor?: number;
  gain?: number;
  pointer?: boolean;
  from?: number;
}) {
  const now = useCurrentFrame() - from;
  const { fps } = useVideoConfig();
  const ps = useMemo(() => pieces(track), [track]);
  const total = Math.ceil((outLength(track) / 1000) * fps) + 1;
  // two frames short of the end: the last piece's frames are rounded, and a frame past them would be empty
  const frame = Math.min(Math.max(0, now), Math.max(0, Math.round((outLength(track) / 1000) * fps) - 2));
  const cam = useMemo(
    () =>
      zoom === "none"
        ? null
        : insideCamera(
            track,
            ps,
            total,
            fps,
            floor,
            gain,
            zoom === "auto" ? autoFocus(track, autoZoom) : track.focus,
          ),
    [zoom, track, ps, total, fps, floor, gain, autoZoom],
  );
  // motion blur on a zoom: the faster the camera moves, the softer the frame (a shutter's smear, approximated)
  const prev = cam?.[Math.max(0, Math.min(frame, cam.length - 1) - 1)];
  const here = cam?.[Math.min(frame, cam.length - 1)];
  const speed =
    prev && here
      ? (Math.hypot(here.x - prev.x, here.y - prev.y) * (w / track.width) * here.z +
          Math.abs(here.z - prev.z) * w * 0.5) *
        (fps / 60)
      : 0;
  const blur = Math.min(2, Math.max(0, speed - 5) * 0.06);
  const s = w / track.width;
  const c = cam?.[Math.min(Math.max(0, frame), cam.length - 1)] ?? {
    x: track.width / 2,
    y: track.height / 2,
    z: 1,
  };
  const src = toSrc(ps, (Math.max(0, frame) / fps) * 1000);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: w,
          height: h,
          transformOrigin: "0 0",
          transform: `translate(${w / 2}px, ${h / 2}px) scale(${c.z}) translate(${-c.x * s}px, ${-c.y * s}px)`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined,
          }}
        >
          <Freeze frame={frame}>
            <Footage track={track} w={w} h={h} />
          </Freeze>
        </div>
        {pointer && now >= 0 ? (
          <Pointer t={track} place={{ x: 0, y: 0, s }} src={src} scale={Math.max(0.8, s) / Math.sqrt(c.z)} />
        ) : null}
      </div>
    </div>
  );
}
