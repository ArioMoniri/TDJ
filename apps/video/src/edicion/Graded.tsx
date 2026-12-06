/**
 * Generated atmosphere, printed. The launch video opens and bridges on a few short shots made with Higgsfield (a
 * record under a needle, a milonga's floor from the knees down, hands on a mixer: public/atmos/*.mp4, no people who
 * can be recognised, no words, no marks). They are never shown as footage: each frame is screened as a halftone and
 * printed in the two inks on the paper, with the picture itself laid over it thin, so it sits in the same print job
 * as the type and the devices. They frame the app's recordings and never stand in for a screen.
 */
import type { CSSProperties } from "react";
import { OffthreadVideo, staticFile } from "remotion";
import { INK } from "./ink";

export function Graded({
  src,
  w,
  h,
  dot = 9,
  tone = 0.6,
  position = "50% 50%",
  scale = 1,
  startFrom = 0,
  rate = 1,
  style,
}: {
  /** relative to public/, e.g. "atmos/record.mp4" */
  src: string;
  w: number;
  h: number;
  /** the screen's pitch, px */
  dot?: number;
  /** how much of the continuous picture shows through the screen, 0..1 */
  tone?: number;
  position?: string;
  scale?: number;
  startFrom?: number;
  rate?: number;
  style?: CSSProperties;
}) {
  const fill: CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: position,
    transform: scale === 1 ? undefined : `scale(${scale})`,
  };
  const video = (filter: string, extra?: CSSProperties) => (
    <OffthreadVideo
      src={staticFile(src)}
      trimBefore={startFrom}
      playbackRate={rate}
      muted
      style={{ ...fill, filter, ...extra }}
    />
  );
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: w,
        height: h,
        overflow: "hidden",
        isolation: "isolate",
        ...style,
      }}
    >
      {/* the screen: the picture, softened, through a field of soft dots, pushed to pure black and white */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "#fff",
          filter: "contrast(22)",
          overflow: "hidden",
        }}
      >
        {video(`grayscale(1) brightness(2.3) contrast(1.25) blur(${dot * 0.22}px)`)}
        <div
          style={{
            position: "absolute",
            inset: "-50%",
            background: `radial-gradient(circle at center, #000, #fff) 0 0 / ${dot}px ${dot}px`,
            mixBlendMode: "screen",
            transform: "rotate(22deg)",
          }}
        />
      </div>
      {/* the picture itself, thin, so a shape reads at a glance */}
      {video("grayscale(1) brightness(2) contrast(1.3)", { opacity: tone, mixBlendMode: "multiply" })}
      {/* the two inks: white becomes the paper, black the ink */}
      <div style={{ position: "absolute", inset: 0, background: INK.paper, mixBlendMode: "multiply" }} />
      <div style={{ position: "absolute", inset: 0, background: INK.ink, mixBlendMode: "lighten" }} />
    </div>
  );
}
