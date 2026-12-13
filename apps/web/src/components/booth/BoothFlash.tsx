"use client";
import { useFlash } from "@/lib/booth/flash";
import { t } from "@/lib/i18n";

/** The plate that names the key's action (lib/booth/flash.ts). Seen, not announced: the buttons carry the state. */
export function BoothFlash() {
  const f = useFlash((s) => s.flash);
  if (!f) return null;
  return (
    <div
      className="booth-flash"
      key={f.n}
      data-armed={f.armed || undefined}
      data-testid="booth-flash"
      aria-hidden
    >
      <span className="booth-flash-text">{f.text}</span>
      {f.armed && <span className="booth-flash-sub">{t("booth.flash.press_again")}</span>}
    </div>
  );
}
