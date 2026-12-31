/**
 * 2026-12 — composing learns from the DJ's words, repeated chips and skips, and hand choices weigh more. Written
 * before the code.
 *
 * Invariants:
 *  - hand choices: a family the DJ chose by hand (learnFromEdit stamps it in `hand`) weighs up to HAND_LIMITS.familyMax
 *    (×1.6) in its slot, decaying with the age of the last hand edit; a family the DJ keeps replacing goes down in
 *    proportion to how often (never under HAND_LIMITS.familyMin); a family without a hand stamp (the repo-level store,
 *    old memories) keeps the old ×0.9–1.12 curve;
 *  - notes: `parseNoteAsks` reads en + tr notes offline and deterministically, with polarity, strength and time of night,
 *    using the orchestra profiles' names, aliases and singers; unknown words give nothing;
 *  - asks move a family's weight inside ASK_LIMITS, only in the part of the night they name, and fade with time;
 *  - chips: a chip given once changes nothing beyond tonight; from its first repeat it applies gradually (chipLevels),
 *    decaying with age, under tonight's explicit options;
 *  - skips: a DJ skip before SKIP_RULE.maxShare of a side counts (not a cortina, a rehearsal, an error); a skipped
 *    side and its family weigh a little less, a side skipped again weighs more, everything bounded and fading;
 *  - a night with no memory, or an empty one, composes exactly as before; each moved tanda says why (`taste`).
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  ASK_LIMITS,
  applyMemory,
  askFamilyFactor,
  askOptionFeedback,
  chipLevels,
  compose,
  emptyLearned,
  emptyMemory,
  familyKey,
  forgetAsk,
  forgetSkip,
  HAND_LIMITS,
  isDjSkip,
  type LearnedPreferences,
  learnedFamilyFactor,
  learnedSideFactor,
  learnFromEdit,
  learnFromSkip,
  mergeLearned,
  parseNoteAsks,
  rememberFeedback,
  SKIP_RULE,
  skipFamilyFactor,
  skipSideFactor,
  tasteOrchestras,
} from "../src/index";
import { loadCatalog } from "../src/load";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86400000).toISOString();
const song = (id: string, orchestraId: string, singer: string | null, rhythm = "tango") =>
  ({ id, title: `t-${id}`, orchestraId, orchestra: orchestraId, singer, rhythm }) as never;

describe("hand choices weigh more", () => {
  const key = "juan-d-arienzo||tango";
  const t = (ids: string[], o = "juan-d-arienzo") => ({
    index: 0,
    rhythm: "tango",
    orchestraId: o,
    songs: ids.map((id) => song(id, o, null)),
  });
  const before = {
    id: "n",
    tandas: [t(["a1", "a2"], "osvaldo-pugliese")] as never,
    opening: null,
    closing: null,
  };
  const after = { id: "n", tandas: [t(["b1", "b2"])] as never, opening: null, closing: null };

  it("a chosen family reaches ×1.6 at most, fades with time; untouched curve without a hand stamp", () => {
    let L = emptyLearned();
    for (let i = 0; i < 5; i++) L = learnFromEdit(L, before, after, daysAgo(0));
    expect(L.hand?.[`f:${key}`]).toBeTruthy();
    const f = learnedFamilyFactor(L, key, undefined, { now: NOW });
    expect(f).toBeGreaterThan(1.4);
    expect(f).toBeLessThanOrEqual(HAND_LIMITS.familyMax);
    const old = { ...L, hand: { [`f:${key}`]: daysAgo(400) } };
    const fOld = learnedFamilyFactor(old, key, undefined, { now: NOW });
    expect(fOld).toBeLessThan(f);
    expect(fOld).toBeGreaterThanOrEqual(1);
    const noStamp = { ...L, hand: undefined };
    expect(learnedFamilyFactor(noStamp, key)).toBeLessThanOrEqual(1.12);
  });

  it("a family replaced again and again goes down proportionally, bounded", () => {
    const pk = "osvaldo-pugliese||tango";
    let L = learnFromEdit(emptyLearned(), before, after, daysAgo(0));
    const once = learnedFamilyFactor(L, pk, undefined, { now: NOW });
    L = learnFromEdit(L, before, after, daysAgo(0));
    L = learnFromEdit(L, before, after, daysAgo(0));
    const thrice = learnedFamilyFactor(L, pk, undefined, { now: NOW });
    expect(once).toBeLessThan(1);
    expect(thrice).toBeLessThan(once);
    expect(thrice).toBeGreaterThanOrEqual(HAND_LIMITS.familyMin);
  });

  it("the repo-level store never carries hand stamps into the merge", () => {
    const base: LearnedPreferences = {
      ...emptyLearned(),
      families: { [key]: 3 },
      hand: { [`f:${key}`]: daysAgo(0) },
    };
    const m = mergeLearned(base, undefined);
    expect(m.hand).toBeUndefined();
    expect(learnedFamilyFactor(m, key)).toBeLessThanOrEqual(1.12);
  });

  it("hand-chosen sides weigh more too, bounded", () => {
    const L = learnFromEdit(emptyLearned(), before, after, daysAgo(0));
    const up = learnedSideFactor(L, "b1", undefined, { now: NOW });
    expect(up).toBeGreaterThan(1.15);
    expect(up).toBeLessThanOrEqual(HAND_LIMITS.sideMax);
    expect(learnedSideFactor(L, "a1", undefined, { now: NOW })).toBeGreaterThanOrEqual(HAND_LIMITS.sideMin);
  });
});

describe("notes: parseNoteAsks", () => {
  const ask = (text: string) => parseNoteAsks(text, daysAgo(0));
  const one = (text: string) => {
    const a = ask(text);
    expect(a.length, text).toBeGreaterThan(0);
    return a[0]!;
  };
  it("orchestras, by name, surname and alias, with polarity (en)", () => {
    expect(one("more D'Arienzo please")).toMatchObject({
      kind: "orchestra",
      target: "juan-d-arienzo",
      polarity: 1,
    });
    expect(one("Biagi was great tonight")).toMatchObject({
      kind: "orchestra",
      target: "rodolfo-biagi",
      polarity: 1,
    });
    expect(one("less Pugliese")).toMatchObject({
      kind: "orchestra",
      target: "osvaldo-pugliese",
      polarity: -1,
    });
    const no = one("no Pugliese before midnight");
    expect(no).toMatchObject({
      kind: "orchestra",
      target: "osvaldo-pugliese",
      polarity: -1,
      strength: 2,
      when: "early",
    });
    expect(one("Pichuco was wonderful").target).toBe("anibal-troilo");
  });
  it("rhythm, era, energy and cortinas (en)", () => {
    expect(one("less vals")).toMatchObject({ kind: "rhythm", target: "vals", polarity: -1 });
    expect(one("more milongas")).toMatchObject({ kind: "rhythm", target: "milonga", polarity: 1 });
    expect(one("more 40s")).toMatchObject({ kind: "era", target: "1940", polarity: 1 });
    expect(one("more energetic")).toMatchObject({ kind: "energy", polarity: 1 });
    expect(one("calmer please")).toMatchObject({ kind: "energy", polarity: -1 });
    expect(one("shorter cortinas")).toMatchObject({ kind: "cortina", target: "length", polarity: -1 });
  });
  it("Turkish, with suffixes", () => {
    expect(one("daha az vals")).toMatchObject({ kind: "rhythm", target: "vals", polarity: -1 });
    expect(one("daha fazla D'Arienzo")).toMatchObject({ target: "juan-d-arienzo", polarity: 1 });
    expect(one("Biagi harikaydı")).toMatchObject({ target: "rodolfo-biagi", polarity: 1 });
    expect(one("gece yarısından önce Pugliese olmasın")).toMatchObject({
      target: "osvaldo-pugliese",
      polarity: -1,
      strength: 2,
      when: "early",
    });
    expect(one("kortinalar daha kısa")).toMatchObject({ kind: "cortina", polarity: -1 });
  });
  it("singers, several asks in one note, nothing from unrelated words, deterministic", () => {
    expect(one("more Fiorentino").kind).toBe("singer");
    const two = ask("more D'Arienzo and less vals");
    expect(two.map((a) => a.kind).sort()).toEqual(["orchestra", "rhythm"]);
    expect(ask("the room was cold and the floor was full")).toEqual([]);
    expect(ask("more D'Arienzo")).toEqual(ask("more D'Arienzo"));
  });
  it("each ask keeps its provenance", () => {
    const a = one("more D'Arienzo");
    expect(a.text).toBe("more D'Arienzo");
    expect(a.from).toBe("note");
    expect(a.label).toMatch(/D'Arienzo/);
  });
});

describe("asks move families, bounded and in their part of the night", () => {
  const L = (text: string, at = daysAgo(0)): LearnedPreferences => ({
    ...emptyLearned(),
    asks: parseNoteAsks(text, at),
  });
  it("more X lifts X, no X before midnight cuts it early only", () => {
    const up = askFamilyFactor(L("more D'Arienzo"), "juan-d-arienzo||tango", null, 0.3, NOW);
    expect(up).toBeGreaterThan(1);
    expect(up).toBeLessThanOrEqual(ASK_LIMITS.max);
    const no = L("no Pugliese before midnight");
    expect(askFamilyFactor(no, "osvaldo-pugliese||tango", null, 0.3, NOW)).toBeLessThan(0.6);
    expect(askFamilyFactor(no, "osvaldo-pugliese||tango", null, 0.8, NOW)).toBe(1);
    expect(askFamilyFactor(no, "juan-d-arienzo||tango", null, 0.3, NOW)).toBe(1);
    expect(askFamilyFactor(no, "osvaldo-pugliese||tango", null, 0.3, NOW)).toBeGreaterThanOrEqual(
      ASK_LIMITS.min,
    );
  });
  it("asks fade with age", () => {
    const fresh = askFamilyFactor(L("more Biagi"), "rodolfo-biagi||tango", null, 0.5, NOW);
    const old = askFamilyFactor(L("more Biagi", daysAgo(365)), "rodolfo-biagi||tango", null, 0.5, NOW);
    expect(old).toBeLessThan(fresh);
    expect(old).toBeGreaterThanOrEqual(1);
  });
  it("rhythm, energy and cortina asks become soft option nudges", () => {
    expect(askOptionFeedback(parseNoteAsks("more vals", daysAgo(0)))).toContain("more-vals");
    // (DJ round 2: "less vals" is fewer valses, not more milongas)
    expect(askOptionFeedback(parseNoteAsks("less vals", daysAgo(0)))).toEqual(["fewer-vals"]);
    expect(askOptionFeedback(parseNoteAsks("shorter cortinas", daysAgo(0)))).toContain("shorter-cortinas");
    expect(askOptionFeedback(parseNoteAsks("calmer", daysAgo(0)))).toContain("calmer");
  });
  it("an orchestra asked for the whole night bounds its night mood (tasteOrchestras)", () => {
    expect(tasteOrchestras(L("more D'Arienzo")).get("juan-d-arienzo")).toBe("liked");
    expect(tasteOrchestras(L("less Biagi")).get("rodolfo-biagi")).toBe("avoided");
    expect(tasteOrchestras(L("no Pugliese before midnight")).has("osvaldo-pugliese")).toBe(false);
  });
  it("forgetting an ask removes it", () => {
    const l = L("more D'Arienzo and less vals");
    const f = forgetAsk(l, l.asks![0]!.id);
    expect(f.asks!.length).toBe(1);
  });
});

describe("chips apply gradually from the first repeat", () => {
  const mem = (n: number, chip: string, age = 0) => {
    let m = emptyMemory();
    for (let i = 0; i < n; i++) m = rememberFeedback(m, `p${i}`, [chip]);
    m.feedbackHistory = m.feedbackHistory.map((h) => ({ ...h, at: daysAgo(age) }));
    return m;
  };
  it("once = tonight only; twice = partial; three times = full; fades", () => {
    expect(chipLevels(mem(1, "shorter-cortinas").feedbackHistory, NOW)["shorter-cortinas"] ?? 0).toBe(0);
    const two = chipLevels(mem(2, "shorter-cortinas").feedbackHistory, NOW)["shorter-cortinas"]!;
    const three = chipLevels(mem(3, "shorter-cortinas").feedbackHistory, NOW)["shorter-cortinas"]!;
    expect(two).toBeGreaterThan(0);
    expect(two).toBeLessThan(three);
    expect(three).toBeLessThanOrEqual(1);
    const stale = chipLevels(mem(3, "shorter-cortinas", 200).feedbackHistory, NOW)["shorter-cortinas"] ?? 0;
    expect(stale).toBeLessThan(three);
  });
  it("applyMemory turns levels into options, under tonight's settings", () => {
    const one = applyMemory({ hours: 4 }, mem(1, "shorter-cortinas"), { now: NOW });
    expect(one.cortinaLengthSec).toBeUndefined();
    const two = applyMemory({ hours: 4 }, mem(2, "shorter-cortinas"), { now: NOW });
    expect(two.cortinaLengthSec).toBeLessThan(45);
    const three = applyMemory({ hours: 4 }, mem(3, "shorter-cortinas"), { now: NOW });
    expect(three.cortinaLengthSec!).toBeLessThanOrEqual(two.cortinaLengthSec!);
    expect(
      applyMemory({ hours: 4, cortinaLengthSec: 60 }, mem(3, "shorter-cortinas"), { now: NOW })
        .cortinaLengthSec,
    ).toBe(60);
    expect(
      applyMemory({ hours: 4 }, mem(2, "fewer-repeats"), { now: NOW }).orchestraRepeatGap,
    ).toBeGreaterThan(6);
    expect(applyMemory({ hours: 4 }, mem(3, "more-energetic"), { now: NOW }).floorMood).toBe("energetic");
  });
  it("an empty memory adds nothing", () => {
    const o = applyMemory({ hours: 4 }, emptyMemory(), { now: NOW });
    for (const k of [
      "cortinaLengthSec",
      "floorMood",
      "customPattern",
      "orchestraRepeatGap",
      "learned",
    ] as const)
      expect(o[k]).toBeUndefined();
    expect(o.context?.mood).toBeUndefined();
  });
});

describe("skips", () => {
  it("the skip rule: DJ skips of a side before 40 %, never cortinas, rehearsal or errors", () => {
    expect(SKIP_RULE.maxShare).toBeCloseTo(0.4);
    expect(isDjSkip({ kind: "track", elapsed: 30, length: 180 })).toBe(true);
    expect(isDjSkip({ kind: "track", elapsed: 100, length: 180 })).toBe(false);
    expect(isDjSkip({ kind: "cortina", elapsed: 5, length: 40 })).toBe(false);
    expect(isDjSkip({ kind: "track", elapsed: 5, length: 180, rehearsal: true })).toBe(false);
    expect(isDjSkip({ kind: "track", elapsed: 5, length: 180, error: true })).toBe(false);
    expect(isDjSkip({ kind: "track", elapsed: 5, length: 0 })).toBe(false);
  });
  it("a skipped side and its family weigh less; a repeated skip weighs more; bounded; forgettable", () => {
    const s = song("x1", "carlos-di-sarli", "Roberto Rufino");
    const once = learnFromSkip(undefined, s, daysAgo(0));
    const twice = learnFromSkip(once, s, daysAgo(0));
    const fk = familyKey(s as never);
    const a = skipSideFactor(once, "x1", NOW);
    const b = skipSideFactor(twice, "x1", NOW);
    expect(a).toBeLessThan(1);
    expect(b).toBeLessThan(a);
    let many = twice;
    for (let i = 0; i < 20; i++) many = learnFromSkip(many, s, daysAgo(0));
    expect(skipSideFactor(many, "x1", NOW)).toBeGreaterThanOrEqual(SKIP_RULE.sideMin);
    expect(skipFamilyFactor(once, fk, NOW)).toBeLessThan(1);
    expect(skipFamilyFactor(many, fk, NOW)).toBeGreaterThanOrEqual(SKIP_RULE.familyMin);
    expect(skipSideFactor(forgetSkip(many, "x1"), "x1", NOW)).toBe(1);
    expect(learnedSideFactor(once, "x1", undefined, { now: NOW })).toBeLessThan(1);
  });
});

describe("compose", () => {
  let deps: ReturnType<typeof loadCatalog>;
  beforeAll(() => {
    deps = loadCatalog();
  }, 600000);
  const ids = (p: { tandas: Array<{ songs: Array<{ id: string }> }> }) =>
    p.tandas.map((t) => t.songs.map((s) => s.id).join(",")).join("|");

  it("no memory, or an empty one, composes exactly as before", () => {
    for (const seed of [1, 7]) {
      const a = compose({ hours: 4, seed }, deps);
      const b = compose(
        { hours: 4, seed, learned: { ...emptyLearned(), asks: [], skips: {}, hand: {} } },
        deps,
      );
      expect(ids(b)).toBe(ids(a));
      expect(b.score.total).toBe(a.score.total);
    }
  }, 600000);

  it("asking for more D'Arienzo plays more D'Arienzo and says so", () => {
    const learned: LearnedPreferences = {
      ...emptyLearned(),
      asks: parseNoteAsks("more D'Arienzo", new Date().toISOString()),
    };
    let base = 0;
    let more = 0;
    let said = false;
    for (const seed of [1, 2, 3, 4]) {
      const a = compose({ hours: 4, seed }, deps);
      const b = compose({ hours: 4, seed, learned }, deps);
      base += a.tandas.filter((t) => t.orchestraId === "juan-d-arienzo").length;
      more += b.tandas.filter((t) => t.orchestraId === "juan-d-arienzo").length;
      said ||= b.tandas.some((t) => t.taste?.some((f) => f.kind === "asked" && f.factor > 1));
      for (const t of b.tandas) for (const f of t.taste ?? []) expect(f.factor).toBeLessThanOrEqual(2);
    }
    expect(more).toBeGreaterThanOrEqual(base);
    expect(said).toBe(true);
  }, 600000);
});
