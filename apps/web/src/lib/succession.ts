import {
  type LearnedPreferences,
  type Succession,
  type SuccessionPart,
  successionHighlights,
  tandaSuccession,
} from "@tdj/core";
import { t as tx } from "@/lib/i18n";
import type { MsgKey } from "@/lib/i18n/en";
import type { Playlist } from "@/lib/types";

/**
 * 2026-11 — the succession model's one line (packages/core/src/succession.ts), for Compose's tanda inspector and the
 * swap sheet's suggested tandas: "Follows Di Sarli well: energy +6, rhythmic after lyrical, common in DJ sets (42×)",
 * or a warning, "Two rhythmic tandas in a row: …". Computed on the device from the committed data; one line, never
 * a list.
 */
export interface SuccessionView {
  text: string;
  tone: "good" | "ok" | "warn";
}

const CLASS: Record<string, MsgKey> = {
  "R+": "succession.class.driving",
  R: "succession.class.rhythmic",
  L: "succession.class.lyrical",
  B: "succession.class.balanced",
  D: "succession.class.dramatic",
};
const VOICE: Record<string, MsgKey> = {
  "high-tenor": "succession.voice.high_tenor",
  tenor: "succession.voice.tenor",
  baritone: "succession.voice.baritone",
  female: "succession.voice.female",
};
const word = (m: Record<string, MsgKey>, k: unknown) => (m[String(k)] ? tx(m[String(k)]!) : String(k));

/** one part in the app's language */
export function partText(p: SuccessionPart): string {
  const d = p.detail;
  switch (p.kind) {
    case "energy":
      // (QA fix 2026-11: "energy 0 (plan +2)" was jargon: the step and the plan in words)
      return energyWords(Number(d.step), Number(d.plan));
    case "style":
      return tx("succession.part.after", { a: word(CLASS, d.to), b: word(CLASS, d.from) });
    case "era":
      return tx("succession.part.era", { from: d.from, to: d.to });
    case "voice":
      return d.voice === "same"
        ? tx("succession.part.same_singer")
        : tx("succession.part.after", { a: word(VOICE, d.to), b: word(VOICE, d.from) });
    case "tempo":
      return tx("succession.part.tempo", { from: d.from, to: d.to });
    case "key":
      return d.keys
        ? tx("succession.part.key", { keys: String(d.keys).replace(">", " → ") })
        : tx("succession.part.brightness");
    case "lineage":
      return tx("succession.part.lineage");
    case "corpus":
      return Number(d.count)
        ? tx("succession.part.corpus", { n: d.count })
        : tx("succession.part.corpus_rare");
    case "learned":
      if (d.floor !== undefined && Math.abs(Number(d.floor)) >= Math.abs(Number(d.weight) - Number(d.floor)))
        return Number(d.floor) > 0 ? tx("succession.part.floor_up") : tx("succession.part.floor_down");
      if (!Number(d.weight) && d.step !== undefined)
        return Number(d.step) > 0
          ? tx("succession.part.floor_step_up")
          : tx("succession.part.floor_step_down");
      return Number(d.weight) > 0 ? tx("succession.part.learned_up") : tx("succession.part.learned_down");
  }
}

const WARN: Record<NonNullable<Succession["warning"]>, MsgKey> = {
  two_rhythmic: "succession.warn.two_rhythmic",
  two_dramatic: "succession.warn.two_dramatic",
  two_lyrical: "succession.warn.two_lyrical",
  energy_jump: "succession.warn.energy_jump",
  era_jump: "succession.warn.era_jump",
  same_voice: "succession.warn.same_voice",
  same_singer: "succession.warn.same_singer",
  same_lineage: "succession.warn.same_lineage",
  rare_in_sets: "succession.warn.rare_in_sets",
};

/** a succession as one line: "Follows X well: …", "Follows X: …" or the warning */
export function successionText(
  s: Succession,
  name: string,
  lead: "follows" | "leads" = "follows",
): SuccessionView {
  const hl = successionHighlights(s).map(partText).join(tx("succession.sep"));
  const warn = s.verdict === "warn" || (!!s.warning && s.verdict !== "good");
  const head = warn
    ? s.warning
      ? lead === "leads"
        ? tx("succession.leads_warn", { warning: tx(WARN[s.warning]), name })
        : tx(WARN[s.warning])
      : tx(lead === "follows" ? "succession.follows_poorly" : "succession.leads_poorly", { name })
    : s.verdict === "good"
      ? tx(lead === "follows" ? "succession.follows_well" : "succession.leads_well", { name })
      : tx(lead === "follows" ? "succession.follows" : "succession.leads", { name });
  return { text: hl ? `${head}: ${hl}` : head, tone: warn ? "warn" : s.verdict };
}

/** the line for tanda i of a night: how it follows the one before (the first tanda: how it leads into the next) */
export function tandaSuccessionView(
  p: Pick<Playlist, "tandas">,
  i: number,
  learned?: LearnedPreferences | null,
): SuccessionView | null {
  const s = tandaSuccession(p, i, { learned });
  if (s.fromPrev) return successionText(s.fromPrev, p.tandas[i - 1]!.orchestra);
  if (s.intoNext) {
    const v = successionText(s.intoNext, p.tandas[i + 1]!.orchestra, "leads");
    // DJ round 4 (R4a §3): the soft opener is the DJ's choice — a calm line in plain words, never a red warning
    if (v.tone === "warn" && p.tandas[i]!.softOpening)
      return { text: tx("succession.soft_opener_next", { name: p.tandas[i + 1]!.orchestra }), tone: "ok" };
    return v;
  }
  return null;
}

/**
 * "energy up 4", "energy up 1, as planned", "energy down 2, 4 below the plan" — the step and how it sits against the
 * plan in one clause (DJ round 3, N6: "energy down 2 (the plan lifts 2)" read as a contradiction)
 */
export function energyWords(step: number, plan: number): string {
  const s = Math.round(step);
  const base =
    s > 0
      ? tx("succession.part.energy_up", { n: s })
      : s < 0
        ? tx("succession.part.energy_down", { n: -s })
        : tx("succession.part.energy_level");
  if (!Number.isFinite(plan) || !Math.round(plan)) return base;
  const off = s - Math.round(plan);
  if (Math.abs(off) <= 1) return tx("succession.part.energy_as_planned", { base });
  return tx(off > 0 ? "succession.part.energy_above_plan" : "succession.part.energy_below_plan", {
    base,
    n: Math.abs(off),
  });
}
