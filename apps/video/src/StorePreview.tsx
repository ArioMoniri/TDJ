/**
 * App Store app previews (`pnpm store:creative`): 15–30 s of the app in use, in the print look of the screenshots
 * beside them (docs/store/ART_DIRECTION.md). Every chapter is a real recording of the bundled app UI
 * (apps/desktop/store/creative/record.ts → public/raw/store-*.{mp4,json}) playing on the flat device it was taken
 * for, under the folio line and one headline; the camera inside the screen follows the taps. Nothing here is
 * generated footage and nothing is drawn behind the device but paper or ink: Apple's rule for a preview is the app
 * itself. An original synthesised bed plays under it (store/creative/audio.ts; no copyrighted music).
 * One composition, sized by its props: iPhone 886 × 1920, iPad 1200 × 1600, Mac 1920 × 1080.
 */
import type { CalculateMetadataFunction } from "remotion";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import lockup from "../../../brand/lockup.svg";
import lockupMono from "../../../brand/lockup-mono.svg";
import type { Frame } from "./edicion/Device";
import { useFaces } from "./edicion/fonts";
import { INK, ON, press } from "./edicion/ink";
import { PrintPage, Push, pushAt } from "./edicion/Page";
import { Folio, Grain, Headline, Typed } from "./edicion/Print";
import { loadTrack, Recording, type Track } from "./edicion/Recording";
import { PREVIEW_PUSH } from "./preview-timing";

export type StorePreviewProps = {
  width: number;
  height: number;
  fps: number;
  lang: string;
  intro: number;
  outro: number;
  outroWords: string;
  /** the device the recordings were taken for: its frame, its screen in points, its status bar's height */
  device: { frame: Frame; sw: number; sh: number; status: number };
  /** `rec`: the recording's name in public/raw; `words`: the headline, `*accent*` marks one run */
  chapters: Array<{ rec: string; kicker: string; words: string; frames: number; dark: boolean }>;
  audio?: string;
  tracks?: Record<string, Track>;
};

export const STORE_PREVIEW_DEFAULTS: StorePreviewProps = {
  width: 886,
  height: 1920,
  fps: 30,
  lang: "en",
  intro: 30,
  outro: 54,
  outroWords: "For tango DJs",
  device: { frame: "phone", sw: 440, sh: 956, status: 62 },
  chapters: [],
};

export const calculateStorePreview: CalculateMetadataFunction<StorePreviewProps> = async ({ props }) => {
  const tracks: Record<string, Track> = {};
  for (const c of props.chapters) tracks[c.rec] = await loadTrack(c.rec);
  return {
    width: props.width,
    height: props.height,
    fps: props.fps,
    durationInFrames: props.intro + props.outro + props.chapters.reduce((n, c) => n + c.frames, 0),
    props: { ...props, tracks },
  };
};

/** the opening and closing cards: the lockup on paper, then on rose with one line */
function Brand({ words, ready, ground }: { words?: string; ready: boolean; ground: "paper" | "rose" }) {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H);
  const c = ON[ground];
  const t = frame / fps;
  const p = press(t / 0.4);
  return (
    <AbsoluteFill style={{ background: c.bg, alignItems: "center", justifyContent: "center" }}>
      <Folio
        W={W}
        top={u * 0.07}
        margin={u * 0.06}
        size={u * 0.024}
        ground={ground}
        right="iPhone · iPad · Mac"
      />
      <Img
        src={ground === "rose" ? lockupMono : lockup}
        style={{ width: u * 0.56, opacity: p, transform: `translateY(${(1 - p) * u * 0.02}px)` }}
      />
      {words ? (
        <div style={{ marginTop: u * 0.07, width: W * 0.86, display: "flex", justifyContent: "center" }}>
          <Headline
            text={words}
            w={W * 0.86}
            h={u * 0.2}
            max={u * 0.105}
            ground={ground}
            align="center"
            p={(t - 0.2) / 0.6}
            ready={ready}
          />
        </div>
      ) : (
        <Typed size={u * 0.026} color={c.muted} style={{ marginTop: u * 0.06, opacity: p }}>
          Tango DJ
        </Typed>
      )}
      <Grain />
    </AbsoluteFill>
  );
}

export const StorePreview = (p: StorePreviewProps) => {
  const ready = useFaces();
  const frame = useCurrentFrame();
  if (!ready || !p.tracks) return <AbsoluteFill style={{ background: INK.paper }} />;
  const tracks = p.tracks;
  let at = p.intro;
  const n = p.chapters.length;
  return (
    <AbsoluteFill style={{ background: INK.paper }} lang={p.lang}>
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      <Sequence durationInFrames={p.intro + PREVIEW_PUSH}>
        <Push {...pushAt(frame, p.intro, PREVIEW_PUSH, true, false)}>
          <Brand ready={ready} ground="paper" />
        </Push>
      </Sequence>
      {p.chapters.map((c, i) => {
        const from = at;
        at += c.frames;
        const t = tracks[c.rec];
        if (!t) return null;
        return (
          <Sequence key={c.rec} from={from} durationInFrames={c.frames + PREVIEW_PUSH}>
            <Push {...pushAt(frame - from, c.frames, PREVIEW_PUSH, false, false)}>
              <PrintPage
                ground={c.dark ? "ink" : "paper"}
                kicker={c.kicker}
                folio={`Nº ${i + 1} / ${n}`}
                headline={c.words}
                device={{ ...p.device, dark: c.dark }}
                art="none"
                plain
                ready={ready}
              >
                {(w, h) => (
                  <Recording
                    track={t}
                    w={w}
                    h={h}
                    from={PREVIEW_PUSH}
                    zoom={p.device.frame === "phone" ? "none" : "auto"}
                    autoZoom={p.device.frame === "tablet" ? 1.35 : 1.6}
                  />
                )}
              </PrintPage>
            </Push>
          </Sequence>
        );
      })}
      <Sequence from={at} durationInFrames={p.outro}>
        <Push {...pushAt(frame - at, p.outro, PREVIEW_PUSH, false, true)}>
          <Brand words={p.outroWords} ready={ready} ground="rose" />
        </Push>
      </Sequence>
    </AbsoluteFill>
  );
};
