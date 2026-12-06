import SHAPE from "../../../data/knowledge/night_shape.json";

/**
 * 2026-11 — the orchestra lists of the night's shape, one source (data/knowledge/night_shape.json): the big four's
 * short names, the closing Cumparsita's preferred orchestras, the última pool, and the Composer's "Opens with" and
 * "Última" choices. The web re-exports them (it used to keep its own copies in Composer.tsx, djMessage.ts and
 * buildGuide.ts). The rules that use them stay in compose.ts and coherence.ts.
 */
export const BIG_FOUR_SHORT: Readonly<Record<string, string>> = SHAPE.bigFour;
/** the closing La Cumparsita's preferred orchestras */
export const CUMPARSITA_PREF: readonly string[] = SHAPE.cumparsitaPreferred;
/** corpus rule 15: the última is Pugliese, D'Arienzo, D'Agostino–Vargas, Di Sarli, De Angelis instr., Troilo–Fiorentino … */
export const ULTIMA_POOL: readonly string[] = SHAPE.ultimaPool;
/** the orchestras whose instrumental tanda may be the última */
export const ULTIMA_INSTRUMENTAL_OK: ReadonlySet<string> = new Set(SHAPE.ultimaInstrumentalOk);
/** the Composer's "Opens with" choices (after "auto") */
export const OPENER_CHOICES: ReadonlyArray<{ id: string; label: string }> = SHAPE.openerChoices;
/**
 * the Composer's "Última" choices (after "auto"): `key` is `orchestra|singer` — `~` an instrumental tanda, `*` any
 * voice; `labelKey` names an i18n key where the label is words rather than a name
 */
export const ULTIMA_CHOICES: ReadonlyArray<{ key: string; label?: string; labelKey?: string }> =
  SHAPE.ultimaChoices;

// 2026-12: the lists below were written out in repair.ts, rules.ts, compose.ts, editCheck.ts, vmRepeat.ts and the
// builder; moved here as they were (test/nightShapeMove.test.ts: the golden nights are the same byte for byte)
/** the big four's full names (the edit check's and the builder's words) */
export const BIG_FOUR_FULL: Readonly<Record<string, string>> = SHAPE.bigFourFull;
/** the vocal closer families of a golden última (the última pool without D'Arienzo, De Angelis, Pugliese, Rodríguez) */
export const ULTIMA_VOCAL_CLOSERS: readonly string[] = SHAPE.ultimaVocalClosers;
/** the orchestras a repaired última may be (repair.ts) */
export const ULTIMA_REPAIR_POOL: readonly string[] = SHAPE.ultimaRepairPool;
/** never the first tanda of a night (rules.ts NEVER_OPEN is the set of these) */
export const NEVER_OPEN_IDS: readonly string[] = SHAPE.neverOpen;
/** a "colour" tanda: one softer, elegant tanda in the breather after the first peak */
export const COLOUR_ORCHESTRAS: readonly string[] = SHAPE.colourOrchestras;
/** the regulars a night can do without: one of them steps back per seed (never the canon-carrying orchestras) */
export const NIGHT_ABSENTEES: readonly string[] = SHAPE.nightAbsentees;
/** pseudo-orchestras of the catalogue that are never built into a tanda */
export const TANDA_POOL_EXCLUDES: readonly string[] = SHAPE.tandaPoolExcludes;
/** the orchestras the builder's "New tanda" offers first (the big four, then the usual chairs) */
export const NEW_TANDA_ORCHESTRAS: ReadonlyArray<{ id: string; label: string }> = SHAPE.newTandaOrchestras;

const PARTICLES = ["di", "de", "del", "da", "la"];
/**
 * An orchestra's short name. "dj" (the default; the DJ's messages): "Juan D'Arienzo" → "D'Arienzo", "Carlos Di
 * Sarli" → "Di Sarli", "Orquesta Típica Víctor" → "Típica Víctor". "surname" (artwork initials, era labels): the
 * same without dropping a leading "Orquesta" or keeping "Típica" ("Orquesta Típica Víctor" → "Víctor").
 */
export function orchestraShortName(full: string, mode: "dj" | "surname" = "dj"): string {
  let s = full.replace(/\(.*?\)/g, "");
  if (mode === "dj") s = s.replace(/^Orquesta\s+/i, "");
  const w = s.trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return w[0] ?? full;
  const prev = w[w.length - 2]!.toLowerCase();
  const keep = mode === "dj" ? [...PARTICLES, "típica", "tipica"] : PARTICLES;
  return keep.includes(prev) ? `${w[w.length - 2]} ${w[w.length - 1]}` : w[w.length - 1]!;
}
