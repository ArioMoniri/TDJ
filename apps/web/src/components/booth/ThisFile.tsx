"use client";
import { TriangleAlert } from "lucide-react";
import { gainFor } from "@/lib/booth/engine";
import { type FileFormat, fileFacts, qualityWarning, sniffFormat } from "@/lib/booth/fileFacts";
import { durationLabel } from "@/lib/booth/plan";
import { localFileFactsOf, useBooth } from "@/lib/booth/store";
import { fmtNumber, fmtSec, plural, t } from "@/lib/i18n";
import { Group, Row } from "../Form";

/** the formats' own names (not translated) */
const FORMAT_NAME: Record<Exclude<FileFormat, "unknown">, string> = {
  mp3: "MP3",
  aac: "AAC",
  m4a: "AAC (M4A)",
  alac: "Apple Lossless (M4A)",
  flac: "FLAC",
  wav: "WAV",
  aiff: "AIFF",
  ogg: "Ogg Vorbis",
  opus: "Opus",
};

const db = (n: number, signed = false) =>
  fmtNumber(n, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: signed ? "exceptZero" : "auto",
  });
const num = (s: string) => <span className="tabular-nums">{s}</span>;

/**
 * "This file" — what the DJ's own file is, for a side the Booth plays from it: format, sample rate, channels,
 * bitrate, length, loudness and the gain the Booth applies, peaks, silent head and tail, and one line when the file
 * is poor. Read-only: the numbers were recorded when the file was decoded and measured (sources/local.ts); this
 * reads them from memory and decodes nothing. Content on `surface` (a plain group), nothing sent anywhere.
 */
export function ThisFile({ i }: { i: number }) {
  const it = useBooth((s) => s.plan?.items[i]);
  const fromFile = useBooth((s) => s.sources[i] === "file");
  const target = useBooth((s) => s.settings.loudnessTargetLUFS);
  const cortinaLevelDb = useBooth((s) => s.settings.cortinaLevelDb);
  // the gain in use when this is the side playing (the DJ's trim and the peak cap included)
  const playingGain = useBooth((s) => (s.current?.planIndex === i ? s.current.gainDb : undefined));
  if (!it || !fromFile) return null;
  const rec = localFileFactsOf(it.id ?? String(it.n));
  if (!rec) return null;
  const { measured: m, match } = rec;
  const f = fileFacts({
    // a record saved before the format was read: the name still says what the file is
    format: m.format ?? sniffFormat(new Uint8Array(0), rec.name),
    sizeBytes: match.size,
    sampleRate: m.sampleRate,
    channels: m.channels,
    durationSec: m.durationSec,
    measurement: m,
    gainDb: playingGain ?? gainFor(it, m, { loudnessTargetLUFS: target, cortinaLevelDb }).gainDb,
  });
  const warning = qualityWarning(f);
  const warningText =
    warning === "clipped"
      ? t("booth.thisFile.warn_clipped", { db: db(f.truePeakDbTP ?? 0, true) })
      : warning === "lowBitrate"
        ? t("booth.thisFile.warn_low_bitrate", { n: fmtNumber(f.bitrateKbps ?? 0) })
        : warning === "lowSampleRate"
          ? t("booth.thisFile.warn_low_sample_rate", { hz: fmtNumber(f.sampleRate ?? 0) })
          : null;
  const channels =
    f.channels === "mono"
      ? t("booth.thisFile.mono")
      : f.channels === "stereo"
        ? t("booth.thisFile.stereo")
        : f.channels === "dualMono"
          ? t("booth.thisFile.dual_mono")
          : f.channels === "multi"
            ? plural("booth.thisFile.channels_n", f.channelCount ?? 0)
            : null;
  return (
    <Group
      header={t("booth.thisFile.header")}
      footer={t("booth.thisFile.footer")}
      data-testid="booth-this-file"
      data-warning={warning ?? undefined}
    >
      {f.format !== "unknown" && (
        <Row
          label={t("booth.thisFile.format")}
          sub={f.lossy ? t("booth.thisFile.lossy") : t("booth.thisFile.lossless")}
          value={FORMAT_NAME[f.format]}
          data-testid="this-file-format"
        />
      )}
      {f.sampleRate !== undefined && (
        <Row
          label={t("booth.thisFile.sample_rate")}
          value={num(t("audioDetails.hz", { p1: fmtNumber(f.sampleRate) }))}
        />
      )}
      {channels && <Row label={t("booth.thisFile.channels")} value={channels} />}
      {f.bitrateKbps !== undefined && (
        <Row
          label={t("booth.thisFile.bitrate")}
          value={num(t("booth.thisFile.bitrate_value", { n: fmtNumber(f.bitrateKbps) }))}
        />
      )}
      {f.durationSec !== undefined && (
        <Row label={t("booth.thisFile.duration")} value={num(durationLabel(f.durationSec))} />
      )}
      {f.lufs !== undefined && (
        <Row
          label={t("booth.thisFile.loudness")}
          value={num(t("booth.level.lufs_value", { db: db(f.lufs) }))}
        />
      )}
      {f.gainDb !== undefined && (
        <Row label={t("booth.thisFile.gain", { target })} value={num(`${db(f.gainDb, true)} dB`)} />
      )}
      {f.peakDbFS !== undefined && (
        <Row label={t("booth.thisFile.peak")} value={num(`${db(f.peakDbFS)} dBFS`)} />
      )}
      {f.truePeakDbTP !== undefined && (
        <Row label={t("booth.thisFile.true_peak")} value={num(`${db(f.truePeakDbTP)} dBTP`)} />
      )}
      {f.headSilenceSec !== undefined && (
        <Row label={t("booth.thisFile.head_silence")} value={num(fmtSec(f.headSilenceSec))} />
      )}
      {f.tailSilenceSec !== undefined && (
        <Row label={t("booth.thisFile.tail_silence")} value={num(fmtSec(f.tailSilenceSec))} />
      )}
      {warningText && (
        <div className="cell items-start" data-testid="this-file-warning" role="note">
          <TriangleAlert
            size={16}
            strokeWidth={2}
            className="mt-0.5 shrink-0 text-[var(--system-gold)]"
            aria-hidden
          />
          <span className="text-footnote min-w-0 flex-1 text-[var(--label)]">{warningText}</span>
        </div>
      )}
    </Group>
  );
}
