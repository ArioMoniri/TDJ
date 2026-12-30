"use client";
import { useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useBooth } from "@/lib/booth/store";
import { t } from "@/lib/i18n";
import { useSaving } from "@/lib/power";
import { useStore } from "@/lib/store";
import { shouldShowWelcome, WELCOME_FORCE, WELCOME_SEEN } from "@/lib/welcome";
import { crackleBuffer } from "./Gramophone";
import "./welcome.css";

/**
 * First-launch welcome (lib/welcome.ts decides when): a dark stage whose lights follow the pointer, a gramophone, and
 * one playful gesture — drag the needle onto the record (or press "Drop the needle") and the record starts to turn.
 * "Begin" morphs the record into the header logo and the stage fades away. Ideas borrowed from The Browser Company's
 * Arc first run (a cinematic open, a melt into the app, sound only if wanted): sound here is off by default.
 * Reduce Motion and Battery saver: no intro, no spin, no light tracking; every step is a crossfade.
 * Once gone it is unmounted: nothing runs per frame.
 */

type Phase = "intro" | "play" | "spin" | "leave";

// tone arm geometry (SVG units): pivot, and the angles at rest and on the record
// the arm is drawn pointing left from its pivot; rotating it clockwise lifts it up and away from the record
const PIVOT = { x: 336, y: 248 };
const REST = 52;
const DROP = 2;

function readFlag(k: string): boolean {
  try {
    return !!localStorage.getItem(k);
  } catch {
    return false;
  }
}

export function Welcome() {
  const path = usePathname() ?? "/";
  const nightLive = useBooth((s) => s.started);
  const hasHistory = useStore((s) => !!s.currentEntry || !!s.playlist);
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (useStore.persist.hasHydrated()) setHydrated(true);
    else return useStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);
  useEffect(() => {
    if (!hydrated || open) return;
    const ok = shouldShowWelcome({
      seen: readFlag(WELCOME_SEEN),
      automated: typeof navigator !== "undefined" && navigator.webdriver === true,
      forced: readFlag(WELCOME_FORCE),
      path,
      nightLive,
      hasHistory,
    });
    if (!ok) return;
    try {
      localStorage.setItem(WELCOME_SEEN, String(Date.now())); // once: marked when shown, so a reload never repeats it
    } catch {}
    setOpen(true);
    // decided once per load: later changes (a night composed meanwhile) never bring it back
  }, [hydrated, open, path, nightLive, hasHistory]);
  // a night that starts underneath (a deep link, a remote) closes it at once
  useEffect(() => {
    if (open && nightLive) setOpen(false);
  }, [open, nightLive]);
  return open ? <Stage onDone={() => setOpen(false)} /> : null;
}

function Stage({ onDone }: { onDone: () => void }) {
  const saving = useSaving();
  const still = !!useReducedMotion() || saving;
  const [phase, setPhase] = useState<Phase>(still ? "play" : "intro");
  const [arm, setArm] = useState(REST); // degrees
  const [dragging, setDragging] = useState(false);
  const [sound, setSound] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const record = useRef<HTMLDivElement>(null);
  const begin = useRef<HTMLButtonElement>(null);
  const audio = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode } | null>(null);

  // the cinematic open: the stage light comes up, then the gramophone is handed over
  useEffect(() => {
    if (phase !== "intro") return;
    const id = window.setTimeout(() => setPhase("play"), 1400);
    return () => window.clearTimeout(id);
  }, [phase]);

  // stage lights follow the pointer: a CSS custom property per pointer move (rAF-coalesced), nothing while still
  useEffect(() => {
    const el = root.current;
    if (!el || still) return;
    let raf = 0;
    let x = 0.5;
    let y = 0.3;
    const move = (e: PointerEvent) => {
      x = e.clientX / window.innerWidth;
      y = e.clientY / window.innerHeight;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty("--lx", `${(x * 100).toFixed(1)}%`);
        el.style.setProperty("--ly", `${(y * 100).toFixed(1)}%`);
        el.style.setProperty("--tilt", `${((x - 0.5) * 18).toFixed(1)}deg`);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, [still]);

  const stopSound = useCallback(() => {
    const a = audio.current;
    audio.current = null;
    if (!a) return;
    try {
      a.src.stop();
      void a.ctx.close();
    } catch {}
  }, []);
  useEffect(() => stopSound, [stopSound]);
  useEffect(() => {
    if (!sound || phase !== "spin" || audio.current) return;
    try {
      const ctx = new AudioContext();
      const src = ctx.createBufferSource();
      src.buffer = crackleBuffer(ctx);
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0.5;
      src.connect(g).connect(ctx.destination);
      src.start();
      audio.current = { ctx, src };
    } catch {}
  }, [sound, phase]);
  useEffect(() => {
    if (!sound) stopSound();
  }, [sound, stopSound]);

  const drop = useCallback(() => {
    setArm(DROP);
    setPhase("spin");
  }, []);
  useEffect(() => {
    if (phase === "spin") begin.current?.focus({ preventScroll: true });
  }, [phase]);

  // drag the needle: the arm follows the pointer's angle around the pivot; let go over the record and it drops
  const angleAt = (e: React.PointerEvent) => {
    const s = svg.current;
    if (!s) return arm;
    const box = s.getBoundingClientRect();
    const k = box.width / 400;
    const px = box.left + PIVOT.x * k;
    const py = box.top + PIVOT.y * k;
    // the drawn arm points left (180°); its rotation is the pointer's angle less that
    let r = (Math.atan2(e.clientY - py, e.clientX - px) * 180) / Math.PI - 180;
    while (r <= -180) r += 360;
    while (r > 180) r -= 360;
    return Math.max(DROP - 4, Math.min(REST + 8, r));
  };
  const onDown = (e: React.PointerEvent) => {
    if (phase !== "play") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent) => {
    if (dragging) setArm(angleAt(e));
  };
  const onUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (arm < REST - (REST - DROP) * 0.6) drop();
    else setArm(REST);
  };

  const leave = useCallback(() => {
    if (phase === "leave") return;
    setPhase("leave");
    stopSound();
    const el = root.current;
    const rec = record.current;
    const target = document.querySelector<HTMLElement>("[data-welcome-target] svg");
    const tr = target?.getBoundingClientRect();
    const done = () => onDone();
    if (!el) return done();
    if (still || !rec || !tr || tr.width === 0 || !rec.animate) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 220,
        easing: "ease-out",
        fill: "forwards",
      }).finished.then(done, done);
      return;
    }
    // shared element: the record shrinks into the header logo while the stage fades out behind it
    const rr = rec.getBoundingClientRect();
    const dx = tr.left + tr.width / 2 - (rr.left + rr.width / 2);
    const dy = tr.top + tr.height / 2 - (rr.top + rr.height / 2);
    const sc = tr.width / rr.width;
    const ease = "cubic-bezier(0.32, 0.72, 0, 1)"; // Apple's sheet curve: no overshoot on chrome
    rec.animate([{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${sc})` }], {
      duration: 620,
      easing: ease,
      fill: "forwards",
    });
    el.animate([{ backgroundColor: "rgb(11 10 16)" }, { backgroundColor: "rgb(11 10 16 / 0)" }], {
      duration: 620,
      easing: ease,
      fill: "forwards",
    });
    for (const c of el.querySelectorAll<HTMLElement>("[data-fade]"))
      c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" });
    rec
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, delay: 560, fill: "forwards" })
      .finished.then(done, done);
  }, [phase, still, onDone, stopSound]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [leave]);

  return (
    <div
      ref={root}
      className="welcome"
      data-phase={phase}
      data-still={still || undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      data-testid="welcome"
    >
      <div className="welcome-lights" aria-hidden data-fade>
        <span className="welcome-beam welcome-beam-l" />
        <span className="welcome-beam welcome-beam-r" />
      </div>
      <button type="button" className="welcome-skip" onClick={leave} data-fade data-testid="welcome-skip">
        {t("welcome.skip")}
      </button>

      <div className="welcome-body">
        <div className="welcome-art" aria-hidden>
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative (aria-hidden parent); the button below is the accessible path */}
          <svg viewBox="0 0 400 400" className="welcome-gramophone" data-fade>
            <defs>
              <linearGradient id="wl-wood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#7A3B26" />
                <stop offset="1" stopColor="#3E1A12" />
              </linearGradient>
              <linearGradient id="wl-brass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#F3D08A" />
                <stop offset="0.55" stopColor="#C08A3E" />
                <stop offset="1" stopColor="#6B4518" />
              </linearGradient>
              <radialGradient id="wl-bell" cx="0.35" cy="0.35" r="0.8">
                <stop offset="0" stopColor="#3A1420" />
                <stop offset="1" stopColor="#120810" />
              </radialGradient>
            </defs>
            {/* horn: neck from the cabinet's back, flaring up and over */}
            <g className="welcome-horn">
              <path
                d="M352 262 C 360 200, 300 150, 214 116 L 196 108"
                fill="none"
                stroke="url(#wl-brass)"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <path
                d="M214 120 C 170 96, 120 40, 96 22 C 70 60, 66 128, 92 168 C 132 150, 176 138, 214 120 Z"
                fill="url(#wl-brass)"
              />
              <ellipse cx="94" cy="96" rx="22" ry="74" transform="rotate(-24 94 96)" fill="url(#wl-bell)" />
              <path
                d="M96 22 C 70 60, 66 128, 92 168"
                fill="none"
                stroke="#FBE6B4"
                strokeOpacity="0.55"
                strokeWidth="2"
              />
            </g>
            {/* cabinet */}
            <rect x="60" y="262" width="280" height="96" rx="12" fill="url(#wl-wood)" />
            <rect x="60" y="262" width="280" height="10" rx="5" fill="#9A5236" />
            <rect x="80" y="292" width="240" height="2" fill="#F3D08A" fillOpacity="0.35" />
            <circle cx="320" cy="318" r="7" fill="url(#wl-brass)" />
            <rect x="74" y="356" width="18" height="12" rx="3" fill="#2A120C" />
            <rect x="308" y="356" width="18" height="12" rx="3" fill="#2A120C" />
          </svg>
          <div ref={record} className="welcome-record-slot">
            <div className="welcome-record-tilt">
              <Record spinning={phase === "spin" || phase === "leave"} still={still} />
            </div>
          </div>
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative; the drop button is the accessible path */}
          <svg ref={svg} viewBox="0 0 400 400" className="welcome-gramophone welcome-front" data-fade>
            <circle cx={PIVOT.x} cy={PIVOT.y + 10} r="20" fill="#2A120C" />
            {/* tone arm */}
            <g
              className="welcome-arm"
              data-dragging={dragging || undefined}
              style={{ transform: `rotate(${arm}deg)`, transformOrigin: `${PIVOT.x}px ${PIVOT.y}px` }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              data-testid="welcome-arm"
            >
              <path
                d={`M${PIVOT.x} ${PIVOT.y} L ${PIVOT.x - 84} ${PIVOT.y - 4} L ${PIVOT.x - 108} ${PIVOT.y + 2}`}
                fill="none"
                stroke="url(#wl-brass)"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx={PIVOT.x} cy={PIVOT.y} r="13" fill="url(#wl-brass)" />
              <rect
                className="welcome-head"
                x={PIVOT.x - 124}
                y={PIVOT.y - 6}
                width="22"
                height="16"
                rx="4"
                fill="#E9C46A"
              />
              {/* a generous invisible grab area round the head: r 36 of 400 units stays ≥ 44 px wide down to a 245 px stage (≈ 56 px on a 393 px phone) */}
              <circle
                cx={PIVOT.x - 113}
                cy={PIVOT.y + 2}
                r="36"
                fill="transparent"
                pointerEvents="all"
                data-testid="welcome-needle-hit"
              />
            </g>
          </svg>
        </div>

        <div className="welcome-copy" data-fade>
          <h1 id="welcome-title" className="welcome-title">
            {t("welcome.title")}
          </h1>
          <p className="welcome-sub" aria-live="polite">
            {phase === "spin" || phase === "leave" ? t("welcome.playing") : t("welcome.hint")}
          </p>
          <div className="welcome-actions">
            {phase === "spin" || phase === "leave" ? (
              <button
                ref={begin}
                type="button"
                className="welcome-begin"
                onClick={leave}
                data-testid="welcome-begin"
              >
                {t("welcome.begin")}
              </button>
            ) : (
              <button type="button" className="welcome-begin" onClick={drop} data-testid="welcome-drop">
                {t("welcome.drop")}
              </button>
            )}
            <button
              type="button"
              className="welcome-sound"
              aria-pressed={sound}
              onClick={() => setSound((v) => !v)}
              data-testid="welcome-sound"
            >
              {sound ? t("welcome.sound_on") : t("welcome.sound_off")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** the record, in its own layer so the handoff can morph it into the logo; its spin is one CSS animation */
function Record({ spinning, still }: { spinning: boolean; still: boolean }) {
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative, inside an aria-hidden layer
    <svg viewBox="0 0 200 200" className="welcome-record" data-spin={(spinning && !still) || undefined}>
      <circle cx="100" cy="100" r="98" fill="#0B0A10" />
      {[88, 80, 72, 64, 56, 48].map((r) => (
        <circle
          key={r}
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke="#fff"
          strokeOpacity="0.07"
          strokeWidth="1"
        />
      ))}
      {/* the sheen and the label's mark make the turn visible */}
      <path d="M100 100 L 100 4 A 96 96 0 0 1 168 32 Z" fill="#fff" fillOpacity="0.08" />
      <circle cx="100" cy="100" r="34" fill="#C9426A" />
      <path d="M86 92 H 104 V 80 H 122 V 86 H 110 V 98 H 92 Z" fill="#F6F1E8" />
      <circle cx="100" cy="100" r="4" fill="#0B0A10" />
    </svg>
  );
}
