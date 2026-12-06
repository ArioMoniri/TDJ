"use client";
import { t } from "./i18n";
import { orchestraName } from "./orchestraName";
import { type ApplyNight, commitEdit } from "./spot";
import { toast } from "./toast";
import type { Playlist } from "./types";

/**
 * 2026-12 — "No more of this orchestra tonight" (docs/ROADMAP.md Phase 2; core avoid.ts through POST /api/avoid):
 * one tap on a tanda's menu in Compose and in the Booth. The orchestra goes on the night's own list, every tanda of
 * it that may still change is replaced, and the edit is one entry of the undo history, through the rule check and
 * the guide like every other edit. What the room heard and what the DJ locked stays, and the toast says so.
 */

/** the edit's label: what was replaced and what stayed, in plain words */
export function avoidLabel(orchestra: string, replaced: number, kept: number): string {
  const head =
    replaced === 0
      ? t("avoid.no_more_tonight", { orchestra })
      : replaced === 1
        ? t("avoid.no_more_tonight_one", { orchestra })
        : t("avoid.no_more_tonight_many", { orchestra, n: replaced });
  if (!kept) return head;
  return `${head} ${kept === 1 ? t("avoid.one_stays") : t("avoid.n_stay", { n: kept })}`;
}

interface AvoidAnswer extends Playlist {
  error?: string;
}

async function call(body: Record<string, unknown>) {
  try {
    const r = await fetch("/api/avoid", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) return null;
    return (await r.json()) as { playlist?: AvoidAnswer; replaced?: number[]; kept?: number[] };
  } catch {
    return null;
  }
}

/**
 * The orchestra of tanda `ti` is not played again tonight. `p` is the night as the engine may change it (the Booth
 * passes it with the played tandas locked).
 */
export async function avoidOrchestraAt(p: Playlist, ti: number, apply: ApplyNight) {
  const tanda = p.tandas[ti];
  if (!tanda) return "cancelled" as const;
  const r = await call({ playlist: p, orchestraId: tanda.orchestraId });
  if (!r?.playlist?.tandas) {
    toast(t("spot.not_applied"));
    return "cancelled" as const;
  }
  return commitEdit({
    before: p,
    after: r.playlist,
    label: avoidLabel(orchestraName(tanda), r.replaced?.length ?? 0, r.kept?.length ?? 0),
    apply,
  });
}

/** the orchestra may play again tonight (no tanda changes; the next swap or re-plan may pick it) */
export async function allowOrchestraAgain(p: Playlist, orchestraId: string, name: string, apply: ApplyNight) {
  const r = await call({ playlist: p, orchestraId, allow: true });
  if (!r?.playlist?.tandas) {
    toast(t("spot.not_applied"));
    return "cancelled" as const;
  }
  return commitEdit({
    before: p,
    after: r.playlist,
    label: t("avoid.back_tonight", { orchestra: name }),
    apply,
  });
}
