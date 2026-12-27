"use client";
import { favouriteTable, isFavouriteSide, type SongFilters } from "@tdj/core";
import { ChevronRight, Database, History, ListPlus, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FeaturedCard } from "@/components/FeaturedCard";
import { Group, Row } from "@/components/Form";
import { GlassRefraction } from "@/components/GlassRefraction";
import { LibraryRow, libraryItem } from "@/components/library/LibraryRow";
import { SEARCH_FOCUS_EVENT, SEARCH_OPEN_KEY } from "@/components/Nav";
import { NightCover } from "@/components/NightCover";
import { PageHeader } from "@/components/PageHeader";
import { Sheet } from "@/components/Sheet";
import { orchestraLabel, singerLabel } from "@/components/search/SearchChips";
import { SectionAction, Shelf, ShelfSkeleton } from "@/components/ui/Shelf";
import { SmartSearchField, SmartSearchResults } from "@/components/ui/SmartSearch";
import { orchestraPlaceholder } from "@/lib/artwork";
import { favouritesOf } from "@/lib/favourites";
import { useMediaQuery } from "@/lib/hooks";
import { fmtNumber, t as tx } from "@/lib/i18n";
import { nightSub } from "@/lib/nightName";
import { isGuitarsLabel, orchestraQuery } from "@/lib/orchestraName";
import { PlayListContext, tapPlay } from "@/lib/playback";
import type { Version } from "@/lib/smartSearch";
import { useStore } from "@/lib/store";
import { usePageQuery } from "@/lib/usePageQuery";
import { shownOrder, useSmartSearch } from "@/lib/useSmartSearch";
import { forgetSearches, recentSearches, rememberSearch } from "@/lib/useSongSearch";

interface Meta {
  meta: { songs: number; orchestras: number; singers: number; builtAt: string };
  orchestras: Array<{ id: string; name: string; count: number; tier: number; style?: string }>;
}

/** what the empty Library offers to try (each shows a part of the syntax: words across fields, years, filters) */
const EXAMPLES = [
  "di sarli rufino 1941",
  "pugliese 40s",
  "d'arienzo instrumental",
  "otv vals",
  "laurenz milonga",
];

/**
 * The Library (2026-11, "search doesn't work nicely"): one field over the whole catalogue through the shared search
 * (POST /api/search → core `searchSongs`): words across title, orchestra, singer and year, typo-tolerant, with inline
 * filters ("40s", "vals", "instrumental"), chips with counts, matched words marked, "Did you mean", recent searches,
 * ↑ ↓ Enter Esc on the field, 50 results a page.
 */
export default function Library() {
  // 2026-11: the search text survives reload, back / forward and a visit elsewhere (`?q=`, lib/usePageQuery.ts)
  const [q, setQ] = usePageQuery("library");
  const [filters, setFilters] = useState<SongFilters>({});
  const [meta, setMeta] = useState<Meta | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [grouped, setGrouped] = useState(false);
  // 2026-12 (Search as a music app groups it): how many orchestra / singer rows the result sections show
  const [moreOrch, setMoreOrch] = useState(false);
  const [moreSing, setMoreSing] = useState(false);
  const phone = useMediaQuery("(max-width: 599.98px)");
  const [recent, setRecent] = useState<string[]>([]);
  const [findAt, setFindAt] = useState<{ i: number; n: number }>({ i: -1, n: 0 });
  const memory = useStore((s) => s.memory);
  const history = useStore((s) => s.history);
  const desktop = useMediaQuery("(hover: hover) and (pointer: fine)");
  // the DJ's dancer favourites (this device's memory): sent with the query so the ♥ chip counts and filters them
  const favourites = useMemo(() => {
    const F = favouritesOf(memory);
    if (!F) return [];
    const T = favouriteTable(F, Date.now());
    return Object.keys(T.sides).filter((id) => isFavouriteSide(T, id));
  }, [memory]);
  const request = useMemo(
    () => ({ ...filters, ...(favourites.length ? { favourites } : {}) }),
    [filters, favourites],
  );
  // 2026-11: the one smart search (components/ui/SmartSearch.tsx): completions, "Did you mean", the versions by
  // work once a title is complete, the DJ's Spotify merged in; the rows stay the Library's own
  const s = useSmartSearch({
    value: q,
    onChange: setQ,
    filters: request,
    onFiltersChange: (f) => {
      const { favourites: _f, ...rest } = f;
      setFilters(rest);
    },
    limit: 50,
    group: grouped ? "orchestra" : undefined,
  });
  const data = s.page;
  const searching = s.asking;
  // by the list, not by the state object (new each render): the play list's context, and so every row, stays put
  // while a keystroke waits for its answer
  const order = useMemo(() => shownOrder({ versions: s.versions, works: s.works }), [s.versions, s.works]);
  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then(setMeta)
      .catch(() => {});
    setRecent(recentSearches());
  }, []);
  // desktop: straight into the field (a phone keeps its keyboard down until the DJ taps — or taps Search elsewhere)
  useEffect(() => {
    if (sessionStorage.getItem(SEARCH_OPEN_KEY)) {
      sessionStorage.removeItem(SEARCH_OPEN_KEY);
      (document.getElementById("library-search") as HTMLInputElement | null)?.focus();
      return;
    }
    if (desktop)
      (document.getElementById("library-search") as HTMLInputElement | null)?.focus({ preventScroll: true });
  }, [desktop]);
  useEffect(() => {
    if (s.active >= 0)
      document.getElementById(`library-search-opt-${s.active}`)?.scrollIntoView({ block: "nearest" });
  }, [s.active]);
  const byCount = useMemo(
    () => [...(meta?.orchestras ?? [])].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    [meta],
  );
  // 2026-11 ("the search is so slow"): the orchestra lists (~800 rows in the sheet, each number formatted) are built
  // once per catalogue, not on every keystroke; React reuses the same elements while the DJ types
  const topCards = useMemo(
    () =>
      // 2026-12: the singers with guitars are a label, not an orchestra: never ranked among the orchestras
      byCount
        .filter((o) => !isGuitarsLabel({ orchestra: o.name, orchestraId: o.id }))
        .slice(0, 30)
        .map((o) => {
          const name = orchestraLabel(o.name);
          const ph = orchestraPlaceholder(o.id, o.name);
          return (
            <li key={o.id}>
              <button
                type="button"
                className="shelf-card shelf-card-artist"
                onClick={() => setQ(orchestraQuery(o.name))}
                data-testid="library-orchestra"
              >
                <span
                  className="shelf-art shelf-art-round shelf-monogram"
                  style={{ background: `linear-gradient(150deg, ${ph.from}, ${ph.to})` }}
                  aria-hidden
                >
                  {ph.initials}
                </span>
                <span className="shelf-card-title" lang="es">
                  {name}
                </span>
                <span className="shelf-card-sub tabular-nums">{fmtNumber(o.count)}</span>
              </button>
            </li>
          );
        }),
    [byCount, setQ],
  );
  const allRows = useMemo(
    () =>
      byCount.map((o) => (
        <Row
          key={o.id}
          label={orchestraLabel(o.name)}
          value={fmtNumber(o.count)}
          chevron
          onClick={() => {
            setQ(orchestraQuery(o.name));
            setShowAll(false);
          }}
        />
      )),
    [byCount, setQ],
  );
  // 2026-11: a tap plays from the results (the mini player's Previous / Next step through them)
  const resultList = useMemo(
    () => ({ label: tx("library.library"), items: order.map((v) => libraryItem(v.song)) }),
    [order],
  );
  const remember = useCallback(() => {
    if (q.trim().length >= 2 && order.length) setRecent(rememberSearch(q));
  }, [q, order.length]);
  const enter = (v: Version) => {
    const i = order.indexOf(v);
    remember();
    // the app-wide tap-to-play: from the results, so Previous / Next step through them
    void tapPlay(libraryItem(v.song), resultList, { find: () => setFindAt((f) => ({ i, n: f.n + 1 })) });
  };
  const search = (cls = "", assist = false) => (
    <SmartSearchField
      s={s}
      id="library-search"
      prefix="library"
      placeholder={
        meta
          ? tx("library.search_recordings", { songs: fmtNumber(meta.meta.songs) })
          : tx("library.orchestra_singer_title_or_year")
      }
      label={tx("library.search_the_library")}
      className={cls}
      tip={tx("search.syntax_tip")}
      assist={assist}
      onEnter={enter}
      testIds={{ didYouMean: "did-you-mean" }}
      onFocusChange={(f) => {
        window.dispatchEvent(new CustomEvent(SEARCH_FOCUS_EVENT, { detail: f }));
        if (!f) remember();
      }}
    />
  );
  const cats = (
    <nav className="library-cats" aria-label={tx("library.library")} data-testid="library-cats">
      <Group>
        {/* 2026-12 (the testers): no History row here — the tab bar and the sidebar already have History */}
        <Row
          tile={<Users size={22} strokeWidth={2} className="library-cat-glyph" aria-hidden />}
          label={tx("library.orchestras")}
          onClick={() => setShowAll(true)}
          chevron
          data-testid="library-cat-orchestras"
        />
        <Row
          tile={<Database size={22} strokeWidth={2} className="library-cat-glyph" aria-hidden />}
          label={tx("navItems.database")}
          href="/database"
          chevron
          data-testid="library-cat-database"
        />
        <Row
          tile={<ListPlus size={22} strokeWidth={2} className="library-cat-glyph" aria-hidden />}
          label={tx("import.entry")}
          href="/import"
          chevron
          data-testid="library-cat-import"
        />
      </Group>
    </nav>
  );
  const total = data?.total ?? 0;
  const facets = searching ? data?.facets : undefined;
  const orchFacets = (facets?.orchestra ?? []).filter((o) => o.count > 0);
  const singFacets = (facets?.singer ?? []).filter((o) => o.count > 0);
  const TOP = 4;
  const sectionHead = (label: string, testId: string) => (
    <div role="presentation" className="search-section-head" data-testid={testId}>
      {label}
    </div>
  );
  // group heads: where the orchestra changes in the shown list
  const groupOf = (i: number) =>
    grouped && order[i] && (i === 0 || order[i - 1]!.song.orchestraId !== order[i]!.song.orchestraId)
      ? data?.groups?.find((g) => g.orchestraId === order[i]!.song.orchestraId)
      : undefined;
  return (
    <div className="rc mx-auto max-w-[720px]">
      <PageHeader
        title={tx("library.library")}
        subtitle={
          meta &&
          tx("library.recordings_orchestras_singers", {
            songs: fmtNumber(meta.meta.songs),
            // (QA fix 2026-11: "1068 singers" → "1,068", the locale's grouping)
            orchestras: fmtNumber(meta.meta.orchestras),
            singers: fmtNumber(meta.meta.singers),
          })
        }
        trailing={
          // 2026-11: Import a playlist (app/import)
          <Link
            href="/import"
            className="icon-btn nav-btn text-[var(--tint)]"
            aria-label={tx("import.entry")}
            title={tx("import.entry")}
            data-testid="library-import"
          >
            <ListPlus size={20} strokeWidth={2} aria-hidden />
          </Link>
        }
      >
        {/* 2026-12: the field is pinned under the large title (sticky; the glass is on this control bar only) */}
        <div className="library-search-pin" data-testid="library-search-pin">
          {/* Glisse on the one floating control: the bend on Chromium, its rim elsewhere */}
          <GlassRefraction />
          {search("", true)}
        </div>
      </PageHeader>
      {!searching && phone && cats}
      <PlayListContext.Provider value={resultList}>
        <SmartSearchResults
          s={s}
          id="library-search"
          prefix="library"
          filtersSheet
          testIds={{ didYouMean: "did-you-mean" }}
          headerExtra={
            total > 0 && (
              <button
                type="button"
                className="btn-plain min-h-11 px-4 text-footnote normal-case"
                aria-pressed={grouped}
                onClick={() => setGrouped((g) => !g)}
                data-testid="library-group"
              >
                {grouped ? tx("search.ungroup") : tx("search.group_by_orchestra")}
              </button>
            )
          }
          renderVersion={(v, ctx) => {
            if (!v.hit) return null;
            const g = groupOf(ctx.index);
            // Top Results (the first few), then Songs; by work (a title complete) the works are the sections
            const head =
              grouped || s.works
                ? null
                : ctx.index === 0
                  ? sectionHead(tx("library.top_results"), "library-section-top")
                  : ctx.index === TOP
                    ? sectionHead(tx("library.songs"), "library-section-songs")
                    : null;
            return (
              <div role="presentation">
                {head}
                {g && (
                  <div
                    role="presentation"
                    className="text-footnote px-4 pt-3 pb-1 font-semibold text-[var(--label-2)]"
                    data-testid="library-group-head"
                  >
                    {orchestraLabel(g.orchestra)} · {fmtNumber(g.count)}
                  </div>
                )}
                <LibraryRow
                  hit={v.hit}
                  id={ctx.id}
                  active={ctx.active}
                  sources={v.sources}
                  badge={v.song.rhythm !== ctx.workRhythm}
                  onHover={desktop ? ctx.onHover : undefined}
                  findSignal={findAt.i === ctx.index ? findAt.n : undefined}
                />
              </div>
            );
          }}
        />
      </PlayListContext.Provider>
      {searching && orchFacets.length > 1 && (
        <Group
          className="library-section"
          header={
            <span className="flex items-center justify-between">
              {tx("library.orchestras")}
              {orchFacets.length > 5 && (
                <button
                  type="button"
                  className="btn-plain min-h-11 normal-case"
                  aria-expanded={moreOrch}
                  onClick={() => setMoreOrch((m) => !m)}
                  data-testid="library-section-orchestras-all"
                >
                  {tx("library.see_all")}
                </button>
              )}
            </span>
          }
          data-testid="library-section-orchestras"
        >
          {orchFacets.slice(0, moreOrch ? undefined : 5).map((o) => (
            <Row
              key={o.key}
              label={orchestraLabel(o.label ?? o.key)}
              value={fmtNumber(o.count)}
              chevron
              onClick={() => s.setFilters({ ...s.filters, orchestraIds: [o.key] })}
            />
          ))}
        </Group>
      )}
      {searching && singFacets.length > 1 && (
        <Group
          className="library-section"
          header={
            <span className="flex items-center justify-between">
              {tx("library.singers")}
              {singFacets.length > 5 && (
                <button
                  type="button"
                  className="btn-plain min-h-11 normal-case"
                  aria-expanded={moreSing}
                  onClick={() => setMoreSing((m) => !m)}
                  data-testid="library-section-singers-all"
                >
                  {tx("library.see_all")}
                </button>
              )}
            </span>
          }
          data-testid="library-section-singers"
        >
          {singFacets.slice(0, moreSing ? undefined : 5).map((o) => (
            <Row
              key={o.key}
              label={singerLabel(o.key)}
              value={fmtNumber(o.count)}
              chevron
              onClick={() => s.setFilters({ ...s.filters, singers: [o.key] })}
            />
          ))}
        </Group>
      )}
      {!searching && (
        <>
          {/* 2026-12 (the Library as a music library opens): the categories first, a tinted glyph, the name and a
              chevron each — nights, orchestras, the catalogue, an import — then the shelves */}
          {!phone && cats}
          {/* 2026-12 (the redesign of the browsing pages): the Library opens on its peers — the orchestras as a
              shelf of round monograms (a tap searches the orchestra, as its row did), then the DJ's recent nights
              by their covers — in place of a 30-row list under an empty-state drawing */}
          {meta ? (
            <Shelf
              title={tx("library.orchestras_by_recordings")}
              footer={tx("library.the_number_beside_an_orchestra_is")}
              testId="library-orchestras"
              action={
                <SectionAction onClick={() => setShowAll(true)} testId="library-all-orchestras">
                  {tx("library.see_all")}
                  <span className="sr-only">
                    {" "}
                    {tx("library.orchestras_2", { length: fmtNumber(meta.orchestras.length) })}
                  </span>
                </SectionAction>
              }
            >
              {topCards}
            </Shelf>
          ) : (
            <section className="shelf min-w-0">
              <div className="shelf-head">
                <h2 className="shelf-title">{tx("library.orchestras_by_recordings")}</h2>
              </div>
              <ShelfSkeleton round label={tx("library.loading_orchestras")} />
            </section>
          )}
          {history.length > 0 && (
            <Shelf
              title={tx("library.recent_nights")}
              testId="library-nights"
              action={
                <Link
                  href="/history"
                  className="shelf-action"
                  data-testid="library-all-nights"
                  draggable={false}
                >
                  {tx("library.see_all")}
                  <span className="sr-only"> {tx("history.history")}</span>
                  <ChevronRight size={16} strokeWidth={2.5} aria-hidden />
                </Link>
              }
            >
              {history.slice(0, 12).map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/history#night=${h.id}`}
                    className="shelf-card"
                    data-testid="library-night"
                    draggable={false}
                  >
                    <NightCover
                      night={h.playlist}
                      coverSeed={h.coverSeed}
                      size={144}
                      className="shelf-art"
                      badge={
                        <span
                          className="night-cover-score"
                          role="img"
                          aria-label={tx("history.score_2", { score: h.score })}
                        >
                          {h.score}
                        </span>
                      }
                    />
                    <span className="shelf-card-title">{h.title}</span>
                    <span className="shelf-card-sub">{nightSub(h.playlist)}</span>
                  </Link>
                </li>
              ))}
            </Shelf>
          )}
          <FeaturedCard className="library-featured" />
          <Group header={tx("search.try")} footer={tx("search.syntax_tip")}>
            <div className="flex flex-wrap gap-1.5 px-4 py-3" data-testid="library-examples">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" className="search-chip" onClick={() => setQ(x)}>
                  {x}
                </button>
              ))}
            </div>
          </Group>
          {recent.length > 0 && (
            <Group
              header={
                <span className="flex items-center justify-between">
                  {tx("search.recent")}
                  <button
                    type="button"
                    className="btn-plain min-h-11 normal-case"
                    onClick={() => {
                      forgetSearches();
                      setRecent([]);
                    }}
                  >
                    {tx("search.clear_recent")}
                  </button>
                </span>
              }
            >
              {recent.map((r) => (
                <Row
                  key={r}
                  tile={<History size={18} strokeWidth={2} className="text-[var(--label-2)]" aria-hidden />}
                  label={r}
                  chevron
                  onClick={() => setQ(r)}
                />
              ))}
            </Group>
          )}
        </>
      )}
      <Sheet
        open={showAll}
        onClose={() => setShowAll(false)}
        title={tx("library.orchestras")}
        trailing={tx("library.done")}
      >
        <Group footer={tx("library.sorted_by_how_many_recordings_the")}>{allRows}</Group>
      </Sheet>
    </div>
  );
}
