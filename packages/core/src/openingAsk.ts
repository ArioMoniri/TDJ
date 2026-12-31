import { normTitle } from "./energy";

/** the opening a DJ asks for in words (opening.ts) */
export type OpeningAsk = { style: "classic" | "soft"; phrase: string };

const SOFT_ASK =
  /\b(?:start(?:s|ing)? (?:(?:a (?:bit|little) )?(?:softer|soft|gently|gentle|calmer|calm|slower|quieter))|(?:a )?(?:soft|softer|gentle|gentler|calm|calmer|quiet) (?:start|opening|opener|first tanda)|open(?:s|ing)? (?:softer|soft|gently|calmer)|(?:daha )?yumusak (?:basla\w*|acilis\w*|ac\b|acalim)|sakin (?:basla\w*|acilis\w*))/;
const CLASSIC_ASK = /\b(?:classic (?:opening|start|opener)|klasik (?:acilis\w*|basla\w*))/;

/**
 * "start softer" / "daha yumuşak başla" → "soft"; "classic opening" / "klasik açılış" → "classic"; else null. The
 * phrase it matched is returned too, so the caller can take it out of the text before reading the rest (a "softer"
 * that asked for a soft opening never calms the whole night).
 */
export function openingAskFromText(text: string): OpeningAsk | null {
  const c = normTitle(text);
  const m = SOFT_ASK.exec(c);
  if (m) return { style: "soft", phrase: m[0] };
  const k = CLASSIC_ASK.exec(c);
  return k ? { style: "classic", phrase: k[0] } : null;
}

/** the opening the DJ's own notes ask for, the latest note that names one winning (null: none does) */
export function openingFromNotes(
  notes: ReadonlyArray<{ text: string; source?: string; at?: string }> | undefined,
): "classic" | "soft" | null {
  for (const n of [...(notes ?? [])].reverse()) {
    if (n.source !== "dj") continue;
    const a = openingAskFromText(n.text);
    if (a) return a.style;
  }
  return null;
}
