"use client";
import { ExternalLink } from "lucide-react";
import { APP } from "@/lib/app/target";
import { openExternal } from "@/lib/openLink";

/**
 * 2026-12 (the DJ walkthrough, items 28 and 30: a key field with no word on where that key is made) — the row under
 * a key field: the provider's own page where the key is made, in a new tab (the system browser in the apps). A full
 * 44 px row, not a link inside a sentence.
 */
export function KeyLink({ url, label, testId }: { url: string; label: string; testId?: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="cell cell-tap text-[var(--tint)]"
      data-testid={testId}
      data-key-link=""
      onClick={(e) => {
        if (APP) {
          e.preventDefault();
          void openExternal(url);
        }
      }}
    >
      <span className="min-w-0 flex-1 whitespace-normal">{label}</span>
      <ExternalLink size={16} strokeWidth={2} className="shrink-0" aria-hidden />
    </a>
  );
}
