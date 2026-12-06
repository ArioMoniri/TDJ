/**
 * One page of the print job, moving: the folio line, a headline printed in, a sentence of deck, and a flat device
 * with a recording playing on its screen. Three layout families, as the store panels have: `wide` (16:9: type in a
 * column beside the device, the side alternating page by page), `portrait` (a tall phone frame: type above, the
 * device below) and `page` (3:4). The launch video and the App Store previews are both sequences of these pages.
 */
import type { ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { FlatDevice } from "./Device";
import { type Ground, INK, inOut, ON, press } from "./ink";
import { pageLayout, type ScreenSpec } from "./layout";
import { Deck, Disc, Folio, Grain, Halftone, Headline, Record } from "./Print";

export * from "./layout";

type Screen = (w: number, h: number) => ReactNode;

export interface PageProps {
  ground: Ground;
  /** the folio's words: left after `T-DJ /`, right in the typed face */
  kicker: string;
  folio?: string;
  /** `*accent*` marks one run; "\n" a line break the writer chose */
  headline: string;
  deck?: string;
  device: ScreenSpec;
  /** a second, smaller device standing in front of the first (two DJs in one room) */
  second?: { device: ScreenSpec; children: Screen };
  /** the type on the other side (wide) */
  flip?: boolean;
  art?: "record" | "disc" | "none";
  /** nothing behind the device but the ground (the App Store previews) */
  plain?: boolean;
  grain?: boolean;
  ready: boolean;
  /** the screen's content, for a box of w × h px */
  children: Screen;
}

const inner = (d: ScreenSpec, k: number) => ({
  w: d.sw * k,
  h: (d.sh - (d.band ? (d.status ?? 0) : 0)) * k,
});

export function PrintPage(p: PageProps) {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const L = pageLayout(W, H, p.device, p.flip, p.second?.device);
  const c = ON[p.ground];
  const t = frame / fps;
  const rise = press(t / 0.55);
  const s1 = inner(p.device, L.dev.k);
  const dw = L.box.w * L.dev.k;
  const dh = L.box.h * L.dev.k;
  const art = p.art ?? (p.ground === "ink" ? "record" : p.ground === "paper" ? "disc" : "none");
  const dot = Math.round(Math.min(W, H) * 0.011);
  const wide = L.fam === "wide";
  const lift = (q: number) => ({
    transform: `translateY(${(1 - q) * H * 0.035}px)`,
    opacity: Math.min(1, q * 1.6),
  });
  return (
    <div style={{ position: "absolute", inset: 0, background: c.bg, overflow: "hidden" }}>
      {p.ground === "paper" && !p.plain ? (
        <Halftone
          x={0}
          y={H * 0.62}
          w={W}
          h={H * 0.38}
          color="rgba(11,10,16,.17)"
          dot={dot}
          fade="linear-gradient(to top,#000,transparent 88%)"
        />
      ) : null}
      {art === "disc" ? (
        <Disc
          cx={wide ? (p.flip ? L.dev.x + dw * 0.06 : L.dev.x + dw * 0.94) : W * 0.84}
          cy={wide ? L.dev.y + dh * 0.5 : L.dev.y + dh * 0.04}
          r={Math.min(W, H) * (wide ? 0.21 : 0.24) * (0.92 + 0.08 * rise)}
          color={p.ground === "ink" ? INK.roseOnInk : INK.rose}
        />
      ) : null}
      {art === "record" ? (
        <Record
          cx={wide ? (p.flip ? L.dev.x + dw * 0.97 : L.dev.x + dw * 0.03) : W * 0.12}
          cy={wide ? L.dev.y + dh * 0.94 : Math.min(H * 0.99, L.dev.y + dh + H * 0.1)}
          r={Math.min(W, H) * (wide ? 0.27 : 0.34)}
          turn={frame * 1.1}
        />
      ) : null}
      <FlatDevice
        frame={p.device.frame}
        sw={p.device.sw}
        sh={p.device.sh}
        k={L.dev.k}
        x={L.dev.x}
        y={L.dev.y}
        ground={p.ground}
        dark={p.device.dark}
        status={p.device.status}
        band={p.device.band}
        style={lift(rise)}
      >
        {p.children(s1.w, s1.h)}
      </FlatDevice>
      {p.second && L.dev2 ? (
        <FlatDevice
          frame={p.second.device.frame}
          sw={p.second.device.sw}
          sh={p.second.device.sh}
          k={L.dev2.k}
          x={L.dev2.x}
          y={L.dev2.y}
          ground={p.ground}
          dark={p.second.device.dark}
          status={p.second.device.status}
          band={p.second.device.band}
          style={lift(press((t - 0.12) / 0.55))}
        >
          {p.second.children(inner(p.second.device, L.dev2.k).w, inner(p.second.device, L.dev2.k).h)}
        </FlatDevice>
      ) : null}
      <Folio
        W={W}
        top={L.folioTop}
        margin={L.m}
        size={L.label}
        ground={p.ground}
        left={p.kicker}
        right={p.folio}
      />
      <div style={{ position: "absolute", left: L.text.x, top: L.text.y, width: L.text.w }}>
        <Headline
          text={p.headline}
          w={L.text.w}
          h={L.text.h}
          max={L.text.max}
          ground={p.ground}
          p={(t - 0.08) / 0.7}
          ready={p.ready}
        />
        {p.deck ? (
          <Deck size={L.deck} ground={p.ground} p={(t - 0.5) / 0.4} style={{ marginTop: L.deck * 0.75 }}>
            {p.deck}
          </Deck>
        ) : null}
      </div>
      {p.grain === false ? null : <Grain dark={p.ground === "ink"} />}
    </div>
  );
}

/**
 * Pages in a row, each pushed in from the right as the last one leaves to the left (one sheet, cut into pages):
 * `enter` 0..1 is how far this page has come in, `exit` 0..1 how far it has gone.
 */
export function Push({ enter, exit, children }: { enter: number; exit: number; children: ReactNode }) {
  const { width: W } = useVideoConfig();
  const x = (1 - enter) * W - exit * W;
  return <div style={{ position: "absolute", inset: 0, transform: `translateX(${x}px)` }}>{children}</div>;
}

/** how far a page of `frames` has come in and gone, for a push of `push` frames at each end */
export const pushAt = (frame: number, frames: number, push: number, first: boolean, last: boolean) => ({
  enter: first ? 1 : inOut(frame / push),
  exit: last ? 0 : inOut((frame - frames) / push),
});
