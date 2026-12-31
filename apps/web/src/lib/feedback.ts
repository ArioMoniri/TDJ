import type { Feedback } from "@tdj/core";
import { lazy, type MsgKey, t } from "@/lib/i18n";

export const FEEDBACK_VALUES: Feedback[] = [
  "more-energetic",
  "calmer",
  "more-vals",
  "fewer-vals",
  "more-milongas",
  "fewer-milongas",
  "earlier-peak",
  "later-peak",
  "more-vocal",
  "more-instrumental",
  "warmer-start",
  "stronger-finish",
  "fewer-repeats",
  "more-variety",
  "shorter-cortinas",
  "longer-cortinas",
  "more-romantic",
  "more-playful",
  "more-dramatic",
];

/** Plain words for each value (notes, toasts). */
export const FEEDBACK_LABEL: Record<Feedback, string> = {
  "more-energetic": "more energy",
  calmer: "calmer",
  "more-vals": "more vals",
  "fewer-vals": "fewer vals",
  "more-milongas": "more milongas",
  "fewer-milongas": "fewer milongas",
  "earlier-peak": "earlier peak",
  "later-peak": "later peak",
  "more-vocal": "more vocals",
  "more-instrumental": "more instrumentals",
  "warmer-start": "warmer start",
  "stronger-finish": "stronger finish",
  "fewer-repeats": "fewer repeats",
  "more-variety": "more variety",
  "shorter-cortinas": "shorter cortinas",
  "longer-cortinas": "longer cortinas",
  "more-romantic": "more romance",
  "more-playful": "more playful",
  "more-dramatic": "more drama",
};

/** a value's plain words in the DJ's language, for the UI ("more energy" / "daha çok enerji"); the server's AI
 * routes keep `FEEDBACK_LABEL` (English) */
export const feedbackWord = (f: Feedback): string => {
  const k = `feedback.word.${f.replace(/-/g, "_")}` as MsgKey;
  const v = t(k);
  return v === k ? (FEEDBACK_LABEL[f] ?? f) : v;
};

/** The chips shown under a finished set, in display order. */
export const FEEDBACK_CHIPS: Array<[Feedback, string]> = lazy(() => [
  ["more-energetic", t("feedback.more_energetic")],
  ["calmer", t("feedback.calmer")],
  ["warmer-start", t("feedback.warmer_start")],
  ["stronger-finish", t("feedback.stronger_finish")],
  ["more-vals", t("feedback.more_vals")],
  ["more-milongas", t("feedback.more_milongas")],
  ["fewer-repeats", t("feedback.fewer_repeats")],
  ["more-romantic", t("feedback.more_romantic")],
  ["more-playful", t("feedback.more_playful")],
  ["shorter-cortinas", t("feedback.shorter_cortinas")],
]);

const KEYWORDS: Array<[RegExp, Feedback]> = [
  [/\b(more )?(energ|lively|faster|punch|drive|up-?tempo)/i, "more-energetic"],
  [/\b(calm|softer|slower|gentler|quieter|relax|tone (it )?down)/i, "calmer"],
  [/\b(warm(er)? start|gentle (start|opening)|ease in|slow start)/i, "warmer-start"],
  [/\b(strong(er)? (finish|ending|close)|big ending|end strong)/i, "stronger-finish"],
  [/\b(more vals|more waltz|extra vals)/i, "more-vals"],
  [/\b(fewer vals|less vals|no vals|fewer waltz|less waltz|fewer valses|less valses)/i, "fewer-vals"],
  [/\b(more milonga)/i, "more-milongas"],
  [/\b(fewer milonga|less milonga|no milonga)/i, "fewer-milongas"],
  [/\b(fewer repeat|less repeat|too (much|many) (of the )?same|repeat)/i, "fewer-repeats"],
  [/\b(more variety|more orchestras|mix it up|diverse)/i, "more-variety"],
  [/\b(short(er)? cortina)/i, "shorter-cortinas"],
  [/\b(long(er)? cortina)/i, "longer-cortinas"],
  [/\b(romantic|tender|lyrical|sweet)/i, "more-romantic"],
  [/\b(playful|fun|cheeky|light)/i, "more-playful"],
  [/\b(dramatic|intense|drama)/i, "more-dramatic"],
  [/\b(more vocal|more singers|sung)/i, "more-vocal"],
  [/\b(instrumental)/i, "more-instrumental"],
  [/\b(earl(y|ier) peak|peak sooner)/i, "earlier-peak"],
  [/\b(late(r)? peak|peak later)/i, "later-peak"],
];

/** Free text → feedback values by keyword, for when no model is available or its answer does not parse. */
export function feedbackFromText(text: string): Feedback[] {
  const out: Feedback[] = [];
  for (const [re, f] of KEYWORDS) if (re.test(text) && !out.includes(f)) out.push(f);
  return out;
}
