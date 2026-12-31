"use client";
import {
  chipLevels,
  emptyLearned,
  forgetAsk,
  forgetSkip,
  type LearnedPreferences,
  type NoteAsk,
  staticProfile,
  withNoteAsks,
} from "@tdj/core";
import { useState } from "react";
import { ActionRow, Group, Row } from "@/components/Form";
import { aiFetch, hasOwnModel } from "@/lib/ai/client";
import { t as tx } from "@/lib/i18n";
import type { MsgKey } from "@/lib/i18n/en";
import { useStore } from "@/lib/store";

const CHIP: Record<string, MsgKey> = {
  "more-energetic": "learning.chip.more_energetic",
  calmer: "learning.chip.calmer",
  "more-vals": "learning.chip.more_vals",
  "fewer-vals": "learning.chip.fewer_vals",
  "more-milongas": "learning.chip.more_milongas",
  "fewer-milongas": "learning.chip.fewer_milongas",
  "shorter-cortinas": "learning.chip.shorter_cortinas",
  "longer-cortinas": "learning.chip.longer_cortinas",
  "fewer-repeats": "learning.chip.fewer_repeats",
};
const orchName = (id: string) => staticProfile(id)?.name ?? id.replace(/-/g, " ");
const familyName = (k: string) => {
  const [o, singer, rhythm] = k.split("|");
  return `${orchName(o ?? "")} · ${singer ? singer.replace(/\b\w/g, (c) => c.toUpperCase()) : tx("learning.instrumental")} · ${rhythm ?? ""}`;
};
const day = (iso: string) => (iso ? iso.slice(0, 10) : "");

/** a forget button inside a row: a 44 pt target, the system's destructive colour */
function Forget({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="btn-plain min-h-11 min-w-11 px-2 text-[var(--destructive)]"
      aria-label={label}
      onClick={onClick}
      data-testid="learning-forget"
    >
      {tx("learning.forget")}
    </button>
  );
}

/**
 * 2026-12 — Settings → Learning (core signals.ts): what the DJ's notes asked for, the chips they repeat, the sides they
 * skip and the families they chose by hand, each with where it came from and a way to forget it. All on this device.
 */
export function LearningSignals() {
  const memory = useStore((s) => s.memory);
  const settings = useStore((s) => s.settings);
  const updateMemory = useStore((s) => s.updateMemory);
  const [aiBusy, setAiBusy] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const L = memory.learned;
  const asks = withNoteAsks(L, memory)?.asks ?? [];
  const levels = chipLevels(memory.feedbackHistory);
  const skips = Object.entries(L?.skips ?? {}).sort((a, b) => b[1].at.localeCompare(a[1].at));
  const hand = Object.entries(L?.hand ?? {})
    .filter(([k]) => k.startsWith("f:") && L?.families?.[k.slice(2)] !== undefined)
    .map(([k, at]) => ({ key: k.slice(2), at, w: L!.families![k.slice(2)]! }))
    .sort((a, b) => b.w - a.w);
  const edit = (fn: (l: LearnedPreferences) => LearnedPreferences) =>
    updateMemory((m) => ({
      ...m,
      learned: fn(m.learned ?? emptyLearned()),
      updatedAt: new Date().toISOString(),
    }));
  const forgetChip = (chip: string) =>
    updateMemory((m) => ({
      ...m,
      feedbackHistory: m.feedbackHistory
        .map((h) => ({ ...h, feedback: h.feedback.filter((f) => f !== chip) }))
        .filter((h) => h.feedback.length || h.instruction),
      updatedAt: new Date().toISOString(),
    }));
  const forgetHand = (key: string) =>
    edit((l) => {
      const families = { ...(l.families ?? {}) };
      delete families[key];
      const h = { ...(l.hand ?? {}) };
      delete h[`f:${key}`];
      return { ...l, families, hand: h };
    });
  const readWithAi = async () => {
    setAiBusy("busy");
    try {
      const notes = memory.notes.filter((n) => n.source === "dj").slice(0, 30);
      const r = await aiFetch("/api/ai/notes", { notes }, settings);
      const j = (await r.json()) as { asks?: NoteAsk[] };
      if (!r.ok || !Array.isArray(j.asks)) throw new Error("no");
      edit((l) => ({
        ...l,
        asks: [...(l.asks ?? []).filter((a) => a.from !== "ai"), ...j.asks!].slice(0, 60),
      }));
      setAiBusy("done");
    } catch {
      setAiBusy("fail");
    }
  };
  const askSub = (a: NoteAsk) =>
    `${tx(a.from === "ai" ? "learning.from_ai" : "learning.from_note", { text: a.text })} · ${day(a.at)}${
      a.when ? ` · ${tx(a.when === "early" ? "learning.early" : "learning.late")}` : ""
    }`;
  return (
    <>
      <Group
        header={tx("learning.notes_header")}
        footer={tx("learning.notes_footer")}
        data-testid="learning-asks"
      >
        {asks.length ? (
          asks.map((a) => (
            <Row key={`${a.id}@${a.at}`} label={a.label} sub={askSub(a)} data-testid="learning-ask">
              <Forget
                label={tx("learning.forget_item", { label: a.label })}
                onClick={() => edit((l) => forgetAsk(l, a))}
              />
            </Row>
          ))
        ) : (
          <Row label={tx("learning.notes_none")} />
        )}
        {hasOwnModel(settings) && memory.notes.some((n) => n.source === "dj") && (
          <ActionRow
            label={tx(
              aiBusy === "busy"
                ? "learning.ai_busy"
                : aiBusy === "done"
                  ? "learning.ai_done"
                  : aiBusy === "fail"
                    ? "learning.ai_fail"
                    : "learning.ai_read",
            )}
            busy={aiBusy === "busy"}
            onClick={() => void readWithAi()}
          />
        )}
      </Group>
      <Group
        header={tx("learning.chips_header")}
        footer={tx("learning.chips_footer")}
        data-testid="learning-chips"
      >
        {Object.keys(levels).length ? (
          Object.entries(levels).map(([chip, lv]) => (
            <Row
              key={chip}
              label={CHIP[chip] ? tx(CHIP[chip]!) : chip}
              sub={tx(lv >= 0.75 ? "learning.chip_full" : "learning.chip_partial")}
              data-testid="learning-chip"
            >
              <Forget label={tx("learning.forget_item", { label: chip })} onClick={() => forgetChip(chip)} />
            </Row>
          ))
        ) : (
          <Row label={tx("learning.chips_none")} />
        )}
      </Group>
      <Group
        header={tx("learning.skips_header")}
        footer={tx("learning.skips_footer")}
        data-testid="learning-skips"
      >
        {skips.length ? (
          skips.slice(0, 20).map(([id, k]) => (
            <Row
              key={id}
              label={familyName(k.family)}
              sub={tx("learning.skipped_times", { n: k.n, date: day(k.at) })}
              data-testid="learning-skip"
            >
              <Forget
                label={tx("learning.forget_item", { label: familyName(k.family) })}
                onClick={() => edit((l) => forgetSkip(l, id))}
              />
            </Row>
          ))
        ) : (
          <Row label={tx("learning.skips_none")} />
        )}
      </Group>
      <Group
        header={tx("learning.hand_header")}
        footer={tx("learning.hand_footer")}
        data-testid="learning-hand"
      >
        {hand.length ? (
          hand.slice(0, 20).map((h) => (
            <Row
              key={h.key}
              label={familyName(h.key)}
              sub={`${tx(h.w > 0 ? "learning.hand_chosen" : "learning.hand_replaced")} · ${day(h.at)}`}
              data-testid="learning-hand-row"
            >
              <Forget
                label={tx("learning.forget_item", { label: familyName(h.key) })}
                onClick={() => forgetHand(h.key)}
              />
            </Row>
          ))
        ) : (
          <Row label={tx("learning.hand_none")} />
        )}
      </Group>
    </>
  );
}
