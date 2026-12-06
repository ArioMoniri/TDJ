"use client";
import type { Playlist } from "@tdj/core";
import { Printer } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EmptyState } from "@/components/EmptyState";
import { Group } from "@/components/Form";
import { PageHeader } from "@/components/PageHeader";
import { APP } from "@/lib/app/target";
import { downloadBlob } from "@/lib/download";
import { type Locale, type MsgKey, tIn } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/useT";
import {
  PRINT_CSS,
  PRINT_STASH,
  type PrintWords,
  printBody,
  printDocument,
  printFileName,
  printModel,
  printWay,
} from "@/lib/printNight";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";

/** the sheet's words in one language */
function wordsIn(locale: Locale): PrintWords {
  const t = (key: MsgKey, vars?: Record<string, unknown>) => tIn(locale, key, vars);
  return {
    instrumental: t("common.instrumental"),
    cortina: t("print.cortina"),
    opening: t("print.opening"),
    closing: t("print.closing"),
    break: (minutes) => t("print.break", { minutes }),
    rhythm: (r) => (r === "tango" || r === "vals" || r === "milonga" ? t(`tandaType.${r}` as MsgKey) : r),
    summary: (m) =>
      t("print.summary", {
        hours: m.hours,
        minutes: String(m.minutes).padStart(2, "0"),
        tandas: m.tandas,
        songs: m.songs,
      }),
    span: (m) =>
      m.times === "clock" ? `${m.start} → ${m.end}` : t("print.span_elapsed", { start: m.start, end: m.end }),
    footer: t("print.footer"),
  };
}

/**
 * 2026-12 — the night's set list for paper (Export → "Print / Save as PDF", the Mac's File → Print Set List…).
 * The page shows the sheet as it prints (black on white) and prints only the sheet: a copy of it sits directly
 * under <body> (`.print-root`), and the print stylesheet (globals.css) hides everything else. `?go=1` opens the
 * print dialog once the sheet is on the page. iPhone and iPad in the app have no print dialog in the web view:
 * there the same sheet leaves as one HTML file through the share sheet (lib/printNight.ts `printWay`).
 */
export default function PrintPage() {
  const t = useT();
  const locale = useLocale();
  const current = useStore((s) => s.playlist);
  const [given, setGiven] = useState<Playlist | null>(null);
  const [startAt, setStartAt] = useState("");
  const [mounted, setMounted] = useState(false);
  const went = useRef(false);

  useEffect(() => {
    setMounted(true);
    // a night from History (not the one open in Compose) is handed over by the Export sheet
    if (!new URLSearchParams(location.search).has("night")) return;
    try {
      const raw = sessionStorage.getItem(PRINT_STASH);
      if (raw) setGiven(JSON.parse(raw) as Playlist);
    } catch {}
  }, []);

  const night = given ?? current;
  const words = useMemo(() => wordsIn(locale), [locale]);
  const model = useMemo(() => {
    if (!night?.tandas?.length) return null;
    try {
      return printModel(night, { startAt });
    } catch {
      return null;
    }
  }, [night, startAt]);
  const body = useMemo(() => (model ? printBody(model, words) : ""), [model, words]);
  const way = mounted
    ? printWay({ app: APP, platform: window.__TDJ_NATIVE__?.platform })
    : ("dialog" as const);

  const print = useCallback(async () => {
    if (!model) return;
    if (way === "dialog") {
      window.print();
      return;
    }
    const name = printFileName(model.name);
    const html = printDocument(model, words, locale);
    try {
      const file = new File([html], name, { type: "text/html" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: model.name });
        return;
      }
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return; // the DJ closed the share sheet
    }
    await downloadBlob(name, html, "text/html");
    toast(t("print.saved"));
  }, [model, way, words, locale, t]);

  // Export's entry and the Mac menu arrive with ?go=1: the dialog opens once, when the sheet is on the page
  useEffect(() => {
    if (!mounted || !model || went.current || way !== "dialog") return;
    const q = new URLSearchParams(location.search);
    if (!q.has("go")) return;
    went.current = true;
    q.delete("go");
    const rest = q.toString();
    history.replaceState(history.state, "", `${location.pathname}${rest ? `?${rest}` : ""}`);
    const id = window.setTimeout(() => window.print(), 250);
    return () => window.clearTimeout(id);
  }, [mounted, model, way]);

  const label = way === "share" ? t("print.share") : t("exportSheet.print");
  return (
    <div data-testid="print-page">
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant stylesheet (lib/printNight.ts) */}
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <PageHeader
        title={t("print.title")}
        subtitle={model ? `${model.name} · ${words.summary(model)}` : undefined}
        primary={
          model ? (
            <button
              type="button"
              className="btn btn-primary min-h-11 gap-2 px-4"
              onClick={() => void print()}
              data-testid="print-go"
            >
              <Printer size={16} strokeWidth={2} aria-hidden />
              {label}
            </button>
          ) : undefined
        }
      />
      {mounted && !model && (
        <EmptyState
          action={
            <Link href="/" className="btn btn-primary min-h-11">
              {t("history.compose_a_night")}
            </Link>
          }
        >
          <span data-testid="print-none">
            <strong className="block">{t("print.none")}</strong>
            {t("print.none_sub")}
          </span>
        </EmptyState>
      )}
      {model && (
        <>
          <Group
            footer={`${t("print.start_footer")} ${way === "share" ? t("print.share_note") : t("print.paper_note")}`}
          >
            <div className="cell flex-wrap gap-3">
              <label htmlFor="print-start" className="min-w-0 flex-1" data-row-label>
                {t("print.start_time")}
              </label>
              <input
                id="print-start"
                type="time"
                step={60}
                className="field min-h-11 w-32 tabular-nums"
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                data-testid="print-start"
              />
            </div>
          </Group>
          <div className="print-paper" data-testid="print-preview" data-times={model.times}>
            {/* biome-ignore lint/security/noDangerouslySetInnerHtml: printBody escapes every name and title (printNight.test.ts) */}
            <div className="print-sheet" dangerouslySetInnerHTML={{ __html: body }} />
          </div>
          {createPortal(
            <div className="print-root" data-testid="print-root" aria-hidden>
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the same escaped markup as the preview */}
              <div className="print-sheet" dangerouslySetInnerHTML={{ __html: body }} />
            </div>,
            document.body,
          )}
        </>
      )}
    </div>
  );
}
