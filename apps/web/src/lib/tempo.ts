import { normaliseBpm } from "@tdj/core";
import { t } from "@/lib/i18n";
/**
 * Round 21: "126 BPM · −11.5 dB" for a row — only what was measured (Deezer, the analysed preview or the DJ's).
 * 2026-12 (the DJ walkthrough: the Swap sheet's header said "165 BPM" and the chip on the same song "83 BPM"): the
 * tempo is read at the rhythm's beat level, the one the song's chip shows (lib/songData bpmChoice). A row with no
 * rhythm shows the measured number.
 */
export function tempoLevel(s: {
  rhythm?: string | null;
  tempo?: { bpm: number } | null;
  level?: { gainDb: number } | null;
}): string {
  const out: string[] = [];
  if (s.tempo?.bpm)
    out.push(
      t("tempo.bpm", { p1: Math.round(s.rhythm ? normaliseBpm(s.tempo.bpm, s.rhythm) : s.tempo.bpm) }),
    );
  if (typeof s.level?.gainDb === "number")
    out.push(t("tempo.db", { p1: s.level.gainDb.toFixed(1).replace("-", "−") }));
  return out.join(" · ");
}
