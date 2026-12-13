"use client";
import { create } from "zustand";

/**
 * 2026-12: what a key just did, shown for a moment in the middle of the Booth (a DJ who presses a key in a dark
 * room looks at the screen, not at the button the key stands for). Display only: it never runs, arms or blocks an
 * action, so the guards that protect a playing tanda (lib/booth/confirm.ts) decide exactly as before.
 */
export interface Flash {
  text: string;
  /** the press only armed the action: a second press runs it */
  armed: boolean;
  /** changes with every flash, so the same text shows again */
  n: number;
}
export const FLASH_MS = 900;

export const useFlash = create<{ flash: Flash | null }>(() => ({ flash: null }));
let timer: ReturnType<typeof setTimeout> | null = null;
let n = 0;

export function flash(text: string, result: "ran" | "armed" | "ignored" | undefined = "ran"): void {
  if (!text || result === "ignored") return;
  n += 1;
  useFlash.setState({ flash: { text, armed: result === "armed", n } });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    useFlash.setState({ flash: null });
  }, FLASH_MS);
}
