"use client";
import { create } from "zustand";
import { t } from "./i18n";
import { creditName, orchestraName } from "./orchestraName";
import type { ApplyNight } from "./spot";
import type { Playlist, Tanda } from "./types";

/**
 * 2026-12 — a dancer's request (docs/ROADMAP.md Phase 2 "request queue"; core request.ts through POST /api/request).
 * The DJ names an orchestra (and a rhythm, when the dancer said one); the engine answers with the places it can play
 * tonight — each the night with one tanda still ahead changed — and the DJ picks one. Opened from Compose and from
 * the Booth's set list (there the played tandas travel locked, so only what is still ahead is offered). The pick goes
 * through the rule check and the undo history like every other edit.
 */
export interface RequestAsk {
  playlist: Playlist;
  apply: ApplyNight;
  /** 0-based: the first tanda that may change (the Booth: the one after the playing tanda) */
  from?: number;
}
export const useRequest = create<{
  ask: RequestAsk | null;
  open: (a: RequestAsk) => void;
  close: () => void;
}>((set) => ({
  ask: null,
  open: (ask) => set({ ask }),
  close: () => set({ ask: null }),
}));
export const openRequest = (a: RequestAsk) => useRequest.getState().open(a);

export type RequestRhythm = "any" | "tango" | "vals" | "milonga";
export interface RequestPlaceWire {
  playlist: Playlist;
  index: number;
  energyOff: number;
}
export interface RequestAnswerWire {
  places: RequestPlaceWire[];
  ahead: number[];
  reason?: "not-tonight" | "no-sides" | "no-place";
}

export async function requestCall(
  playlist: Playlist,
  orchestraId: string,
  rhythm: RequestRhythm,
  from: number | undefined,
  signal?: AbortSignal,
): Promise<RequestAnswerWire | null> {
  try {
    const r = await fetch("/api/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        playlist,
        orchestraId,
        ...(rhythm !== "any" ? { rhythm } : {}),
        ...(from ? { from } : {}),
      }),
      signal,
    });
    if (!r.ok) return null;
    return (await r.json()) as RequestAnswerWire;
  } catch {
    return null;
  }
}

/** "1, 10 and 18" */
export function tandaNumbers(idx: readonly number[]): string {
  const ns = idx.map((i) => String(i + 1));
  if (ns.length <= 1) return ns.join("");
  return `${ns.slice(0, -1).join(", ")} ${t("request.and")} ${ns.at(-1)}`;
}

/** why there is no place, in the DJ's words (the tandas still ahead named when there are some) */
export function requestWhy(a: RequestAnswerWire, orchestra: string): string {
  const name = creditName(orchestra);
  if (a.reason === "not-tonight") return t("request.not_tonight", { orchestra: name });
  if (a.reason === "no-sides") return t("request.no_sides", { orchestra: name });
  if (a.ahead.length)
    return a.ahead.length === 1
      ? t("request.coming_one", { orchestra: name, n: a.ahead[0]! + 1 })
      : t("request.coming_many", { orchestra: name, list: tandaNumbers(a.ahead) });
  return t("request.no_place", { orchestra: name });
}

/** a place's second line: what it takes the slot of, and how it sits on the night's energy */
export function placeSub(was: Tanda | undefined, energyOff: number): string {
  const fit =
    energyOff <= 6
      ? t("request.fit_close")
      : energyOff <= 14
        ? t("request.fit_near")
        : t("request.fit_far", { n: Math.round(energyOff) });
  return was ? `${t("request.instead_of", { orchestra: orchestraName(was) })} · ${fit}` : fit;
}

/** the edit's label for the undo history and the toast */
export const requestLabel = (orchestra: string, n: number) =>
  t("request.placed", { orchestra: creditName(orchestra), n });
