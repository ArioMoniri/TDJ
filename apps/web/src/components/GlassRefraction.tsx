"use client";

/**
 * Glisse's Liquid Glass on the control layer (https://github.com/0kzh/glisse, MIT, © 2026 Kelvin Zhang).
 *
 * Dropped into a `.glass`-style host as its first child, this lays Glisse's own `<Glass>` under the host's content,
 * inset 0, with the host's radius. What it does depends on the engine (redesign-glass.css §8):
 * - Chromium (Glisse's `refractsBackdrop`): `mode="bend"` refracts the backdrop through a displacement map drawn
 *   once per size (the rim bends what is behind it, colours split a little) and paints Glisse's lit rim; the host's
 *   own 16 px blur steps aside so it does not blur the bend away.
 * - WebKit (Safari, every iOS browser, Tauri's WKWebView on macOS/iOS) and Firefox: no backdrop SVG filters there, so
 *   the host keeps its CSS frost and the layer only paints Glisse's rim light over it. `mode="rim"` does that on
 *   every engine (sheets, the mini player: too large to bend, or shown while a tanda plays).
 *
 * Cost: the map and the rim are drawn when the host first lays out and when its size changes (on idle); nothing runs
 * per frame while idle, because no content is marked `data-glisse-backdrop`. CSS removes the layer in the Booth, under
 * Battery saver, Reduce transparency and Increase contrast, and drops its filter while the sidebar slides or resizes.
 * Loaded lazily, client only: Glisse injects its stylesheet when first imported.
 */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const Glass = dynamic(() => import("glisse").then((m) => m.Glass), { ssr: false });

type Engine = "bend" | "rim";

function engine(): Engine {
  return /Chrom(?:e|ium)\//.test(navigator.userAgent) ? "bend" : "rim";
}

export function GlassRefraction({ mode = "bend" }: { mode?: Engine }) {
  const [on, setOn] = useState<Engine | null>(null);
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = mark.current?.parentElement;
    if (!host) return;
    const how = mode === "rim" ? "rim" : engine();
    host.dataset.refracts = how;
    setOn(how);
    return () => {
      delete host.dataset.refracts;
    };
  }, [mode]);
  return (
    <>
      <span ref={mark} hidden />
      {on && <Glass aria-hidden className="glass-refraction" />}
    </>
  );
}
