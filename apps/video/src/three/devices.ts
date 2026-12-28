/**
 * The device frames the README clips and stills sit in, as 3D renders (DeviceFrame.tsx renders each once to
 * public/frames/<kind>.png, `pnpm media:frames`): seen straight on with an orthographic camera, so the screen is an
 * exact rectangle, and the screen itself is a transparent hole the app's pixels show through.
 *
 * Our own models, from public sizes only (no product images or logos):
 * - phone: a 393 × 852 pt screen (6.1-inch class, 19.5:9), 55 pt screen corners, a thin even black border, a
 *   titanium band, a pill-shaped camera cutout, the action button and volume keys on the left, the side key on
 *   the right;
 * - tablet: an 1180 × 820 pt screen in landscape, an even black border, an aluminium edge, the camera on the long
 *   edge;
 * - laptop: drawn in 2D (scripts/desktop-frame.py): the whole lid, notch, hinge and the base's front edge.
 *
 * `FRAMES` gives each image's size and the screen's rectangle in image pixels; frames.ts uses it to lay out a frame
 * around any content rectangle.
 */
import { APP_H, BASE_H, LID_D, PANEL_TOP, PANEL_W, STRIP_H } from "./laptop";

export type FrameKind = "phone" | "tablet" | "desktop";
export type FrameMeta = {
  /** px per model unit in the image */
  scale: number;
  w: number;
  h: number;
  /** the hole, in image px */
  screen: { x: number; y: number; w: number; h: number; r: number };
  /** the body's outline, in image px (for the drop shadow) */
  body: { x: number; y: number; w: number; h: number; r: number };
  /** the model-space point at the image centre */
  centre: { x: number; y: number };
};

export const PHONE = { sw: 393, sh: 852, sr: 55, border: 6.6, band: 3.1, t: 8.3 };
export const TABLET = { sw: 1180, sh: 820, sr: 18, border: 19, band: 2.4, t: 6 };
const MARGIN = 6; // model units around the body (buttons stick out)

function flat(kind: "phone" | "tablet", scale: number): FrameMeta {
  const d = kind === "phone" ? PHONE : TABLET;
  const bw = d.sw + 2 * (d.border + d.band);
  const bh = d.sh + 2 * (d.border + d.band);
  const w = Math.round((bw + 2 * MARGIN) * scale);
  const h = Math.round((bh + 2 * MARGIN) * scale);
  return {
    scale,
    w,
    h,
    screen: {
      x: (w - d.sw * scale) / 2,
      y: (h - d.sh * scale) / 2,
      w: d.sw * scale,
      h: d.sh * scale,
      r: d.sr * scale,
    },
    body: {
      x: (w - bw * scale) / 2,
      y: (h - bh * scale) / 2,
      w: bw * scale,
      h: bh * scale,
      r: (d.sr + d.border + d.band) * scale,
    },
    centre: { x: 0, y: 0 },
  };
}

function laptop(scale: number): FrameMeta {
  // a 2D drawing (scripts/desktop-frame.py, keep the sizes in step): the whole lid seen straight on, the hinge,
  // and the base's front edge a little wider than the lid, with its thumb notch and feet
  const M = 0.3;
  const BASE_FRONT_W = 32.2;
  const LID_W = 31.26;
  const W = BASE_FRONT_W + 2 * M;
  const H = M + LID_D + 0.2 + BASE_H + 0.35;
  const appTop = M + PANEL_TOP + STRIP_H;
  return {
    scale,
    w: Math.round(W * scale),
    h: Math.round(H * scale),
    screen: { x: ((W - PANEL_W) / 2) * scale, y: appTop * scale, w: PANEL_W * scale, h: APP_H * scale, r: 0 },
    body: {
      x: ((W - LID_W) / 2) * scale,
      y: M * scale,
      w: LID_W * scale,
      h: (LID_D + 0.2 + BASE_H) * scale,
      r: 0.9 * scale,
    },
    centre: { x: 0, y: 0 },
  };
}

/** phone at 3 px/pt, tablet at 2 px/pt, laptop with its app area at 2560 px (the clips' 1280 pt at 2×) */
export const FRAMES: Record<FrameKind, FrameMeta> = {
  phone: flat("phone", 3),
  tablet: flat("tablet", 2),
  desktop: laptop(2560 / PANEL_W),
};
