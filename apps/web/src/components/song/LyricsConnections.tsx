"use client";
import { MicVocal } from "lucide-react";
import { useState } from "react";
import { fingerprint, lastTest, recordTest, useLastTests, verdictOf } from "@/lib/connections/lastTest";
import { outcomeMessage, type TestOutcome, testLyricsKey } from "@/lib/connections/testConnection";
import { t } from "@/lib/i18n";
import { useLyricsSources } from "@/lib/lyricsSources";
import { PasteField } from "../Connections";
import { ConnLogPanel } from "../ErrorSheet";
import { ActionRow, Group, SwitchRow, Tile } from "../Form";
import { KeyLink } from "../ui/KeyLink";

/**
 * 2026-12 (DJ round 2, F5): a lyrics key gets the same field as the YouTube and AI keys (components/Connections.tsx
 * → PasteField: dots, the eye, "ends in …", Save, the Keychain in the apps) and its own "Test connection", whose
 * answer is the key's status (lib/connections/lastTest.ts) and a step in the Connection log.
 */
function KeyField({ provider, source }: { provider: "musixmatch" | "genius"; source: string }) {
  const key = useLyricsSources((s) => s[provider].key);
  useLastTests();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestOutcome | null>(null);
  const id = `lyrics:${provider}`;
  const fp = fingerprint(key);
  const last = key ? lastTest(id, fp) : null;
  const shown: Pick<TestOutcome, "ok" | "code" | "status"> | null = result ?? last;
  const verdict = key ? verdictOf(last?.code) : null;
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const o = await testLyricsKey(provider, useLyricsSources.getState()[provider].key, (...a) =>
        fetch(...a),
      );
      setResult(o);
      if (key) recordTest(id, fp, o);
    } finally {
      setBusy(false);
    }
  };
  const m = shown ? outcomeMessage("lrclib", { ...shown, ok: shown.ok, code: shown.code }, source) : null;
  return (
    <>
      <div className="cell" data-testid={`lyrics-key-${provider}`}>
        <div className="min-w-0 flex-1">
          <PasteField
            guideId={`lyrics-${provider}`}
            kind="lyrics_key"
            name={t("song.lyrics_key", { source })}
            secret
            lyrics={provider}
          />
        </div>
      </div>
      {key && (
        <div className="cell" data-testid={`lyrics-key-status-${provider}`} data-state={verdict ?? undefined}>
          <span className="text-footnote min-w-0 flex-1 text-[var(--label-2)]">
            {t(`guide.state.${verdict ?? "untested"}`)}
          </span>
        </div>
      )}
      <ActionRow
        label={t("guide.test")}
        onClick={() => void run()}
        busy={busy}
        disabled={!key}
        id={`lyrics-test-${provider}`}
      />
      {m && (
        <p
          role="status"
          aria-live="polite"
          className={`cell text-footnote ${shown?.ok ? "text-[var(--system-green)]" : "text-[var(--destructive-text)]"}`}
          data-testid={`lyrics-test-result-${provider}`}
          data-code={shown?.code}
        >
          {shown?.ok ? t("guide.state.connected") : t(m.key, m.vars)}
        </p>
      )}
      {result && !result.ok && (
        <div className="cell">
          <div className="min-w-0 flex-1">
            <ConnLogPanel service="lyrics" id={`lyrics-test-log-${provider}`} />
          </div>
        </div>
      )}
    </>
  );
}

/** where each lyrics key is made (the provider's own page for a new API client) */
export const LYRICS_KEY_PAGE = {
  musixmatch: "https://developer.musixmatch.com/signup",
  genius: "https://genius.com/api-clients",
} as const;

/**
 * 2026-11 — Settings → Connections → Lyrics keys: the two lyrics sources that need a key of your own. Musixmatch
 * (its official API: its free tier gives part of the text) and Genius (credits and a link, never the words) are
 * opt-in, their keys kept in this browser only and sent with each search alone. LRCLIB, which needs no key, has its
 * row in the list above (More services). 2026-12: each key field has the link to the page where that key is made.
 */
export function LyricsConnections() {
  const mx = useLyricsSources((s) => s.musixmatch);
  const gn = useLyricsSources((s) => s.genius);
  const set = useLyricsSources((s) => s.set);
  const tile = (
    <Tile color="#ff2d55">
      <MicVocal size={16} strokeWidth={2} />
    </Tile>
  );
  return (
    <section id="lyrics-sources" data-testid="lyrics-sources">
      <Group header={t("song.lyrics_keys_header")} footer={t("song.lyrics_sources_settings_footer")}>
        <SwitchRow
          label="Musixmatch"
          sub={t("song.lyrics_src_musixmatch_sub")}
          checked={mx.on}
          onChange={(on) => set({ musixmatch: { ...mx, on } })}
          tile={tile}
        />
        {mx.on && (
          <>
            <KeyField provider="musixmatch" source="Musixmatch" />
            <KeyLink
              url={LYRICS_KEY_PAGE.musixmatch}
              label={t("song.lyrics_key_get", { source: "Musixmatch" })}
              testId="lyrics-key-link-musixmatch"
            />
          </>
        )}
        <SwitchRow
          label="Genius"
          sub={t("song.lyrics_src_genius_sub")}
          checked={gn.on}
          onChange={(on) => set({ genius: { ...gn, on } })}
          tile={tile}
        />
        {gn.on && (
          <>
            <KeyField provider="genius" source="Genius" />
            <KeyLink
              url={LYRICS_KEY_PAGE.genius}
              label={t("song.lyrics_key_get", { source: "Genius" })}
              testId="lyrics-key-link-genius"
            />
          </>
        )}
      </Group>
    </section>
  );
}
