"use client";
import { MotionConfig } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { t } from "@/lib/motion";
import { useSaving } from "@/lib/power";

/** App-wide defaults: settle tween, reduced motion follows the OS (and Battery saver: no transform animations). */
export function Motion({ children }: { children: ReactNode }) {
  const saving = useSaving();
  // a saver switched On is on <html> before the first paint (layout.tsx's boot script), a frame before the store's
  // hydrated value arrives: the first entrances are calm too
  const [boot, setBoot] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("power-saver"),
  );
  useEffect(() => setBoot(false), []);
  return (
    <MotionConfig transition={t.fade} reducedMotion={saving || boot ? "always" : "user"}>
      {children}
    </MotionConfig>
  );
}
