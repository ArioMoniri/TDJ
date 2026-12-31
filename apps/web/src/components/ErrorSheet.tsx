"use client";
import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CONN_LOG_EVENT, formatConnLog, readConnLog } from "@/lib/connections/connLog";
import { t } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { Sheet } from "./Sheet";

/**
 * 1.1.7 (owner: "better UI should be in pop-ups errors"): the app's error and refusal sheet, Apple-style. A medium
 * detent with the grabber and one Close (×) glass button; a large glyph, a short bold title, one plain sentence;
 * the provider's own words in a quiet box only when they really are the provider's; a compact numbered checklist
 * with copy buttons; one filled 50 pt primary action at the bottom and plain secondary actions under it.
 */
export interface ErrorStep {
  text: string;
  /** a value the DJ pastes elsewhere (a redirect URI, a Client ID) */
  copy?: string;
}
export interface ErrorAction {
  label: string;
  onClick: () => void;
  id?: string;
  busy?: boolean;
}

export async function copyText(v: string, done = t("errors.copied")) {
  try {
    await navigator.clipboard.writeText(v);
    toast(done);
    return true;
  } catch {
    toast(t("connectors.copy_failed_select_the_text_and"));
    return false;
  }
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn shrink-0"
      aria-label={t("errors.copy_x", { what: label })}
      onClick={async () => {
        if (await copyText(value)) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      {done ? (
        <Check size={17} className="text-[var(--tint)]" />
      ) : (
        <Copy size={17} className="text-[var(--tint)]" />
      )}
    </button>
  );
}

/** "Show details": the on-device Connection log of one service, with Copy log */
export function ConnLogPanel({ service, id }: { service: string | readonly string[]; id?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: a list of names is compared by its names
  useEffect(() => {
    const read = () => setText(formatConnLog(readConnLog(), service));
    read();
    window.addEventListener(CONN_LOG_EVENT, read);
    return () => window.removeEventListener(CONN_LOG_EVENT, read);
  }, [String(service)]);
  // DJ round 3 (N5): opened at a sheet's foot, the log and its Copy log come fully into view (Copy log was cut by the
  // sheet's bottom edge)
  const copyRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const r = requestAnimationFrame(() => copyRef.current?.scrollIntoView?.({ block: "nearest" }));
    return () => cancelAnimationFrame(r);
  }, [open]);
  return (
    <div className="err-log" id={id}>
      <button
        type="button"
        className="btn-plain w-full"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        data-testid="conn-log-toggle"
      >
        {open ? t("errors.hide_details") : t("errors.show_details")}
      </button>
      {open && (
        <div className="err-log-body">
          <pre className="select-text" data-testid="conn-log">
            {text || t("errors.log_empty")}
          </pre>
          <p className="err-note">{t("errors.log_private")}</p>
          <button
            type="button"
            className="btn-plain w-full"
            disabled={!text}
            onClick={() => void copyText(text, t("errors.log_copied"))}
            data-testid="conn-log-copy"
            ref={copyRef}
          >
            {t("errors.copy_log")}
          </button>
        </div>
      )}
    </div>
  );
}

export function ErrorSheet({
  open,
  onClose,
  title,
  glyph,
  tone = "warn",
  message,
  said,
  steps,
  facts,
  primary,
  secondary = [],
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  glyph: ReactNode;
  tone?: "warn" | "error" | "info";
  message: ReactNode;
  /** the provider's own words: only when they really are the provider's */
  said?: { who: string; text: string };
  steps?: ErrorStep[];
  facts?: { label: string; value: string; copy?: string; id?: string }[];
  primary?: ErrorAction;
  secondary?: ErrorAction[];
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      closeX
      detents={["medium", "large"]}
      testId={testId}
      initialFocus="title"
      footer={
        primary || secondary.length ? (
          <div className="err-actions">
            {primary && (
              <button
                type="button"
                className="btn btn-primary w-full"
                onClick={primary.onClick}
                disabled={primary.busy}
                aria-busy={primary.busy || undefined}
                id={primary.id}
              >
                {primary.label}
              </button>
            )}
            {secondary.map((a) => (
              <button type="button" key={a.label} className="btn-plain w-full" onClick={a.onClick} id={a.id}>
                {a.label}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      <div className="err-sheet">
        <div className={`err-glyph err-${tone}`} aria-hidden>
          {glyph}
        </div>
        <p className="err-message">{message}</p>
        {said && (
          <div className="err-said" id="not-listed-said">
            <span className="err-said-who">{said.who}</span>
            <span className="select-text">{said.text}</span>
          </div>
        )}
        {facts && facts.length > 0 && (
          <ul className="err-list">
            {facts.map((f) => (
              <li key={f.label} className="err-row" id={f.id}>
                <span className="err-row-text">
                  <span className="err-row-label">{f.label}</span>
                  <span className="err-row-value select-text">{f.value}</span>
                </span>
                {f.copy && <CopyButton value={f.copy} label={f.label} />}
              </li>
            ))}
          </ul>
        )}
        {steps && steps.length > 0 && (
          <ol className="err-list" data-testid="error-steps">
            {steps.map((s, i) => (
              <li key={s.text} className="err-row" data-testid="not-listed-check">
                <span className="err-num" aria-hidden>
                  {i + 1}
                </span>
                <span className="err-row-text select-text">{s.text}</span>
                {s.copy && <CopyButton value={s.copy} label={s.text.slice(0, 40)} />}
              </li>
            ))}
          </ol>
        )}
        {children}
      </div>
    </Sheet>
  );
}
