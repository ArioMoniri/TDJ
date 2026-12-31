"use client";
import { X } from "lucide-react";
import { useBooth } from "@/lib/booth/store";
import { plural, t } from "@/lib/i18n";

/** the engine keys a "X is passed over…" banner `missing-<plan index>` (lib/booth/engine.ts markMissing) */
const isPassed = (key: string) => key.startsWith("missing-");

/** Status banners (round7-booth.md §1.1): sticky under the header, never toasts that vanish.
 *  2026-12 (rg12): two or more passed-over songs fold into one summary line with a disclosure listing them
 *  (a rehearsal with several clipless songs used to stack 5-line cards over the playing view). */
export function Banners() {
  const banners = useBooth((s) => s.banners);
  const dismiss = useBooth((s) => s.dismissBanner);
  const rehearsal = useBooth((s) => s.rehearsal);
  if (!banners.length) return null;
  const passed = banners.filter((b) => isPassed(b.key));
  const fold = passed.length >= 2;
  const rest = fold ? banners.filter((b) => !isPassed(b.key)) : banners;
  return (
    <div className="booth-banners" data-testid="booth-banners" aria-live="polite">
      {fold && (
        <div className="booth-banner booth-banner-group" role="status" data-key="missing-group">
          <details className="min-w-0 flex-1">
            <summary className="booth-banner-summary">
              <span className="min-w-0 flex-1">
                {plural(rehearsal ? "booth.banners.passed_clip" : "booth.banners.passed_any", passed.length)}
              </span>
              <span className="booth-banner-which">{t("booth.banners.show_which")}</span>
            </summary>
            <ul className="booth-banner-list">
              {passed.map((b) => (
                <li key={b.key} data-key={b.key}>
                  {b.text}
                </li>
              ))}
            </ul>
          </details>
          <button
            type="button"
            className="icon-btn icon-btn-bare -my-2"
            aria-label={t("booth.banners.dismiss")}
            onClick={() => {
              for (const b of passed) dismiss(b.key);
            }}
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      )}
      {rest.map((b) => (
        <div key={b.key} className="booth-banner" role="status" data-key={b.key}>
          <span className="min-w-0 flex-1">{b.text}</span>
          {b.action && (
            <button type="button" className="btn-plain font-semibold" onClick={b.action.run}>
              {b.action.label}
            </button>
          )}
          <button
            type="button"
            className="icon-btn icon-btn-bare -my-2"
            aria-label={t("booth.banners.dismiss")}
            onClick={() => dismiss(b.key)}
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      ))}
    </div>
  );
}
