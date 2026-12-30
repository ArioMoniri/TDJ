"use client";
import { MicVocal } from "lucide-react";
import { useState } from "react";
import { KEYCHAIN_KEY } from "@/lib/app/target";
import { t } from "@/lib/i18n";
import { saveLyricsKey, useLyricsSources } from "@/lib/lyricsSources";
import { Group, SwitchRow, Tile } from "../Form";
import { KeyLink } from "../ui/KeyLink";

/** apps: the Keychain holds the key (lib/lyricsSources.ts → saveLyricsKey); never written to the page's storage */
const APP = process.env.NEXT_PUBLIC_TDJ_TARGET === "app";

function KeyInput({ provider }: { provider: "musixmatch" | "genius" }) {
  const cur = useLyricsSources((s) => s[provider]);
  const set = useLyricsSources((s) => s.set);
  const [draft, setDraft] = useState<string | null>(null);
  const saved = APP && cur.key === KEYCHAIN_KEY;
  const commit = () => {
    if (draft === null) return;
    const v = draft.trim();
    setDraft(null);
    if (v || cur.key) void saveLyricsKey(provider, v).catch(() => {});
  };
  return (
    <input
      id={`lyrics-key-${provider}`}
      type="password"
      autoComplete="off"
      spellCheck={false}
      className="min-h-11 min-w-0 flex-1 bg-transparent text-right focus-ring"
      value={APP ? (draft ?? "") : cur.key}
      placeholder={saved ? t("settings.saved_in_your_keychain") : t("song.lyrics_key_placeholder")}
      onChange={(e) =>
        APP ? setDraft(e.target.value) : set({ [provider]: { ...cur, key: e.target.value.trim() } })
      }
      onBlur={APP ? commit : undefined}
      onKeyDown={APP ? (e) => e.key === "Enter" && commit() : undefined}
      data-testid={`lyrics-key-${provider}`}
    />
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
            <label className="cell" htmlFor="lyrics-key-musixmatch">
              <span className="min-w-0 flex-[0_1_45%]">{t("song.lyrics_key", { source: "Musixmatch" })}</span>
              <KeyInput provider="musixmatch" />
            </label>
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
            <label className="cell" htmlFor="lyrics-key-genius">
              <span className="min-w-0 flex-[0_1_45%]">{t("song.lyrics_key", { source: "Genius" })}</span>
              <KeyInput provider="genius" />
            </label>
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
