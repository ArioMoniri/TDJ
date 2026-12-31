/**
 * "Tell the DJ"'s note, from what the guard applied and what it did not (DJ round 3, N3/N4: built where the night is
 * judged — the refine route, or /api/compose when the client composes the note's night itself).
 */
export interface RefineNoteInput {
  source: "keywords" | "model";
  /** the model's own sentence (model path) */
  modelNote?: string;
  /** the request's fragments the keyword parser did not understand, already worded */
  missed?: string[];
  applied: string[];
  notApplied: string[];
}

export function refineNote(x: RefineNoteInput): string {
  if (x.source === "model") {
    const parts = [x.modelNote ?? "", x.applied.length ? `Applied: ${x.applied.join(", ")}.` : ""];
    if (x.notApplied.length) parts.push(`Not applied: ${x.notApplied.join("; ")}.`);
    return parts.filter(Boolean).join(" ") || "Applied.";
  }
  const parts: string[] = [];
  if (x.applied.length) parts.push(`Applied: ${x.applied.join(", ")}.`);
  const missed = [...(x.missed ?? []), ...x.notApplied];
  if (missed.length) parts.push(`Not applied: ${missed.join("; ")}.`);
  if (!x.applied.length && !missed.length) parts.push("Nothing to apply.");
  return parts.join(" ");
}
