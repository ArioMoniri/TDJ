"use client";
import {
  CheckSquare,
  Copy,
  Download,
  FileDown,
  FolderOpen,
  GitCompare,
  ListPlus,
  Pencil,
  Play,
  RotateCcw,
  Share,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { EnergyCurve } from "@/components/EnergyCurve";
import { ExportSheet } from "@/components/ExportSheet";
import { FeaturedCard } from "@/components/FeaturedCard";
import { ActionRow, Group, Row } from "@/components/Form";
import { ImportNightSheet, openImportNight } from "@/components/importNight/ImportNight";
import { Menu } from "@/components/Menu";
import { NightCover } from "@/components/NightCover";
import { NightRowMenu } from "@/components/NightRowMenu";
import { PageHeader } from "@/components/PageHeader";
import { Sheet } from "@/components/Sheet";
import { SwipeRow } from "@/components/SwipeRow";
import { TandaCard } from "@/components/TandaCard";
import { NightLength } from "@/components/ui/PlayRow";
import { SkeletonRows } from "@/components/ui/SkeletonRows";
import { Tip } from "@/components/ui/Tip";
import { APP } from "@/lib/app/target";
import { downloadBlob } from "@/lib/download";
import { verdictText } from "@/lib/engineText";
import { asExampleNight } from "@/lib/exampleNight";
import { haptic } from "@/lib/haptics";
import { changeLabel, eraLabel, groupByDay, nightLogSummary, sourceLabel, versionsOf } from "@/lib/history";
import { useMediaQuery } from "@/lib/hooks";
import { fmtClock, lazy, plural, t as tx } from "@/lib/i18n";
import { nightMusicSec } from "@/lib/lengths";
import { reduced as reducedV, rise } from "@/lib/motion";
import { askRename, canRename, playInBooth, renameNight, reopenNight } from "@/lib/nightActions";
import {
  askDeleteNights,
  boothNight,
  deleteLabel,
  isFeaturedEntry,
  protectedReason,
} from "@/lib/nightDelete";
import { lengthText } from "@/lib/nightName";
import { nightItems, PlayListContext } from "@/lib/playback";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import type { HistorySnapshot } from "@/lib/types";

const ARC: Record<string, string> = {
  get "classic-two-peaks"() {
    return tx("history.two_peaks");
  },
  get "single-peak"() {
    return tx("history.single_peak");
  },
  get "marathon-plateau"() {
    return tx("history.marathon");
  },
  get gentle() {
    return tx("history.gentle");
  },
};
const noop = () => {};
const NO_PLAYLISTS: never[] = [];
const fmtH = (h: number) => `${h} h`.replace(".5 h", "½ h");
const time = (iso: string) => fmtClock(iso);
const MONTH = lazy(() => [
  tx("history.jan"),
  tx("history.feb"),
  tx("history.mar"),
  tx("history.apr"),
  tx("history.may"),
  tx("history.jun"),
  tx("history.jul"),
  tx("history.aug"),
  tx("history.sep"),
  tx("history.oct"),
  tx("history.nov"),
  tx("history.dec"),
]);
/** "20 Oct, 06:36" */
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTH[d.getMonth()]}, ${time(iso)}`;
};

/** Score ring (44 pt tile): the score as a conic ring in tint with the number inside. */
function ScoreRing({ score }: { score: number }) {
  return (
    <span
      className="tile-art text-footnote font-semibold"
      style={{
        background: `conic-gradient(var(--tint) ${score * 3.6}deg, var(--fill-3) 0)`,
      }}
      role="img"
      aria-label={tx("history.score_2", { score })}
    >
      <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-[rgb(var(--bg-cell))] text-[var(--label)] tabular-nums">
        {score}
      </span>
    </span>
  );
}

/** Tiny sparkline of the last 20 scores (Health-style, right-side labels). */
function Sparkline({ scores }: { scores: number[] }) {
  const reduced = useReducedMotion();
  if (scores.length < 2) return null;
  const w = 120;
  const h = 28;
  const min = Math.max(0, Math.min(...scores) - 5);
  const max = Math.min(100, Math.max(...scores) + 5);
  const pts = scores.map(
    (s, i) => [(i / (scores.length - 1)) * w, h - ((s - min) / (max - min || 1)) * h] as const,
  );
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-label={tx("history.score_trend_over_the_last_sets", { length: scores.length })}
      role="img"
      data-testid="score-trend"
    >
      <motion.path
        d={d}
        fill="none"
        stroke="var(--tint)"
        strokeWidth={1.5}
        strokeLinecap="round"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      />
      <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={2.5} fill="var(--tint)" />
    </svg>
  );
}

export default function HistoryPage() {
  const {
    history,
    overridesReady,
    setPlaylist,
    playlist,
    currentEntry,
    restoreEntryVersion,
    storageMode,
    settings,
  } = useStore();
  // the apps keep History in the device's own database; the web keeps it in this browser unless a server row syncs it
  const onDevice = APP || storageMode === "browser";
  const router = useRouter();
  const reduced = useReducedMotion();
  const isPhone = useMediaQuery("(max-width: 599.98px)");
  const [openId, setOpenId] = useState<string | null>(null);
  // the sidebar's Recent nights link here as #night=<id>: open that night
  useEffect(() => {
    const read = () => {
      const m = /^#night=(.+)$/.exec(location.hash);
      if (m) setOpenId(decodeURIComponent(m[1]!));
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const [compareWith, setCompareWith] = useState<HistorySnapshot | null>(null);
  const [picking, setPicking] = useState(false);
  // 2026-11: the open night's title, edited in place (lib/nightActions.ts renameNight: Compose and the Booth follow)
  const [draft, setDraft] = useState("");
  const [exporting, setExporting] = useState(false);
  const open = history.find((h) => h.id === openId) ?? null;
  const openTitle = open?.title ?? "";
  useEffect(() => setDraft(openTitle), [openTitle]);
  /** the night the Booth holds (read each render: it never deletes) */
  const booth = boothNight();
  const groups = useMemo(() => groupByDay(history), [history]);
  const trend = useMemo(() => [...history.slice(0, 20)].reverse().map((h) => h.score), [history]);
  const avg = trend.length ? Math.round(trend.reduce((a, b) => a + b, 0) / trend.length) : null;

  // 2026-11 (the owner: "delete nights"): every delete asks once (components/DeleteNights.tsx) and has an Undo; the
  // night the Booth has open is never deleted (its action disabled with the reason); Edit selects several
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const remove = (s: HistorySnapshot) => {
    const why = protectedReason(s);
    if (why) return toast(why);
    haptic(8);
    if (openId === s.id) setOpenId(null);
    askDeleteNights([s.id]);
  };
  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  // the picked ones that are gone (deleted, or another tab) leave the selection
  useEffect(() => {
    setPicked((p) => {
      const ids = new Set(history.map((h) => h.id));
      const n = new Set([...p].filter((id) => ids.has(id)));
      return n.size === p.size ? p : n;
    });
  }, [history]);
  /** wave 2: one entry is Current — the night on screen in Compose (older browsers: the one holding that night) */
  const currentId =
    currentEntry && history.some((h) => h.id === currentEntry)
      ? currentEntry
      : (history.find((h) => playlist && h.playlist.id === playlist.id)?.id ?? null);
  /** an earlier version comes back: kept as a version of its own; on screen when the entry is tonight's */
  const restore = (s: HistorySnapshot, versionId: string, label: string) => {
    const back = restoreEntryVersion(s.id, versionId);
    if (!back) return;
    haptic(6);
    if (currentId === s.id) {
      setPlaylist({ ...back.playlist, tandas: back.playlist.tandas.map((t) => ({ ...t, locked: false })) });
      toast(tx("history.back_to_in_compose", { label }));
    } else toast(tx("history.is_the_current_version_of_this", { label }));
  };
  const reopen = (s: HistorySnapshot) => {
    reopenNight(s);
    router.push("/#result");
  };
  /** "4 h · 22 tandas · Golden age · Two peaks · rehearsed 06:36" (no ISO dates, no repeat of the title) */
  const sub = (s: HistorySnapshot) =>
    tx("history.tandas_2", {
      // 2026-11: the night's music as Compose and the Booth print it (lib/lengths)
      // (walkthrough 2026-12, item 12: with the DJ's cortina settings, as Compose prints the same night)
      p1: nightMusicSec(s.playlist, settings)
        ? lengthText(nightMusicSec(s.playlist, settings)!)
        : fmtH(s.playlist.options.hours),
      length: s.playlist.tandas.length,
      p2: eraLabel(s.playlist),
      p3: ARC[s.playlist.options.arc] ?? s.playlist.options.arc,
      p4: s.nightLog
        ? ` · ${nightLogSummary(s.nightLog)}`
        : ` ${tx("history.composed", { p1: time(s.createdAt) })}`,
    });
  /**
   * Play in the Booth: the set becomes the current one (locks cleared) and /booth opens on it; when another night is
   * playing there, the one sheet asks first (lib/nightActions.ts: replace / cancel, never silently)
   */
  const playNight = (s: HistorySnapshot) => {
    // (the detail sheet closes first: the Booth opens on its own, or the one question comes up alone)
    setOpenId(null);
    void playInBooth(s.playlist, { historyId: s.id, go: () => router.push("/booth") });
  };
  const rowV = reduced ? reducedV.rise : rise;
  const exportAll = () =>
    downloadBlob("tdj-history.json", JSON.stringify(history, null, 2), "application/json");

  return (
    <div className="rc mx-auto max-w-[720px] lg:max-w-[1100px]">
      <ImportNightSheet />
      <PageHeader
        title={tx("history.history")}
        subtitle={
          history.length
            ? plural("history.kept", history.length)
            : tx("history.every_set_you_compose_lands_here")
        }
        trailing={
          <>
            {trend.length >= 2 && (
              <Tip text={tx("history.average_over_the_last", { avg, length: trend.length })}>
                <span className="mr-1 inline-flex items-center gap-2">
                  <Sparkline scores={trend} />
                  <span className="text-subhead tabular-nums text-[var(--label-2)]">{avg}</span>
                </span>
              </Tip>
            )}
            <Menu
              label={tx("history.more")}
              items={[
                {
                  label: tx("history.open_a_shared_night"),
                  icon: FolderOpen,
                  onClick: () => router.push("/night"),
                },
                // 2026-11: Import a night (components/importNight: kept here, in History)
                { label: tx("importNight.entry"), icon: ListPlus, onClick: () => openImportNight("history") },
                { label: tx("history.rooms"), icon: Users, onClick: () => router.push("/rooms") },
                {
                  label: tx("history.save_history_as_a_file"),
                  icon: Download,
                  onClick: exportAll,
                  disabled: !history.length,
                },
                {
                  label: tx("nightDelete.clear_all"),
                  icon: Trash2,
                  destructive: true,
                  onClick: () =>
                    askDeleteNights(
                      history.map((h) => h.id),
                      { all: true },
                    ),
                  disabled: !history.length,
                },
              ]}
            />
            {history.length > 0 && (
              <button
                type="button"
                className="btn btn-plain min-h-11"
                aria-pressed={editing}
                onClick={() => {
                  setEditing((v) => !v);
                  setPicked(new Set());
                }}
                data-testid="history-edit"
              >
                {editing ? tx("rooms.done") : tx("rooms.edit")}
              </button>
            )}
          </>
        }
      />
      {overridesReady && onDevice && (
        // (QA fix 2026-11: it sat 16 px in from the subtitle above it: one edge)
        <p className="text-footnote pb-2 text-[var(--label-2)]" data-testid="history-on-device">
          {tx("history.on_this_device")}
        </p>
      )}
      {!overridesReady && (
        // 2026-12: the rows History will show, in the card they will sit in (a cover's square and two lines)
        <div className="group-inset history-covers mt-2">
          <SkeletonRows n={5} label={tx("history.loading")} size={56} />
        </div>
      )}
      {overridesReady && history.length === 0 && (
        <EmptyState
          action={
            <span className="flex flex-col items-center gap-3">
              <Tip text={tx("history.compose_your_first_night_every_night")}>
                <Link href="/" className="btn btn-primary">
                  {tx("history.compose_a_night")}
                </Link>
              </Tip>
              <FeaturedCard />
            </span>
          }
        >
          {tx("history.sets_you_compose_land_here_with")}
        </EmptyState>
      )}
      <div className="history-covers">
        {groups.map((g) => (
          <Group key={g.label} header={g.label} className="history-day">
            <AnimatePresence initial={false}>
              {g.items.map((s, i) => {
                const why = protectedReason(s, booth);
                const on = picked.has(s.id);
                return (
                  <motion.div
                    key={s.id}
                    layout={reduced ? false : "position"}
                    variants={rowV}
                    custom={i}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    className={editing ? "flex items-center" : undefined}
                    data-testid="history-row"
                    // rg3: the night it holds — a Delete folds this row away (lib/motion.ts collapseOut), and the
                    // e2e follows its height frame by frame
                    data-night={s.id}
                    data-protected={why ? "" : undefined}
                    onKeyDown={(e) => {
                      if (e.key !== "Delete" && e.key !== "Backspace") return;
                      if ((e.target as HTMLElement).closest("input, textarea")) return;
                      e.preventDefault();
                      remove(s);
                    }}
                  >
                    {editing && (
                      <button
                        type="button"
                        className="history-pick"
                        aria-pressed={on}
                        aria-disabled={why ? true : undefined}
                        aria-label={why ? `${s.title}: ${why}` : tx("nightDelete.select", { title: s.title })}
                        title={why ?? undefined}
                        onClick={() => (why ? toast(why) : togglePick(s.id))}
                        data-testid="history-pick"
                      >
                        {on ? <CheckSquare size={22} aria-hidden /> : <Square size={22} aria-hidden />}
                      </button>
                    )}
                    {/* 2026-11: each row's own menu (•••, right-click, a long press): Play in the Booth, Reopen,
                        Rename…, Delete (components/NightRowMenu.tsx) */}
                    <NightRowMenu
                      entry={s}
                      className={editing ? "flex-1" : ""}
                      menuClassName={editing ? "hidden" : ""}
                      before={() => setOpenId(null)}
                    >
                      <SwipeRow
                        leading="art"
                        actions={[
                          {
                            kind: "lock",
                            label: tx("history.compare"),
                            icon: GitCompare,
                            onClick: () => {
                              setOpenId(s.id);
                              setPicking(true);
                            },
                          },
                          {
                            kind: "destructive",
                            label: deleteLabel(s),
                            icon: Trash2,
                            onClick: () => remove(s),
                            disabled: !!why,
                          },
                        ]}
                      >
                        <Row
                          tile={
                            // wave 4: the night's own cover (56 px, light or dark with the app), its score in the corner
                            <NightCover
                              night={s.playlist}
                              coverSeed={s.coverSeed}
                              size={56}
                              testId="history-cover"
                              badge={
                                <span
                                  className="night-cover-score"
                                  role="img"
                                  aria-label={tx("history.score_2", { score: s.score })}
                                >
                                  {s.score}
                                </span>
                              }
                            />
                          }
                          label={s.title}
                          sub={`${sub(s)}${s.change && sourceLabel(s) ? ` · ${sourceLabel(s)}` : ""}${s.change || s.source !== "compose" ? ` · ${changeLabel(s)}` : ""}${s.versions?.length ? ` ${tx("history.versions_2", { p1: s.versions.length + 1 })}` : ""}`}
                          value={
                            why
                              ? tx("nightDelete.in_booth")
                              : currentId === s.id
                                ? tx("history.current")
                                : undefined
                          }
                          chevron={!editing}
                          onClick={() => (editing ? (why ? toast(why) : togglePick(s.id)) : setOpenId(s.id))}
                          id={`history-${s.id}`}
                        />
                      </SwipeRow>
                    </NightRowMenu>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </Group>
        ))}
      </div>
      {editing && (
        <div
          className="glass sticky z-10 mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-m)] p-2"
          style={{ bottom: isPhone ? "calc(var(--chrome-stack) + 8px)" : "1rem" }}
          data-testid="history-edit-bar"
        >
          <span className="text-subhead min-w-0 flex-1 px-2">
            {tx("nightDelete.n_selected", { n: picked.size })}
          </span>
          <button
            type="button"
            className="btn btn-ghost min-h-11"
            onClick={() =>
              setPicked(new Set(history.filter((h) => !protectedReason(h, booth)).map((h) => h.id)))
            }
            data-testid="history-select-all"
          >
            {tx("nightDelete.select_all")}
          </button>
          <button
            type="button"
            className="btn btn-primary min-h-11 bg-[var(--destructive-fill)]"
            disabled={!picked.size}
            onClick={() => askDeleteNights([...picked])}
            data-testid="history-delete-picked"
          >
            <Trash2 size={16} aria-hidden /> {tx("nightDelete.delete_n", { n: picked.size })}
          </button>
        </div>
      )}

      <Sheet
        open={!!open && !picking && !compareWith}
        onClose={() => setOpenId(null)}
        title={open?.title ?? ""}
        trailing={
          open ? (
            <Menu
              label={tx("history.set_actions")}
              items={[
                { label: tx("history.reopen_in_compose"), icon: RotateCcw, onClick: () => reopen(open) },
                { label: tx("history.play_the_night"), icon: Play, onClick: () => playNight(open) },
                { label: tx("history.re_export"), icon: Share, onClick: () => setExporting(true) },
                {
                  label: tx("history.compare_2"),
                  icon: GitCompare,
                  onClick: () => setPicking(true),
                  disabled: history.length < 2,
                },
                !isFeaturedEntry(open) && {
                  label: tx("history.rename_2"),
                  icon: Pencil,
                  onClick: () => askRename(open.id),
                },
                {
                  label: tx("history.copy_seed"),
                  icon: Copy,
                  onClick: () =>
                    navigator.clipboard
                      ?.writeText(String(open.playlist.options.seed))
                      .then(() => toast(tx("history.seed_copied"))),
                },
                {
                  label: tx("history.save_as_a_file"),
                  icon: FileDown,
                  onClick: () =>
                    downloadBlob(
                      `${open.title.replace(/[^a-z0-9]+/gi, "_")}.json`,
                      JSON.stringify(open.playlist, null, 2),
                      "application/json",
                    ),
                },
                {
                  label: deleteLabel(open),
                  icon: Trash2,
                  destructive: true,
                  onClick: () => remove(open),
                  disabled: !!protectedReason(open, booth),
                  subtitle: protectedReason(open, booth) ?? undefined,
                },
              ]}
            />
          ) : undefined
        }
        detents={["large"]}
        width={720}
        testId="history-detail"
      >
        {open && (
          <>
            {/* 2026-11 (the owner: "rename everywhere"): the title edits in place (the featured night keeps its own) */}
            {canRename(open.id) && (
              <Group footer={tx("nights.rename_footer")}>
                <label htmlFor="history-title-edit" className="cell gap-2">
                  <span className="sr-only">{tx("history.name")}</span>
                  <Pencil size={16} className="shrink-0 text-[var(--label-2)]" aria-hidden />
                  <input
                    id="history-title-edit"
                    className="field text-headline"
                    data-testid="history-title-edit"
                    value={draft}
                    maxLength={80}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => renameNight(open.id, draft)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                      }
                      if (e.key === "Escape") setDraft(open.title);
                    }}
                    autoComplete="off"
                  />
                </label>
              </Group>
            )}
            <Group
              footer={tx("history.composed_seed_under", {
                p1: when(open.createdAt),
                verdict: verdictText(open.playlist.score.verdict),
              })}
            >
              <div className="cell flex-col items-stretch gap-2 py-4">
                {/* the score on its own line, as the Compose header does; the metadata under it */}
                <div className="flex items-baseline gap-1">
                  <span className="score-stat tabular-nums text-[var(--tint)]">{open.score}</span>
                  <span className="text-title3 text-[var(--label-2)]">/100</span>
                </div>
                <p className="text-footnote text-[var(--label-2)]">
                  {sub(open)} · <NightLength playlist={open.playlist} />
                </p>
                {isPhone ? <EnergyCurve compact p={open.playlist} /> : <EnergyCurve p={open.playlist} />}
              </div>
              <ActionRow label={tx("history.reopen_in_compose")} onClick={() => reopen(open)} />
              <ActionRow label={tx("history.play_the_night")} onClick={() => playNight(open)} />
            </Group>
            {!!open.versions?.length && (
              <Group
                header={tx("history.versions")}
                footer={tx("history.every_change_to_this_night_is")}
                data-testid="history-versions"
              >
                {versionsOf(open).map((v) => (
                  <Row
                    key={v.id}
                    label={v.label}
                    sub={tx("history.score", { p1: when(v.at), score: v.score })}
                    value={v.current ? tx("history.current") : undefined}
                    data-testid="history-version"
                  >
                    {!v.current && (
                      <button
                        type="button"
                        className="btn-plain -my-2 -mr-2 min-h-11"
                        onClick={() => restore(open, v.id, v.label)}
                        aria-label={tx("history.restore_2", { label: v.label })}
                      >
                        {tx("history.restore")}
                      </button>
                    )}
                  </Row>
                ))}
              </Group>
            )}
            <h2 className="section-head">{tx("history.tandas")}</h2>
            {/* 2026-11: a tap on any row plays it; the mini player steps through this night */}
            <PlayListContext.Provider value={{ label: open.title, items: nightItems(open.playlist) }}>
              <div className="grid min-w-0 grid-cols-1 gap-3">
                {/* (the featured night reads as the example night here too, lib/exampleNight.ts) */}
                {(isFeaturedEntry(open) ? asExampleNight(open.playlist) : open.playlist).tandas.map(
                  (t, i) => (
                    <TandaCard
                      cues={open.playlist.booth?.songCues}
                      key={`${open.id}-${t.index}`}
                      t={t}
                      i={i}
                      onSwap={noop}
                      onSwapTrack={noop}
                      onLock={noop}
                      playlists={NO_PLAYLISTS}
                      readOnly
                    />
                  ),
                )}
              </div>
            </PlayListContext.Provider>
          </>
        )}
      </Sheet>

      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title={tx("history.compare_with")}
        trailing={tx("history.cancel")}
        testId="history-pick"
      >
        <Group footer={tx("history.pick_the_second_set_scores_side")}>
          {history
            .filter((h) => h.id !== openId)
            .map((h) => (
              <Row
                key={h.id}
                tile={<ScoreRing score={h.score} />}
                label={h.title}
                sub={sub(h)}
                chevron
                onClick={() => {
                  setCompareWith(h);
                  setPicking(false);
                }}
              />
            ))}
        </Group>
      </Sheet>

      <Sheet
        open={!!compareWith && !!open}
        onClose={() => setCompareWith(null)}
        title={tx("history.compare")}
        trailing={tx("history.done")}
        detents={["large"]}
        width={720}
        testId="history-compare"
      >
        {open && compareWith && <Compare a={open} b={compareWith} />}
      </Sheet>

      <ExportSheet open={exporting} onClose={() => setExporting(false)} playlist={open?.playlist ?? null} />
    </div>
  );
}

/** Side by side: score factors (both percentages, delta coloured when ≥ 5 points) and the orchestra lists. */
function Compare({ a, b }: { a: HistorySnapshot; b: HistorySnapshot }) {
  const factors = a.playlist.score.factors.map((f) => ({
    key: f.key,
    label: f.label.replace(/\s*\(.*\)\s*$/, ""),
    a: Math.round(f.score * 100),
    b: Math.round((b.playlist.score.factors.find((x) => x.key === f.key)?.score ?? 0) * 100),
  }));
  const orch = (s: HistorySnapshot) =>
    Object.entries(s.playlist.stats.orchestras)
      .sort((x, y) => y[1] - x[1])
      .map(([n, c]) => `${n}${c > 1 ? ` ×${c}` : ""}`);
  return (
    <>
      <Group>
        <div className="cell grid grid-cols-2 gap-3 py-3">
          {[a, b].map((s) => (
            <span key={s.id} className="min-w-0">
              <span className="text-footnote block [overflow-wrap:anywhere] text-[var(--label-2)]">
                {s.title}
              </span>
              <span className="text-title1 tabular-nums text-[var(--tint)]">{s.score}</span>
              <span className="text-footnote block text-[var(--label-2)]">
                {tx("history.tandas_4", {
                  hours: fmtH(s.playlist.options.hours),
                  length: s.playlist.tandas.length,
                })}
              </span>
            </span>
          ))}
        </div>
      </Group>
      <Group header={tx("history.score_factors")} footer={tx("history.percent_per_factor_the_delta_is")}>
        {factors.map((f) => {
          const d = f.b - f.a;
          return (
            <div key={f.key} className="cell py-2">
              <span className="min-w-0 flex-1 truncate">{f.label}</span>
              <span className="cell-value tabular-nums">
                {f.a} % → {f.b} %{" "}
                <span
                  className={
                    Math.abs(d) >= 5
                      ? d > 0
                        ? "text-[var(--system-green)]"
                        : "text-[var(--destructive)]"
                      : "text-[var(--label-2)]"
                  }
                >
                  ({d > 0 ? "+" : ""}
                  {d})
                </span>
              </span>
            </div>
          );
        })}
      </Group>
      <Group header={tx("history.orchestras")}>
        <div className="cell grid grid-cols-2 items-start gap-3 py-3">
          {[a, b].map((s) => (
            <span key={s.id} className="text-footnote min-w-0 whitespace-pre-wrap text-[var(--label-2)]">
              {orch(s).join("\n")}
            </span>
          ))}
        </div>
      </Group>
    </>
  );
}
