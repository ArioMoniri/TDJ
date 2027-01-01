import { type ComposeOptions, openingTarget, type Playlist, type Tanda } from "@tdj/core";

/**
 * 2026-12 (owner: "allow both"): what the arc asks of a tanda, as the labels print it. The classic opening (the
 * default) is the canon openers' ≈ 52, not the arc's planned 44, and says so ("≈52"); a soft first tanda, a named
 * opener and every other tanda print their own target.
 */
export function arcAsks(
  t: Pick<Tanda, "index" | "targetEnergy" | "locked" | "softOpening">,
  position: number,
  o?: Pick<ComposeOptions, "openingStyle" | "rules">,
): string {
  const classic =
    position === 0 && !t.locked && !t.softOpening && o?.openingStyle !== "soft" && !o?.rules?.openerOrchestra;
  const v = openingTarget(t, o, position);
  // DJ round 5: the canon openers land at 52–58 (a fresh profile drew 57), so the label gives the range
  return classic ? `≈${Math.round(v)}–${Math.round(v) + 6}` : String(Math.round(v));
}

/** the night's target arc as the energy chart draws it: the classic first tanda at its honest ≈ 52 */
export function shownTargetArc(p: Pick<Playlist, "stats" | "tandas" | "options">): number[] {
  const arc = [...(p.stats.targetArc ?? [])];
  const t0 = p.tandas[0];
  if (t0 && arc.length) arc[0] = openingTarget({ ...t0, targetEnergy: arc[0]! }, p.options, 0);
  return arc;
}

export type OpeningStyle = NonNullable<ComposeOptions["openingStyle"]>;
export const openingStyleOf = (o?: { openingStyle?: ComposeOptions["openingStyle"] }): OpeningStyle =>
  o?.openingStyle === "soft" ? "soft" : "classic";
