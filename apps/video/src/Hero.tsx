/**
 * "Hero": the README's opening animation, a page of the print look (docs/store/ART_DIRECTION.md). Warm paper, the
 * folio line, the line "A milonga, built the way a DJ builds it." in the display face, and a flat laptop with the
 * app on its screen beside a shellac record and a rose disc. The page holds, the camera goes in until the laptop
 * fills the frame, and the app recording (public/raw/hero.{mp4,json}, from `pnpm media:hero`) plays on the screen
 * with the cursor and clicks drawn over it, the camera still (a GIF pays for every pixel that moves). Then the
 * opening page is pushed back in from the right: the last frame is the first, so the GIF loops without a jump.
 */
import { AbsoluteFill, type CalculateMetadataFunction, useCurrentFrame } from "remotion";
import { deviceBox, FlatDevice, fitScale } from "./edicion/Device";
import { useFaces } from "./edicion/fonts";
import { INK, inOut } from "./edicion/ink";
import { Deck, Disc, Folio, Halftone, Headline, Record } from "./edicion/Print";
import { loadTrack, outLength, Recording, type Track } from "./edicion/Recording";
import { HERO_FPS, HERO_H, HERO_W, INTRO, OUTRO, PUSH_IN, PUSH_OUT } from "./hero-timing";

export { HERO_FPS, HERO_H, HERO_W } from "./hero-timing";

const W = HERO_W;
const H = HERO_H;
const HEADLINE = "A *milonga,*\nbuilt the way\na DJ builds it.";
const DECK = "Tandas, cortinas and the arc of the night, composed in one tap and played from the Booth.";

export type HeroProps = { name: string; track?: Track };

export const calculateHeroMetadata: CalculateMetadataFunction<HeroProps> = async ({ props }) => {
  const track = await loadTrack(props.name);
  return {
    durationInFrames: Math.ceil((INTRO + outLength(track) / 1000 + OUTRO) * HERO_FPS),
    props: { ...props, track },
  };
};

const M = 84;
const TEXT_W = 560;
/** the laptop on the opening page, and the camera's move that brings it to fill the frame */
function stage(t: Track) {
  const area = { x: M + TEXT_W + 50, y: 190, w: W - M - (M + TEXT_W + 50) + 40, h: H - 190 - 110 };
  const k = fitScale("laptop", t.width, t.height, area.w, area.h);
  const b = deviceBox("laptop", t.width, t.height);
  const x = area.x + (area.w - b.w * k) / 2;
  const y = area.y + (area.h - b.h * k) / 2;
  // in: the lid as wide as the frame allows, the base's lip just inside the bottom edge
  const z = Math.min((W * 0.985) / (b.lidW * k), (H * 0.975) / (b.h * k));
  return { k, x, y, b, z, cx: x + (b.w * k) / 2, cy: y + (b.h * k) / 2 };
}

function Page({ track, ready, live }: { track: Track; ready: boolean; live: boolean }) {
  const s = stage(track);
  const sw = track.width * s.k;
  const sh = track.height * s.k;
  return (
    <AbsoluteFill style={{ background: INK.paper }}>
      <Halftone
        x={0}
        y={H * 0.6}
        w={W}
        h={H * 0.4}
        color="rgba(11,10,16,.17)"
        dot={12}
        fade="linear-gradient(to top,#000,transparent 88%)"
      />
      <Disc cx={s.x + s.b.w * s.k * 0.93} cy={s.y + 30} r={210} color={INK.rose} />
      <Record cx={s.x + 36} cy={s.y + s.b.h * s.k + 10} r={250} />
      <FlatDevice
        frame="laptop"
        sw={track.width}
        sh={track.height}
        k={s.k}
        x={s.x}
        y={s.y}
        ground="paper"
        dark={track.dark}
      >
        <Recording track={track} w={sw} h={sh} from={live ? Math.round(INTRO * HERO_FPS) : 1e9} />
      </FlatDevice>
      <Folio W={W} top={74} margin={M} size={24} ground="paper" left="Tango DJ" right="iPhone · iPad · Mac" />
      <div style={{ position: "absolute", left: M, top: 250, width: TEXT_W }}>
        <Headline text={HEADLINE} w={TEXT_W} h={420} max={150} ground="paper" ready={ready} />
        <Deck size={31} ground="paper" style={{ marginTop: 34, maxWidth: TEXT_W * 0.96 }}>
          {DECK}
        </Deck>
      </div>
    </AbsoluteFill>
  );
}

export const Hero = ({ track }: HeroProps) => {
  const frame = useCurrentFrame();
  const ready = useFaces();
  if (!track || !ready) return <AbsoluteFill style={{ background: INK.paper }} />;
  const t = frame / HERO_FPS;
  const rec = outLength(track) / 1000;
  const s = stage(track);
  const tr = t - INTRO - rec;
  // the camera: on the page, then in on the laptop
  const e = inOut((t - (INTRO - PUSH_IN)) / PUSH_IN);
  const z = 1 + (s.z - 1) * e;
  const cx = W / 2 + (s.cx - W / 2) * e;
  const cy = H / 2 + (s.cy - H / 2) * e;
  const out = inOut(tr / PUSH_OUT);
  return (
    <AbsoluteFill style={{ background: INK.paper, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `translateX(${-out * W}px)` }}>
        <AbsoluteFill
          style={{
            transformOrigin: "0 0",
            transform: `translate(${W / 2}px, ${H / 2}px) scale(${z}) translate(${-cx}px, ${-cy}px)`,
          }}
        >
          <Page track={track} ready={ready} live />
        </AbsoluteFill>
      </AbsoluteFill>
      {tr > 0 ? (
        <AbsoluteFill style={{ transform: `translateX(${(1 - out) * W}px)` }}>
          <Page track={track} ready={ready} live={false} />
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
