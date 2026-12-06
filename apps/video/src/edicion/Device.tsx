/**
 * A device as a printer would draw it: flat, front on, in points (the store creative's own drawing, print.ts →
 * deviceHtml, as a component so a recording can play on its screen). `sw × sh` is the screen in points; the phone is
 * the 6.9" iPhone's border and band, the tablet the 13" iPad's, the laptop a window under a menu-bar strip with the
 * camera housing on a base seen from the front. The shadow is a halftone: the device's outline, moved down and
 * right, printed in dots.
 */
import type { CSSProperties, ReactNode } from "react";
import { deviceBox, type Frame, GEOM } from "./geometry";
import { dots, FACE, type Ground } from "./ink";

export * from "./geometry";

const BAND: Record<Ground, { band: string; edge: string }> = {
  paper: { band: "#26232B", edge: "rgba(255,255,255,.16)" },
  ink: { band: "#45414D", edge: "rgba(246,241,232,.30)" },
  rose: { band: "#1C1920", edge: "rgba(255,255,255,.14)" },
};
const STRIP = { light: "#F3EFEA", dark: "#0E0E12" } as const;

const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", display: "block", ...s });

/** 9:41, signal, Wi-Fi, battery, the Dynamic Island and the home indicator: what iOS draws over an app */
function Status({ phone, top, k, dark }: { phone: boolean; top: number; k: number; dark: boolean }) {
  const c = dark ? "#fff" : "#000";
  const fs = (phone ? 17 : 13) * k;
  const pad = (phone ? 34 : 22) * k;
  const y = phone ? (top - 37) / 2 + 2 : (top - 13) / 2;
  return (
    <>
      <div
        style={abs({
          inset: "0 0 auto 0",
          height: top * k,
          display: "flex",
          alignItems: phone ? "center" : "flex-start",
          justifyContent: "space-between",
          padding: `${phone ? 0 : y * k}px ${pad}px 0`,
          boxSizing: "border-box",
          color: c,
          font: `600 ${fs}px/1 ${FACE.system}`,
          letterSpacing: "-.01em",
        })}
      >
        <span style={phone ? { width: 110 * k, textAlign: "center" } : undefined}>9:41</span>
        <span style={{ display: "flex", ...(phone ? { width: 110 * k, justifyContent: "center" } : {}) }}>
          <svg viewBox="0 0 76 14" height={Math.round(fs * 0.78)} fill={c} aria-hidden="true">
            <rect x="0" y="9" width="3.2" height="5" rx="1" />
            <rect x="5" y="6.5" width="3.2" height="7.5" rx="1" />
            <rect x="10" y="4" width="3.2" height="10" rx="1" />
            <rect x="15" y="1.5" width="3.2" height="12.5" rx="1" />
            <path d="M31 3.6a10.6 10.6 0 0 1 7.6 3.1l1.3-1.4a12.6 12.6 0 0 0-17.8 0l1.3 1.4A10.6 10.6 0 0 1 31 3.6zm0 3.7a6.9 6.9 0 0 1 4.9 2l1.3-1.4a8.9 8.9 0 0 0-12.4 0l1.3 1.4a6.9 6.9 0 0 1 4.9-2zm0 3.7a3.2 3.2 0 0 1 2.2.9L31 14l-2.2-2.1a3.2 3.2 0 0 1 2.2-.9z" />
            <rect x="46.5" y="1" width="25" height="12" rx="3.6" fill="none" stroke={c} strokeOpacity=".4" />
            <rect x="48.5" y="3" width="21" height="8" rx="2" />
            <path d="M73 5v4a2.2 2.2 0 0 0 0-4z" fillOpacity=".45" />
          </svg>
        </span>
      </div>
      {phone ? (
        <i
          style={abs({
            top: (y - 1) * k,
            left: "50%",
            width: 126 * k,
            height: 37 * k,
            marginLeft: -63 * k,
            background: "#000",
            borderRadius: 19 * k,
          })}
        />
      ) : null}
      <i
        style={abs({
          bottom: 8 * k,
          left: "50%",
          width: (phone ? 140 : 320) * k,
          height: 5 * k,
          marginLeft: -(phone ? 70 : 160) * k,
          background: c,
          opacity: 0.85,
          borderRadius: 3 * k,
        })}
      />
    </>
  );
}

export interface DeviceProps {
  frame: Frame;
  /** the screen in points */
  sw: number;
  sh: number;
  /** px per point */
  k: number;
  /** the outer box's top left on the stage, px */
  x: number;
  y: number;
  ground: Ground;
  /** the screen shows a dark page (status bar ink, the laptop's menu strip) */
  dark?: boolean;
  /** the status bar's height in points (0 or none: no status bar); `band` paints it as a strip of its own above the
   * content (a capture taken without the status bar's room), in this colour */
  status?: number;
  band?: string;
  shadow?: boolean;
  rot?: number;
  style?: CSSProperties;
  /** what the screen shows: laid out in a box of (sw × (sh − band)) · k px */
  children?: ReactNode;
}

export function FlatDevice(p: DeviceProps) {
  const g = GEOM[p.frame];
  const { k } = p;
  const box = deviceBox(p.frame, p.sw, p.sh);
  const W = box.w * k;
  const H = box.h * k;
  const e = (g.bezel + g.band) * k;
  const c = BAND[p.ground];
  const outerR = (g.r + g.bezel + g.band) * k;
  const lidW = box.lidW * k;
  const lidH = box.lidH * k;
  const lidX = (W - lidW) / 2;
  const laptop = p.frame === "laptop";
  const lidRadius = laptop ? `${outerR}px ${outerR}px ${4 * k}px ${4 * k}px` : `${outerR}px`;
  const dot = Math.max(5, Math.round(Math.min(W, H) * 0.012));
  const off = Math.min(W, H) * 0.05;
  const status = p.status ?? 0;
  const bandH = p.band ? status * k : 0;
  const dark = !!p.dark;
  if (p.frame === "window")
    return (
      <div
        style={{
          position: "absolute",
          left: p.x,
          top: p.y,
          width: W,
          height: H,
          borderRadius: g.r * k,
          overflow: "hidden",
          background: dark ? "#000" : "#f2f0ec",
          boxShadow:
            p.shadow === false
              ? undefined
              : `0 ${H * 0.045}px ${H * 0.09}px ${-H * 0.03}px rgba(11,10,16,${p.ground === "ink" ? 0.7 : 0.38}), 0 ${H * 0.012}px ${H * 0.03}px rgba(11,10,16,.16), 0 0 0 1px ${p.ground === "ink" ? "rgba(246,241,232,.16)" : "rgba(11,10,16,.14)"}`,
          ...p.style,
        }}
      >
        {p.children}
      </div>
    );
  return (
    <div
      style={{
        position: "absolute",
        left: p.x,
        top: p.y,
        width: W,
        height: H,
        transformOrigin: "50% 50%",
        transform: p.rot ? `rotate(${p.rot}deg)` : undefined,
        ...p.style,
      }}
    >
      {p.shadow === false ? null : (
        <i
          style={abs({
            left: lidX + off,
            top: off,
            width: lidW,
            height: H,
            borderRadius: lidRadius,
            background: dots(p.ground === "ink" ? "rgba(224,85,122,.55)" : "rgba(11,10,16,.5)", dot),
          })}
        />
      )}
      {p.frame === "phone" && p.sh > p.sw
        ? [
            [-2.2, 172, 3, 34],
            [-2.2, 236, 3, 62],
            [-2.2, 314, 3, 62],
            [box.w - 0.8, 270, 3, 104],
          ].map(([x, y, w, h]) => (
            <i
              key={`${x}-${y}`}
              style={abs({
                left: x! * k,
                top: y! * k,
                width: w! * k,
                height: h! * k,
                background: c.band,
                borderRadius: 1.5 * k,
              })}
            />
          ))
        : null}
      <i
        style={abs({
          left: lidX,
          top: 0,
          width: lidW,
          height: lidH,
          borderRadius: lidRadius,
          background: c.band,
          boxShadow: `inset 0 0 0 ${Math.max(1, 0.8 * k)}px ${c.edge}`,
        })}
      />
      <i
        style={abs({
          left: lidX + g.band * k,
          top: g.band * k,
          width: lidW - 2 * g.band * k,
          height: lidH - 2 * g.band * k,
          borderRadius: laptop
            ? `${(g.r + g.bezel) * k}px ${(g.r + g.bezel) * k}px ${2 * k}px ${2 * k}px`
            : `${(g.r + g.bezel) * k}px`,
          background: "#050506",
        })}
      />
      {laptop ? (
        <>
          <i
            style={abs({
              left: lidX + e,
              top: e,
              width: p.sw * k,
              height: g.menu! * k + 1,
              background: dark ? STRIP.dark : STRIP.light,
              borderRadius: `${g.r * k}px ${g.r * k}px 0 0`,
            })}
          />
          <i
            style={abs({
              left: W / 2 - 92 * k,
              top: e - 1,
              width: 184 * k,
              height: 24 * k,
              background: "#000",
              borderRadius: `0 0 ${9 * k}px ${9 * k}px`,
            })}
          />
        </>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: box.screen.x * k,
          top: box.screen.y * k,
          width: p.sw * k,
          height: p.sh * k,
          borderRadius: laptop ? `0 0 ${3 * k}px ${3 * k}px` : g.r * k,
          overflow: "hidden",
          background: p.band ?? (dark ? "#000" : "#f2f0ec"),
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: bandH,
            width: p.sw * k,
            height: p.sh * k - bandH,
            overflow: "hidden",
          }}
        >
          {p.children}
        </div>
        {status && !laptop ? <Status phone={p.frame === "phone"} top={status} k={k} dark={dark} /> : null}
      </div>
      {laptop ? (
        <>
          <i
            style={abs({
              left: 0,
              top: lidH - 1,
              width: W,
              height: g.lip! * k + 1,
              background: `linear-gradient(${c.band},#17151B)`,
              borderRadius: `${2 * k}px ${2 * k}px ${12 * k}px ${12 * k}px`,
              boxShadow: `inset 0 ${1.2 * k}px 0 ${c.edge}`,
            })}
          />
          <i
            style={abs({
              left: W / 2 - 90 * k,
              top: lidH - 1,
              width: 180 * k,
              height: 6 * k,
              background: "#0d0c10",
              borderRadius: `0 0 ${6 * k}px ${6 * k}px`,
            })}
          />
        </>
      ) : null}
    </div>
  );
}
