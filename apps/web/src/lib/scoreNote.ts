import { t } from "./i18n";
import { isFeaturedEntry } from "./nightDelete";
import type { Playlist } from "./types";

/**
 * DJ round 5: the featured night is a hand-picked example night (its songs never change); its score is the engine's
 * rules applied to it, so it reads lower than a composed night: said under the score, never hidden.
 */
export function scoreNote(p: Pick<Playlist, "id" | "name">): string | null {
  return isFeaturedEntry({ playlist: p as Playlist, title: p.name })
    ? t("composer.featured_score_note")
    : null;
}
