/**
 * The launch video (`pnpm video` → media/video/launch.mp4, 16:9, and launch-vertical.mp4, 9:16), in the print look
 * of the store creative (docs/store/ART_DIRECTION.md). What it shows is the app: real recordings from `pnpm media`
 * (public/raw/<clip>.{mp4,json}) on flat devices, one page of the print job per feature, each with a headline
 * printed in. Three short generated shots (Higgsfield; public/atmos/*.mp4: a record under a needle, hands on a
 * mixer, a milonga's floor from the knees down) open it and bridge its parts, screened as halftones in the two inks
 * (edicion/Graded.tsx): they frame the recordings and never stand in for a screen. docs/VIDEO.md has the pipeline.
 */
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  Img,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import lockup from "../../../brand/lockup.svg";
import lockupMono from "../../../brand/lockup-mono.svg";
import { screenOf } from "./Clip";
import { useFaces } from "./edicion/fonts";
import { Graded } from "./edicion/Graded";
import { type Ground, INK, inOut, ON, press } from "./edicion/ink";
import { familyOf, PrintPage, Push } from "./edicion/Page";
import { Deck, Grain, Headline, Label, Record, Typed } from "./edicion/Print";
import { loadTrack, outLength, Recording, type Track } from "./edicion/Recording";

export const LAUNCH_FPS = 30;
const S = (seconds: number) => Math.round(seconds * LAUNCH_FPS);
/** a page is pushed in over this many frames */
const PUSH = S(0.45);

type Atmos = {
  kind: "atmos";
  src: string;
  frames: number;
  ground: Ground;
  kicker: string;
  headline: string;
  note?: string;
  /** the panel of type: beside the picture (wide) or under it (tall) */
  side: "left" | "right";
  position?: string;
  lockup?: boolean;
};
type Page = {
  kind: "page";
  clip: string;
  frames: number;
  /** where in the clip the page starts, s; "tail": so that the clip's end is the page's */
  from: number | "tail";
  ground: Ground;
  kicker: string;
  headline: string;
  deck: string;
  flip?: boolean;
};
type Outro = { kind: "outro"; frames: number };
type Scene = Atmos | Page | Outro;

export const SCENES: Scene[] = [
  {
    kind: "atmos",
    src: "atmos/record.mp4",
    frames: S(3.6),
    ground: "paper",
    kicker: "Tango DJ",
    headline: "A *milonga,*\nbuilt the way\na DJ builds it.",
    note: "iPhone · iPad · Mac",
    side: "left",
    position: "70% 50%",
    lockup: true,
  },
  {
    kind: "page",
    clip: "compose",
    frames: S(5.6),
    from: 0.9,
    ground: "paper",
    kicker: "Compose",
    headline: "Tonight's\nmilonga, drafted\nin *one tap*",
    deck: "Tandas, cortinas and the arc of the night, scored against the house rules.",
  },
  {
    kind: "page",
    clip: "booth",
    frames: S(5.4),
    from: 0,
    ground: "ink",
    kicker: "The Booth",
    headline: "Then play it\nfrom the\n*Booth*",
    deck: "The song, the tanda, the time left, and how the floor took it.",
    flip: true,
  },
  {
    kind: "atmos",
    src: "atmos/mixer.mp4",
    frames: S(2.5),
    ground: "ink",
    kicker: "Transitions",
    headline: "Hear every\n*transition*\nbefore the\nfloor does",
    side: "right",
    position: "30% 50%",
  },
  {
    kind: "page",
    clip: "booth",
    frames: S(4.8),
    from: "tail",
    ground: "ink",
    kicker: "Transitions",
    headline: "Cut, fade\nor *cross*",
    deck: "Both waveforms, the cortina between them, set in two taps.",
  },
  {
    kind: "page",
    clip: "build",
    frames: S(4.6),
    from: 0.2,
    ground: "paper",
    kicker: "Build by hand",
    headline: "Or build it\n*by hand*",
    deck: "A guide beside you, and a reason for every suggestion.",
    flip: true,
  },
  {
    kind: "page",
    clip: "search",
    frames: S(4.6),
    from: 0.2,
    ground: "paper",
    kicker: "Library",
    headline: "Search that\nforgives\na *typo*",
    deck: "Orchestra, singer, year, in any order.",
  },
  {
    kind: "atmos",
    src: "atmos/floor.mp4",
    frames: S(2.5),
    ground: "rose",
    kicker: "Rooms",
    headline: "Two DJs,\n*one night*",
    side: "left",
    position: "50% 60%",
  },
  {
    kind: "page",
    clip: "rooms",
    frames: S(5.6),
    from: "tail",
    ground: "paper",
    kicker: "Rooms",
    headline: "Every edit,\non *both*\nscreens",
    deck: "One makes the room, the other joins by its code.",
    flip: true,
  },
  { kind: "outro", frames: S(3.4) },
];
export const LAUNCH_FRAMES = SCENES.reduce((n, s) => n + s.frames, 0);

export type LaunchProps = { tracks?: Record<string, Track> };

export const calculateLaunchMetadata: CalculateMetadataFunction<LaunchProps> = async ({ props }) => {
  const tracks: Record<string, Track> = {};
  for (const s of SCENES) {
    if (s.kind !== "page" || tracks[s.clip]) continue;
    const t = await loadTrack(s.clip);
    tracks[s.clip] = t;
    if (t.pair) tracks[t.pair] = await loadTrack(t.pair);
  }
  return { durationInFrames: LAUNCH_FRAMES, props: { ...props, tracks } };
};

/** a generated shot, printed, with a panel of type cut into the frame */
function Plate({ s, ready, first }: { s: Atmos; ready: boolean; first: boolean }) {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const wide = familyOf(W, H) === "wide";
  const t = frame / fps;
  // the very first page opens on the picture alone; the panel comes in after a beat
  const inP = first ? press((t - 0.7) / 0.6) : 1;
  const pw = wide ? Math.round(W * 0.43) : W;
  const ph = wide ? H : Math.round(H * 0.42);
  const px = wide ? (s.side === "left" ? -(1 - inP) * pw : W - pw + (1 - inP) * pw) : 0;
  const py = wide ? 0 : H - ph + (1 - inP) * ph;
  const c = ON[s.ground];
  const m = Math.round((wide ? H : W) * 0.06);
  const label = (wide ? H : W) * 0.024;
  const drift = 1.04 + 0.05 * (frame / s.frames);
  const type = first ? (t - 1.05) / 0.8 : (t - 0.1) / 0.7;
  const lockH = wide ? H * 0.085 : W * 0.085;
  return (
    <AbsoluteFill style={{ background: INK.ink, overflow: "hidden" }}>
      <Graded
        src={s.src}
        w={wide ? W - (first ? 0 : pw) : W}
        h={wide ? H : H - (first ? 0 : ph)}
        dot={Math.round(Math.min(W, H) * 0.0085)}
        position={s.position}
        scale={drift}
        style={{ left: wide && s.side === "left" ? (first ? inP * pw * 0.62 : pw) : 0 }}
      />
      <div
        style={{
          position: "absolute",
          left: px,
          top: py,
          width: pw,
          height: ph,
          background: c.bg,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: m,
            top: m,
            width: pw - 2 * m,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingBottom: label * 0.7,
            borderBottom: `${Math.max(3, Math.round(label * 0.16))}px solid ${c.rule}`,
          }}
        >
          {s.lockup ? (
            <Img src={lockup} style={{ height: lockH, display: "block" }} />
          ) : (
            <Label size={label} ground={s.ground}>
              {s.kicker}
            </Label>
          )}
          {s.lockup ? (
            <Typed size={label * 0.86} color={c.muted}>
              {s.kicker}
            </Typed>
          ) : null}
        </div>
        <div
          style={{
            position: "absolute",
            left: m,
            bottom: m * (wide ? 1.3 : 1),
            width: pw - 2 * m,
          }}
        >
          <Headline
            text={s.headline}
            w={pw - 2 * m}
            h={ph * (wide ? 0.5 : 0.52)}
            max={(wide ? H : W) * 0.15}
            ground={s.ground}
            p={type}
            ready={ready}
          />
          {s.note ? (
            <Typed
              size={label}
              color={c.muted}
              style={{ marginTop: label * 1.6, opacity: press(type - 0.8) }}
            >
              {s.note}
            </Typed>
          ) : null}
        </div>
        <Grain dark={s.ground === "ink"} />
      </div>
    </AbsoluteFill>
  );
}

/** a feature's page: the recording on its device (and, for a room, the second DJ's phone beside it) */
function Feature({ s, tracks, ready }: { s: Page; tracks: Record<string, Track>; ready: boolean }) {
  const { width: W, height: H, fps } = useVideoConfig();
  const t = tracks[s.clip];
  if (!t) return null;
  const pair = t.pair ? tracks[t.pair] : undefined;
  const tall = familyOf(W, H) !== "wide";
  const len = Math.round((outLength(t) / 1000) * fps);
  const offset = s.from === "tail" ? Math.max(0, len - (s.frames - 6)) : Math.round(s.from * fps);
  // the clip starts moving once the page has landed
  const from = (s.from === "tail" ? 0 : PUSH) - offset;
  const sc = screenOf(t);
  return (
    <PrintPage
      ground={s.ground}
      kicker={s.kicker}
      headline={s.headline}
      deck={s.deck}
      flip={s.flip}
      ready={ready}
      device={{
        ...sc,
        dark: t.dark,
        band: sc.status ? (t.bg ?? "#f2f2f7") : undefined,
      }}
      second={
        pair
          ? {
              device: {
                ...screenOf(pair),
                dark: pair.dark,
                band: pair.bg ?? "#f2f2f7",
              },
              children: (w, h) => <Recording track={pair} w={w} h={h} from={from} />,
            }
          : undefined
      }
    >
      {(w, h) => (
        <Recording
          track={t}
          w={w}
          h={h}
          from={from}
          zoom={pair ? "none" : "auto"}
          autoZoom={tall ? 1.9 : 1.6}
          floor={tall ? 1.5 : 1}
        />
      )}
    </PrintPage>
  );
}

function Outro({ ready }: { ready: boolean }) {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const wide = familyOf(W, H) === "wide";
  const t = frame / fps;
  const u = wide ? H : W;
  const c = ON.rose;
  const inP = press((t - 0.35) / 0.6);
  return (
    <AbsoluteFill style={{ background: c.bg, overflow: "hidden" }}>
      <Record
        cx={wide ? W * 0.1 : W * 0.5}
        cy={wide ? H * 0.98 : H * 1.02}
        r={u * (wide ? 0.42 : 0.46)}
        turn={frame * 1.4}
      />
      <div
        style={{
          position: "absolute",
          left: wide ? W * 0.4 : W * 0.08,
          top: wide ? H * 0.2 : H * 0.14,
          width: wide ? W * 0.54 : W * 0.84,
        }}
      >
        <Img
          src={lockupMono}
          style={{
            width: u * 0.52,
            display: "block",
            opacity: inP,
            transform: `translateY(${(1 - inP) * u * 0.02}px)`,
          }}
        />
        <div style={{ height: Math.max(4, u * 0.006), background: c.rule, margin: `${u * 0.05}px 0` }} />
        <Headline
          text={"Play the night\nyou *meant* to."}
          w={wide ? W * 0.54 : W * 0.84}
          h={u * 0.3}
          max={u * 0.13}
          ground="rose"
          p={(t - 0.6) / 0.8}
          ready={ready}
        />
        <Deck size={u * 0.034} ground="rose" p={(t - 1.3) / 0.4} style={{ marginTop: u * 0.04 }}>
          For tango DJs, on iPhone, iPad and Mac.
        </Deck>
      </div>
      <Grain />
    </AbsoluteFill>
  );
}

export const Launch = ({ tracks }: LaunchProps) => {
  const ready = useFaces();
  if (!ready || !tracks) return <AbsoluteFill style={{ background: INK.paper }} />;
  let at = 0;
  return (
    <AbsoluteFill style={{ background: INK.ink }}>
      {SCENES.map((s, i) => {
        const from = at;
        at += s.frames;
        const last = i === SCENES.length - 1;
        return (
          <Sequence key={`${s.kind}-${from}`} from={from} durationInFrames={s.frames + (last ? 0 : PUSH)}>
            <Pushed frames={s.frames} first={i === 0} last={last}>
              {s.kind === "atmos" ? (
                <Plate s={s} ready={ready} first={i === 0} />
              ) : s.kind === "page" ? (
                <Feature s={s} tracks={tracks} ready={ready} />
              ) : (
                <Outro ready={ready} />
              )}
            </Pushed>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

/** a scene pushed in from the right, and out to the left when the next one comes */
function Pushed({
  frames,
  first,
  last,
  children,
}: {
  frames: number;
  first: boolean;
  last: boolean;
  children: React.ReactNode;
}) {
  const frame = useCurrentFrame();
  return (
    <Push enter={first ? 1 : inOut(frame / PUSH)} exit={last ? 0 : inOut((frame - frames) / PUSH)}>
      {children}
    </Push>
  );
}
