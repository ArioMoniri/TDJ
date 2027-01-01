"use client";
import { Coffee, Eye, Keyboard, ListMusic, LogOut, MonitorUp, SlidersVertical, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  type ReactNode,
  type RefObject,
  Suspense,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { AdaptCard } from "@/components/booth/AdaptCard";
import { Banners } from "@/components/booth/Banners";
import { BoothFlash } from "@/components/booth/BoothFlash";
import { ControllerHost } from "@/components/booth/ControllerView";
import { ControlStrip } from "@/components/booth/ControlStrip";
import { ControlsPanel, loadControlsOpen, saveControlsOpen } from "@/components/booth/ControlsPanel";
import { EnergyRail } from "@/components/booth/EnergyRail";
import { HintLayer } from "@/components/booth/HintLayer";
import {
  LoadNightChoices,
  LoadNightSheet,
  NightMenu,
  openLoadNight,
} from "@/components/booth/LoadNightSheet";
import { NextCard } from "@/components/booth/NextCard";
import { NightBar } from "@/components/booth/NightBar";
import { NowCard } from "@/components/booth/NowCard";
import { NowPlayingView } from "@/components/booth/NowPlayingView";
import { OnboardingSheet } from "@/components/booth/OnboardingSheet";
import { PlayerToolbar, ShowSheet } from "@/components/booth/PlayerToolbar";
import { SetColumn } from "@/components/booth/SetColumn";
import {
  BreakSheet,
  CortinaSheet,
  FindFileSheet,
  LevelsSheet,
  ResumeSheet,
  ShortcutsSheet,
  StopSheet,
} from "@/components/booth/Sheets";
import { SongSheet } from "@/components/booth/SongSheet";
import { hasTransition, TransitionSheet } from "@/components/booth/TransitionSheet";
import { EmptyState } from "@/components/EmptyState";
import { ActionRow, Group } from "@/components/Form";
import { ImportNightButton, ImportNightSheet, openImportNight } from "@/components/importNight/ImportNight";
import {
  BoothNightRulesButton,
  openBoothNightRules,
  ReviewBanner,
} from "@/components/importNight/ReviewPanel";
import { Menu, type MenuItem, MenuList } from "@/components/Menu";
import { PageHeader } from "@/components/PageHeader";
import { usePowerMenuItem } from "@/components/PowerSaver";
import { Sheet } from "@/components/Sheet";
import { BoothSongSearch } from "@/components/ui/BoothSongSearch";
import { arm, confirmArmed, confirmNeeded, disarm, keyGuard, roomCut } from "@/lib/booth/confirm";
import { flash } from "@/lib/booth/flash";
import { useBoothLoad } from "@/lib/booth/loadNight";
import { boothScaleFactor } from "@/lib/booth/readingSize";
import { startRoomHearts } from "@/lib/booth/roomHearts";
import { openSongSheet } from "@/lib/booth/rowOpen";
import { boothContextState, boothEngine, useBooth } from "@/lib/booth/store";
import { showFloorScreen, startBoothFloor } from "@/lib/floorBooth";
import { useMediaQuery } from "@/lib/hooks";
import { t } from "@/lib/i18n";
import { type ActionId, actionOf, isAction } from "@/lib/keymap";
import { usePlayer } from "@/lib/player";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";

/** the Booth's own keys (lib/keymap.ts); the edit keys are EditKeys' */
const BOOTH_KEYS: ActionId[] = [
  "booth.pause",
  "booth.prev",
  "booth.next",
  "booth.skipNext",
  "booth.fade",
  "booth.crossfade",
  "booth.hold",
  "booth.talk",
  "booth.faderUp",
  "booth.faderDown",
  "booth.cueCortina",
  "booth.prelisten",
  "booth.stopPrelisten",
  "booth.birthday",
  "booth.mute",
  "booth.keys",
  "booth.playNow",
  "booth.playNext",
];

/**
 * /booth (round7-booth.md §1): the night, played from the app. It follows the app's appearance (Settings → Appearance:
 * Auto, Light, Dark) like every page — 2026-11 (the owner: "the Booth tab is always in dark mode"): "Always dark in
 * the Booth" is an opt-in setting (components/ThemeSync.tsx) —, nothing on the content layer is glass, no layout
 * animation; the page is interactive before the DJ's first tap (no LazyHydrate). Opens on the current set; without
 * one, the ways to load a night (the header's Night menu has them too).
 */
/**
 * The deck's cards under an open Controls panel (two columns): every card shows whole or not at all. The Now card
 * always shows; from the first card that would run past the deck's foot, it and the cards after it are folded
 * (`data-fold`, booth.css) and `onFolded` gets how many — the page shows a pill that brings them back.
 */
function useDeckFold(ref: RefObject<HTMLDivElement | null>, on: boolean, onFolded: (n: number) => void) {
  useEffect(() => {
    const deck = ref.current;
    if (!deck) return;
    const cards = () =>
      [...deck.children].filter(
        (c): c is HTMLElement =>
          c instanceof HTMLElement && !c.hasAttribute("data-deck-pill") && c.dataset.testid !== "booth-now",
      );
    if (!on) {
      for (const c of cards()) c.removeAttribute("data-fold");
      onFolded(0);
      return;
    }
    let frame = 0;
    const root = document.documentElement;
    const measure = () => {
      frame = 0;
      // the Now card's height: the open panel's cap keeps the deck at least this tall (booth.css, item 9)
      const nowCard = deck.querySelector<HTMLElement>('[data-testid="booth-now"]');
      const h = nowCard ? `${Math.ceil(nowCard.offsetHeight)}px` : "";
      if (h && root.style.getPropertyValue("--booth-now-h") !== h) {
        root.style.setProperty("--booth-now-h", h);
        window.dispatchEvent(new Event("tdj:booth-now-h"));
      }
      const list = cards();
      for (const c of list) c.removeAttribute("data-fold");
      const cs = getComputedStyle(deck);
      // two columns only: the deck is its own scroller there (a phone's page scrolls instead)
      if (cs.overflowY !== "auto" && cs.overflowY !== "scroll") return onFolded(0);
      const top = deck.getBoundingClientRect().top - deck.scrollTop;
      const foot = deck.clientHeight - (Number.parseFloat(cs.paddingBottom) || 0);
      const shown = list.filter((c) => c.getBoundingClientRect().height > 0);
      let n = 0;
      for (const c of shown) {
        if (n > 0 || c.getBoundingClientRect().bottom - top > foot + 0.5) {
          c.setAttribute("data-fold", "");
          n++;
        }
      }
      deck.scrollTop = 0;
      onFolded(n);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    // (r6b: the first measure waits for the frame — inside the opening tap it forced the whole Booth's style)
    soon();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(soon) : null;
    ro?.observe(deck);
    const now = deck.querySelector<HTMLElement>('[data-testid="booth-now"]');
    if (now) ro?.observe(now);
    window.addEventListener("resize", soon);
    // a card that comes or goes (the Adapt suggestion) is measured too
    const mo = typeof MutationObserver === "function" ? new MutationObserver(soon) : null;
    mo?.observe(deck, { childList: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener("resize", soon);
      for (const c of cards()) c.removeAttribute("data-fold");
      root.style.removeProperty("--booth-now-h");
    };
  }, [ref, on, onFolded]);
}

export default function BoothPage() {
  return (
    <Suspense>
      <Booth />
    </Suspense>
  );
}

/** the Booth's More: a sheet on a phone, a popover from its button wider; its open state is its own (rg3) */
function BoothMore({
  phone,
  items,
  anchorRef,
  control,
}: {
  phone: boolean;
  items: Array<MenuItem | false | null | undefined>;
  anchorRef: RefObject<HTMLElement | null>;
  control: RefObject<(v: boolean | ((v: boolean) => boolean)) => void>;
}) {
  const [more, setMore] = useState(false);
  control.current = setMore;
  return phone ? (
    <Sheet
      open={more}
      onClose={() => setMore(false)}
      title={t("booth.booth")}
      detents={["medium", "large"]}
      testId="booth-menu"
    >
      <MenuList
        items={items}
        onPick={(it) => {
          setMore(false);
          it.onClick?.();
        }}
      />
    </Sheet>
  ) : (
    <Menu
      label={t("booth.booth")}
      items={items}
      open={more}
      onOpenChange={setMore}
      anchorRef={anchorRef}
      testId="booth-menu"
    />
  );
}

/**
 * r5b (iPad / desktop: song sheet 143 ms, Mix 118, Break 114 ms tasks on open): a sheet whose open state is its own,
 * so opening it renders the sheet alone — never the whole Booth (the rg3 More pattern). The Booth keeps a setter.
 */
function SheetHost<T>({
  control,
  initial,
  onChange,
  children,
}: {
  control: RefObject<(v: T) => void>;
  initial: T;
  onChange?: (v: T) => void;
  children: (v: T, set: (v: T) => void) => ReactNode;
}) {
  const [v, setV] = useState<T>(initial);
  const change = useRef(onChange);
  change.current = onChange;
  const set = useCallback((n: T) => {
    change.current?.(n);
    setV(() => n);
  }, []);
  control.current = set;
  return <>{children(v, set)}</>;
}

function Booth() {
  const composed = useStore((s) => s.playlist);
  // 2026-11: the Booth can be cleared (Compose keeps its night) and loads another night (LoadNightSheet)
  const cleared = useBoothLoad((s) => s.cleared);
  const loadSeq = useBoothLoad((s) => s.seq);
  // 2026-11 ("never silently"): a night that plays stays on the Booth when Compose opens another meanwhile (a new
  // compose, an import opened in Compose); "Load a night…" offers Compose's, and asks first
  const boothNight = useBooth((s) => s.playlist);
  const nightPlays = useBooth((s) => s.started && s.state !== "stopped" && s.state !== "idle");
  const playlist =
    nightPlays && boothNight && boothNight.id !== composed?.id ? boothNight : cleared ? null : composed;
  const router = useRouter();
  const params = useSearchParams();
  const rehearsalParam = params.get("rehearsal") === "1";
  const boot = useBooth((s) => s.boot);
  const ready = useBooth((s) => s.ready);
  const state = useBooth((s) => s.state);
  const started = useBooth((s) => s.started);
  const rehearsal = useBooth((s) => s.rehearsal);
  const plan = useBooth((s) => s.plan);
  const sourceMode = useBooth((s) => s.sourceMode);
  // 2026-11: mid-night, Rehearsal asks first (the switch takes the room from the next song)
  const [rehearsalAsk, setRehearsalAsk] = useState<"preview" | "file" | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  /**
   * rg3 (Booth More: one 111 ms long task): More's open state lives in its own component (BoothMore below), so the
   * press re-renders the menu, not the whole Booth; the Booth holds only the way to toggle it
   */
  const setMore = useRef<(v: boolean | ((v: boolean) => boolean)) => void>(() => {});
  /** design gate 2026-12: on a wider screen More is a popover from its button, not a centred sheet */
  const moreAnchor = useRef<HTMLElement | null>(null);
  // 2026-11: Battery saver's quick toggle in the More sheet (components/PowerSaver.tsx)
  const powerItem = usePowerMenuItem();
  const [keys, setKeys] = useState(false);
  const breakCtl = useRef<(v: boolean) => void>(() => {});
  const setBreakOpen = useCallback((v: boolean) => breakCtl.current(v), []);
  const [momentsOpen, setMomentsOpen] = useState(false);
  const [find, setFind] = useState<{ id: string; title: string } | null>(null);
  const [jump, setJump] = useState<number | null>(null);
  const levelsCtl = useRef<(v: boolean) => void>(() => {});
  const setLevels = useCallback((v: boolean) => levelsCtl.current(v), []);
  const [stopOpen, setStopOpen] = useState(false);
  const [cortina, setCortina] = useState<number | null>(null);
  // wave 4: the transition editor, at the transition after this plan item
  const [transition, setTransition] = useState<number | null>(null);
  const editTransitions = () => {
    const s = useBooth.getState();
    const items = s.plan?.items;
    const k = items?.findIndex((_, j) => j >= s.planIndex && hasTransition(items, j)) ?? -1;
    if (k >= 0) setTransition(k);
  };
  // round 22: the song sheet (tap any row, or Song info on Now), the phone's set-list sheet, the Show sheet
  // r5b (iPad: the song sheet opened in one 143 ms task): the sheet's open state lives in SheetHost below, so opening
  // it re-renders the sheet, not the whole Booth (the rg3 More pattern); `songRef` still reads what is open
  const songRef = useRef<number | null>(null);
  const songCtl = useRef<(v: number | null) => void>(() => {});
  const setSong = useCallback((v: number | null) => {
    songRef.current = v;
    songCtl.current(v);
  }, []);
  const [setOpen, setSetOpen] = useState(false);
  const [show, setShow] = useState(false);
  // the row's number opens its sheet only: before the night "Start the night here" begins there; during the night
  // Play now / Play next, so an accidental tap never cuts the room
  // DJ round 5: opening the sheet never moves the start position (rowOpen.ts)
  const openRow = (i: number) => openSongSheet(useBooth.getState(), i, setSong);
  // 2026-11 ("every song playable on one tap"): a row, the Up Next card, the next tanda. Before the night a tap plays
  // that item in the room at once (the night starts there, from its start point); during the night it pre-listens in
  // the headphones (the room untouched) when a headphone output is chosen, else its sheet opens with "Play now in the
  // room" armed (one more tap). The row's number opens the sheet itself (openRow).
  const tapRow = (i: number) => {
    const b = useBooth.getState();
    const it = b.plan?.items[i];
    if (!it || it.kind === "break") return;
    if (!b.started) {
      if (b.select(i)) void b.start();
      return;
    }
    if (b.outputs.cue && !b.cueBlocked()) {
      void b.prelisten({ i });
      return;
    }
    setSong(i);
    if (i !== b.planIndex && confirmNeeded()) arm(`play-now:${i}`, () => void useBooth.getState().playNow(i));
  };
  // the Controls panel: open / closed per device; its toggle is on the transport
  const [ctlOpen, setCtlOpen] = useState(false);
  useEffect(() => setCtlOpen(loadControlsOpen()), []);
  // (r6b: the panel opens as a transition, so React renders it in slices instead of one long task)
  const toggleControls = () =>
    startTransition(() =>
      setCtlOpen((o) => {
        saveControlsOpen(!o);
        return !o;
      }),
    );
  const phone = useMediaQuery("(max-width: 599.98px)", false);
  // QA 2026-11 (1440 × 900 and iPad landscape with Controls open: Up Next and Energy cut in half above the panel):
  // a deck card that does not fit whole steps aside; a pill names what is hidden and brings it back
  const deckRef = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState(0);
  useDeckFold(deckRef, ctlOpen && !phone, setFolded);
  // a tanda tapped on the energy chart or the Next card: the set list scrolls to it (a phone opens the sheet first)
  const showInSet = (i: number) => {
    if (phone) setSetOpen(true);
    setJump(i);
  };
  // 2026-11: "Always dark in the Booth" (opt-in, Settings → Booth; ThemeSync applies it while the Booth is open)
  const boothDark = useStore((s) => s.settings.boothDark === true);
  const setSettings = useStore((s) => s.setSettings);

  // 2026-11: in a room, the playing song goes to the room and its dancers' hearts come back (dancer favourites)
  useEffect(() => startRoomHearts(), []);
  // 2026-11: the dancers' Floor screen follows the Booth (a window it opened; a room's devices)
  useEffect(() => startBoothFloor(), []);

  // while a night runs the phone tab bar leaves (round8-ux.md §1.5); "Leave the booth" in ••• is the way out
  useEffect(() => {
    const el = document.documentElement;
    if (started) el.dataset.boothLive = "1";
    else delete el.dataset.boothLive;
    return () => {
      delete el.dataset.boothLive;
    };
  }, [started]);

  // wave 2: where the set column sits now (it is sticky: lower at the top of the page, 68 px once stuck), so it
  // reaches the viewport's foot and its last rows scroll clear of the transport (booth.css)
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measured once the booth is ready (the column mounts)
  useEffect(() => {
    if (phone) return;
    const root = document.documentElement;
    let frame = 0;
    // 2026-11: on two columns the page holds still and each column scrolls on its own between the chip row (the
    // grid's top, below any banner) and the transport: the grid's top is measured at the page's own top
    // a write to the root's variables restyles the whole night (~5,400 elements, ~40 ms): never mid-motion (the
    // page's ResizeObserver fires in the slide's first frames, when main takes its wider width), and only a change
    const moving = () =>
      root.dataset.sidebarAnimating !== undefined || root.dataset.sidebarResizing !== undefined;
    let gone = false;
    // rg3: a write to the root restyles the whole night (~40 ms whatever the variable): the reads happen where the
    // layout is clean, the writes in a task of their own after it, never inside the frame that read (a read and a
    // write in one requestAnimationFrame laid the night out twice in one task at the end of a sidebar slide)
    let pending: Record<string, string> | null = null;
    let flush = 0;
    /** the first measure (the Booth mounting): written at once, before its first paint */
    let now = true;
    const put = (k: string, v: string) => {
      if ((pending?.[k] ?? root.style.getPropertyValue(k)) === v) return;
      if (now) return root.style.setProperty(k, v);
      if (!pending) pending = {};
      pending[k] = v;
      if (!flush)
        flush = window.setTimeout(() => {
          flush = 0;
          const w = pending;
          pending = null;
          if (!w || gone) return;
          for (const [key, val] of Object.entries(w)) root.style.setProperty(key, val);
        }, 0);
    };
    const measure = () => {
      frame = 0;
      if (moving()) return; // `settled` re-measures when it ends
      const grid = document.querySelector<HTMLElement>(".booth-grid");
      if (grid)
        put(
          "--booth-grid-top",
          `${Math.max(0, Math.round(grid.getBoundingClientRect().top + window.scrollY))}px`,
        );
      // 2026-11 ("UI issues between boxes"; at 1920 px the transport and the Controls panel were wider than the
      // page): the bottom stack takes the content column's own edges, whatever the sidebar and the column's cap
      const page = document.querySelector<HTMLElement>(".booth");
      if (page) {
        const r = page.getBoundingClientRect();
        const right = Math.max(0, Math.round(window.innerWidth - r.right));
        if (matchMedia("(min-width: 900px)").matches) {
          // rg3: beside the sidebar the stack's insets are its width + 32 px (booth.css) plus what the column's cap
          // leaves (0 below the cap): only that part is written, so a collapse or an expand changes nothing here
          // (the sidebar's own state moves the stack) and the root is not restyled a second time as a slide ends
          const side = Number.parseFloat(getComputedStyle(root).getPropertyValue("--sidebar-w")) || 0;
          if (root.style.getPropertyValue("--bx-l")) {
            root.style.removeProperty("--bx-l");
            root.style.removeProperty("--bx-r");
          }
          put("--bx-cap-l", `${Math.max(0, Math.round(r.left - side - 32))}px`);
          put("--bx-cap-r", `${Math.max(0, right - 32)}px`);
        } else {
          put("--bx-l", `${Math.round(r.left)}px`);
          put("--bx-r", `${right}px`);
        }
      }
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    now = false;
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(soon) : null;
    const grid = document.querySelector(".booth");
    if (grid) ro?.observe(grid);
    // 2026-11 (QA, iPad landscape with the sidebar hidden: the transport stayed 188 px right of the column): a collapse
    // keeps the page's width (Sidebar.tsx lays it out at the wider width before the slide) and only moves it, which a
    // ResizeObserver never reports; the sidebar's state on the root, set when its motion ends, re-measures (never
    // mid-motion: a measure in a moving frame would lay the night out again, the cost the slide avoids)
    // rg3: …and after the frame that lays the new state out, in a task of its own: a read in a requestAnimationFrame
    // forced that layout early and the root's new insets restyled the night again in the same frame (one long task)
    let later = 0;
    const settled = () => {
      if (moving() || later) return;
      later = window.setTimeout(() => {
        later = 0;
        requestAnimationFrame(() => {
          if (gone) return;
          later = window.setTimeout(() => {
            later = 0;
            measure();
          }, 0);
        });
      }, 0);
    };
    const mo = typeof MutationObserver === "function" ? new MutationObserver(settled) : null;
    mo?.observe(root, {
      attributes: true,
      attributeFilter: ["data-sidebar", "data-sidebar-animating", "data-sidebar-resizing"],
    });
    return () => {
      mo?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      gone = true;
      clearTimeout(later);
      clearTimeout(flush);
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
      ro?.disconnect();
      root.style.removeProperty("--booth-grid-top");
      root.style.removeProperty("--bx-l");
      root.style.removeProperty("--bx-r");
      root.style.removeProperty("--bx-cap-l");
      root.style.removeProperty("--bx-cap-r");
    };
  }, [phone, ready]);

  // 2026-12: Reading size (Settings → Booth): a factor the Booth's stylesheet multiplies its display sizes by
  const boothScale = useStore((s) => s.settings.boothScale);
  useEffect(() => {
    const el = document.documentElement;
    const f = boothScaleFactor(boothScale);
    if (f === 1) el.style.removeProperty("--booth-scale");
    else el.style.setProperty("--booth-scale", String(f));
    return () => void el.style.removeProperty("--booth-scale");
  }, [boothScale]);

  // the Booth's own page marker (its tokens, the hidden tab bar); the theme is ThemeSync's (the app's appearance)
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.booth = "1";
    usePlayer.getState().close();
    return () => {
      delete el.dataset.booth;
      useBooth.getState().leave();
    };
  }, []);

  // boot per set (by id): the booth writes its plan back into the set, which must not re-boot it
  const playlistId = playlist?.id ?? null;
  // (a night loaded back after a clear boots again: `cleared` is part of the key; a load (loadSeq) boots again, even
  // the same night)
  // biome-ignore lint/correctness/useExhaustiveDependencies: loadSeq is the trigger, not read
  useEffect(() => {
    const p = useStore.getState().playlist;
    if (!p || p.id !== playlistId || cleared) return;
    void boot(p, { rehearsal: rehearsalParam }).then(() => {
      // an Undo or a Reset puts the playhead back where it was (nothing plays)
      const at = useBoothLoad.getState().resumeAt;
      if (at === null) return;
      useBoothLoad.setState({ resumeAt: null });
      const b = useBooth.getState();
      if (!b.started) b.select(at);
    });
  }, [playlistId, boot, rehearsalParam, cleared, loadSeq]);

  // the plan for tests and the console (nothing secret: the set the DJ composed)
  useEffect(() => {
    const w = window as unknown as {
      __tdjBoothPlan?: unknown;
      __tdjBooth?: unknown;
      __tdjBoothEngine?: unknown;
      __tdjBoothCtx?: unknown;
    };
    w.__tdjBoothPlan = plan;
    /* 2026-12 (rg12): gate helpers on the same hook (nothing secret, nothing a DJ could not tap):
       __tdjBooth.jumpToFirstCortina() and __tdjBooth.jumpToTanda(n) (n as plan items' `tanda`, 1 = the first)
       move the playhead there — select before the night, Play now during it. Each returns the plan index, or -1.
       (this comment is the documentation: e2e specs call them through page.evaluate) */
    const go = (i: number) => {
      const s = useBooth.getState();
      if (i < 0) return -1;
      if (s.started) void s.playNow(i);
      else s.select(i);
      return i;
    };
    const items = () => useBooth.getState().plan?.items ?? [];
    w.__tdjBooth = Object.assign(useBooth, {
      jumpToFirstCortina: () => go(items().findIndex((x) => x.kind === "cortina")),
      jumpToTanda: (n: number) => go(items().findIndex((x) => x.kind === "track" && x.tanda === n)),
    });
    // round 20: the e2e measures the master output (the analyser right before the speakers) and the context state
    w.__tdjBoothEngine = boothEngine;
    w.__tdjBoothCtx = boothContextState;
  }, [plan]);

  // keyboard (§1.1, round 20): ignored while an input has focus or a sheet is up. Esc only closes sheets (wave 2:
  // esc used to open the Stop confirm, so the esc that closed Mix plus one more put "Fade out and stop" under Enter)
  useEffect(() => {
    const typing = () => {
      const a = document.activeElement as HTMLElement | null;
      return (
        !!a &&
        (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)
      );
    };
    /** Play now in the room from the keyboard: before the night it starts there; mid-night the first press arms */
    const keyPlayNow = (i: number) => {
      const b = useBooth.getState();
      const it = b.plan?.items[i];
      if (!it || it.kind === "break") return;
      if (!b.started) {
        if (b.select(i)) void b.start();
        return;
      }
      if (i === b.planIndex) {
        setSong(i);
        return;
      }
      const r = keyGuard(`play-now:${i}`, () => {
        setSong(null);
        void useBooth.getState().playNow(i);
      });
      if (r !== "armed") return;
      setSong(i);
      // the sheet opens on Play now, armed and focused: Enter again confirms, Esc cancels
      const focus = (n: number) => {
        const el = document.getElementById("booth-play-now");
        if (el) el.focus({ preventScroll: true });
        else if (n > 0) setTimeout(() => focus(n - 1), 50);
      };
      setTimeout(() => focus(10), 60);
    };
    const down = (e: KeyboardEvent) => {
      // 2026-11: Esc cancels an armed control, Enter confirms it (a focused button confirms by its own click)
      if (e.key === "Escape") disarm();
      // 2026-11: Play now (lib/keymap.ts, Enter by default) on a focused row, or in the open song sheet off its controls, is "Play now
      // in the room": mid-night it arms (the sheet opens on Play now, focused) and Enter again confirms
      if (isAction("booth.playNow", e) && !e.repeat && !typing()) {
        const a = document.activeElement as HTMLElement | null;
        const row = a?.closest<HTMLElement>(".booth-row[data-plan-index]");
        const dialog = document.querySelector('[role="dialog"]');
        if (row && !dialog?.contains(row)) {
          e.preventDefault();
          keyPlayNow(Number(row.dataset.planIndex));
          return;
        }
        const sheet = document.querySelector('[data-testid="booth-play-sheet"]');
        const i = songRef.current;
        if (
          sheet &&
          i !== null &&
          (!a ||
            a === document.body ||
            // 2026-11 (the owner: Enter after the pop-up opened did nothing): the sheet opens with the focus on Play
            // now; the DJ's Play-now key there (Enter by default, or the key they bound) arms it or, armed, plays
            a.id === "booth-play-now" ||
            (sheet.contains(a) &&
              !a.closest("button, a, input, textarea, select, [role='slider'], [role='switch']")))
        ) {
          e.preventDefault();
          keyPlayNow(i);
          return;
        }
      }
      if (e.key === "Enter" && !typing()) {
        const a = document.activeElement as HTMLElement | null;
        if (!a?.closest("button, a, [role='button'], [role='slider']") && confirmArmed()) {
          e.preventDefault();
          return;
        }
      }
      // (a sheet on its way out is inert and no longer the DJ's place: the keys are the Booth's again at once, not
      // only when its exit has finished — else ⇧Enter on a row right after a confirm opened the row's sheet instead)
      if (typing() || document.querySelector('[role="dialog"]:not([inert])')) return;
      if (document.activeElement?.closest?.("[data-key-recorder]")) return;
      const b = useBooth.getState();
      // 2026-11: the keys are the DJ's (Settings → Keyboard, lib/keymap.ts); the defaults are the old ones
      const id = actionOf(e, BOOTH_KEYS);
      if (!id) return;
      // 2026-11: Enter / ⇧Enter (the DJ's keys) on the set-list row that has the focus: play it now in the room —
      // mid-night the first press arms, Enter again confirms (above) — or next
      if (id === "booth.playNow" || id === "booth.playNext") {
        const row = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-plan-index]");
        const i = row ? Number(row.dataset.planIndex) : Number.NaN;
        const it = Number.isFinite(i) ? b.plan?.items[i] : undefined;
        if (!it || it.kind === "break" || e.repeat) return;
        e.preventDefault();
        if (id === "booth.playNext") {
          b.playNext(i);
          toast(t("booth.keys.plays_next", { title: it.title }));
        } else if (!b.started) {
          if (b.select(i)) void b.start();
        } else keyGuard(`play-now:${i}`, () => void useBooth.getState().playNow(i));
        return;
      }
      const slider = (document.activeElement as HTMLElement | null)?.getAttribute("role") === "slider";
      if (id === "booth.pause") {
        e.preventDefault();
        if (e.repeat) return;
        // QA 2026-11: mid-night Space cuts the room only on a second press (the Pause button shows it armed);
        // resuming never waits. With a break queued Space ends the break (round 8, B8): the room keeps playing, so it
        // never asks
        const playing = b.state === "playing" || b.state === "cortina";
        const r = roomCut(
          "pause",
          playing && b.breakUntil === null,
          () => useBooth.getState().togglePause(),
          Date.now(),
          "key",
        );
        flash(t(playing ? "booth.controlStrip.pause" : "booth.controlStrip.play"), r);
      } else if (id === "booth.next" || id === "booth.prev") {
        // 2026-11: ← one back, → one ahead now (a focused seek bar or slider keeps its own arrows)
        if (slider) return;
        e.preventDefault();
        if (e.repeat) return;
        // mid-night the first press arms (the transport button shows it), the second (or Enter) runs
        if (id === "booth.next")
          flash(
            t("booth.controlStrip.next_now"),
            keyGuard("next", () => void useBooth.getState().nextNow()),
          );
        else
          flash(
            t("booth.controlStrip.previous"),
            keyGuard("prev", () => void useBooth.getState().previous()),
          );
      } else if (id === "booth.skipNext") {
        if (!e.repeat) b.next();
      } else if (id === "booth.fade")
        flash(
          t("booth.controlStrip.fade"),
          keyGuard("fade", () => useBooth.getState().fadeOutNow()),
        );
      else if (id === "booth.crossfade")
        flash(
          t("booth.controlStrip.crossfade"),
          keyGuard("crossfade", () => void useBooth.getState().crossfadeNext()),
        );
      else if (id === "booth.hold") {
        if (b.state === "playing" || b.state === "cortina") {
          b.toggleHold();
          flash(t(b.holding ? "booth.controlStrip.cancel_hold" : "booth.controlStrip.hold_after_this_song"));
        }
      } else if (id === "booth.talk") {
        b.setDucked(!b.ducked);
        flash(t(b.ducked ? "booth.flash.talk_off" : "booth.controlStrip.talk_over"));
      } else if (id === "booth.faderUp" || id === "booth.faderDown") {
        if (slider) return;
        e.preventDefault();
        const to = Math.max(0, Math.min(1, b.cortinaFader + (id === "booth.faderUp" ? 0.05 : -0.05)));
        b.setCortinaFader(to);
        flash(t("booth.flash.cortina_fader", { pct: Math.round(to * 100) }));
      } else if (id === "booth.cueCortina") b.cueCortina();
      // round 22: p pre-listens the next item in the headphones, P stops the pre-listen (the room keeps playing)
      else if (id === "booth.prelisten") {
        if (b.plan) void b.prelisten({ i: Math.min(b.plan.items.length - 1, b.planIndex + 1) });
      } else if (id === "booth.stopPrelisten") b.stopAudition();
      else if (id === "booth.birthday") b.birthdayVals();
      else if (id === "booth.mute") {
        // QA 2026-11: m mutes the room on a second press mid-night (Mute shows it armed); unmuting never waits
        if (!e.repeat)
          flash(
            t(b.muted ? "booth.controlStrip.unmute" : "booth.controlStrip.mute"),
            roomCut("mute", !b.muted, () => useBooth.getState().toggleMute(), Date.now(), "key"),
          );
      } else if (id === "booth.keys") setKeys(true);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [setSong]);

  if (!playlist)
    return (
      <div data-testid="booth-empty" className="booth-empty">
        <PageHeader title={t("booth.booth")} trailing={<NightMenu />} />
        {/* gate 2026-12-30: no 300 ms grace here: the choices below sit under it, so a late entrance read as a gap */}
        <EmptyState
          grace={0}
          action={
            <span className="booth-empty-ctas">
              <button
                type="button"
                className="btn btn-primary"
                onClick={openLoadNight}
                data-testid="booth-empty-load"
              >
                {t("booth.load.menu")}
              </button>
              <ImportNightButton target="booth" />
              <Link href="/" className="btn btn-ghost">
                {t("booth.compose")}
              </Link>
            </span>
          }
        >
          <span className="text-headline block text-[var(--label)]">
            {cleared ? t("booth.load.empty_title") : t("booth.compose_a_night_first")}
          </span>
          <span className="block">
            {cleared ? t("booth.load.empty_text") : t("booth.the_booth_plays_the_set_on")}
          </span>
        </EmptyState>
        {/* 2026-11: the choices in place, not only behind a button (the owner: "import from Spotify is not seen") */}
        <div className="booth-empty-choices mx-auto max-w-[560px] pb-24" data-testid="booth-empty-choices">
          <LoadNightChoices inline />
        </div>
        <LoadNightSheet />
        <ImportNightSheet />
      </div>
    );

  const b = useBooth.getState();
  // a rehearsal because nothing but 30 s clips can play here (no Premium, no folder): there is nothing to switch to
  const onlyClips = rehearsal && sourceMode !== "preview";
  // round 22: every night and song tool has its own home (the night bar, the transport, Mix, the song sheet); the
  // overflow keeps set-up and the app
  const menu: Array<MenuItem | false> = [
    // 2026-11 (the owner: "better design for the lower bar on the phone"): the phone's bar keeps the transport; the
    // set list, the Controls panel and Mix live here
    phone && {
      label: t("booth.controlStrip.set_list"),
      icon: ListMusic,
      testId: "booth-set-open",
      onClick: () => setSetOpen(true),
    },
    phone && {
      label: t("booth.controls.title"),
      icon: SlidersVertical,
      checked: ctlOpen,
      testId: "booth-controls-toggle",
      onClick: toggleControls,
    },
    { label: t("booth.load.menu"), testId: "booth-menu-load", onClick: openLoadNight },
    // 2026-11: Import a night (components/importNight: loads here, then only what matters most)
    {
      label: t("importNight.entry"),
      testId: "booth-menu-import-night",
      onClick: () => openImportNight("booth"),
    },
    // (the head row's Night rules button steps aside where the chips need the row: it is always here)
    { label: t("composer.night_rules"), testId: "booth-menu-night-rules", onClick: openBoothNightRules },
    { label: t("booth.set_up_source_output_night"), onClick: () => setOnboarding(true) },
    // (a phone's transport has Previous / Next now; Next at gap and Mix live here)
    started && phone && { label: t("booth.connect.skip_next_menu"), onClick: () => b.next() },
    phone && { label: t("booth.controlStrip.mix_menu"), onClick: () => setLevels(true) },
    // 2026-12 (rg12): the night bar's Break and Moments are reachable by name from More on a phone too (the bar sits
    // below Up next there, often out of view): Break opens the break sheet, Moments brings the group into view
    phone && {
      label: t("booth.nightBar.break"),
      icon: Coffee,
      testId: "booth-menu-break",
      disabled: !started,
      onClick: () => setBreakOpen(true),
    },
    // DJ round 5 (R6): Moments is in More on every device (an iPad's night bar is often out of view too)
    {
      label: t("booth.nightBar.group_moments"),
      icon: Sparkles,
      testId: "booth-menu-moments",
      // 2026-12 (iPad: Moments and Break opened the same Break sheet): Moments opens its own sheet, Break and
      // Birthday vals in it
      onClick: () => setMomentsOpen(true),
    },
    // 2026-11 (the owner: "the Rehearsal button is always deactivated" — it was disabled for the whole night, with
    // no reason shown): before the night it switches at once; mid-night it asks first (from the next song); when
    // only clips can play here it says so instead of a silent grey row
    {
      label: t("booth.rehearsal_30_s"),
      checked: rehearsal,
      testId: "booth-menu-rehearsal",
      subtitle: onlyClips
        ? t("booth.ui2.rehearsal_only_clips")
        : rehearsal
          ? t("booth.ui2.rehearsal_sub_on")
          : t("booth.ui2.rehearsal_sub_off"),
      disabled: onlyClips,
      onClick: () => {
        const to = rehearsal ? "file" : "preview";
        if (started) setRehearsalAsk(to);
        else void b.setSourceMode(to);
      },
    },
    {
      label: t("booth.link_music_folder"),
      onClick: () =>
        b.folder.canKeep ? void b.linkFolder() : document.getElementById("booth-folder-input")?.click(),
    },
    { label: t("booth.show_energy_bpm_key_era_artwork"), icon: Eye, onClick: () => setShow(true) },
    { label: t("booth.keyboard_shortcuts"), icon: Keyboard, onClick: () => setKeys(true) },
    powerItem,
    // 2026-11: the dancers' Floor screen on the projector / TV, the Booth staying on this screen
    {
      label: t("floor.menu"),
      subtitle: t("floor.menu_sub"),
      icon: MonitorUp,
      testId: "booth-menu-floor",
      onClick: () => void showFloorScreen(),
    },
    // 2026-11: the Booth follows the app's appearance; "Always dark in the Booth" is the DJ's opt-in
    {
      label: t("settings.booth.always_dark"),
      checked: boothDark,
      testId: "booth-menu-dark",
      onClick: () => setSettings({ boothDark: !boothDark }),
    },
    // (a phone has no tab bar on the booth: this is its way out, before the night too)
    (started || phone) && {
      label: t("booth.leave_the_booth"),
      icon: LogOut,
      onClick: () => router.push("/"),
    },
    started && {
      label: t("booth.end_the_night"),
      destructive: true,
      divider: true,
      onClick: () => {
        void b.endNight();
        toast(t("booth.the_night_s_log_is_in"));
      },
    },
  ];

  return (
    <div
      className="booth"
      data-state={state}
      data-testid="booth"
      data-rehearsal={rehearsal || undefined}
      data-controls={ctlOpen ? "open" : undefined}
    >
      {/* the title keeps one width; the mode is a chip under it (round8-ux.md §2 Booth) */}
      <PageHeader title={t("booth.booth")} trailing={<NightMenu />} />
      {/* the chips under the title and "Find songs" share one row */}
      <div className="booth-head-row">
        <PlayerToolbar rehearsal={rehearsal} />
        <BoothSongSearch onGoTo={showInSet} />
        {/* 2026-11: the Compose tab's night rules as a sheet (the review follows them) */}
        <BoothNightRulesButton />
      </div>
      <Banners />
      {/* 2026-11: an imported night's most important fixes only (components/importNight/ReviewPanel) */}
      <ReviewBanner />
      <div className="booth-grid">
        <div className="booth-deck" data-testid="booth-deck-col" ref={deckRef}>
          <NowCard onInfo={(i) => setSong(i)} onPlay={tapRow} />
          {/* 2026-11: a suggestion for the next tandas after a floor reaction (never applied by itself) */}
          <AdaptCard />
          <div className="booth-deck-row">
            <NextCard onJump={showInSet} onPlay={tapRow} onInfo={(i) => setSong(i)} />
            <EnergyRail onJump={showInSet} />
          </div>
          {phone && <NightBar onBreak={() => setBreakOpen(true)} />}
        </div>
        {!phone && (
          <aside className="booth-col-set" aria-label={t("booth.the_night_and_its_set_list")}>
            <NightBar onBreak={() => setBreakOpen(true)} />
            <SetColumn
              jumpTo={jump}
              onFind={(id, title) => setFind({ id, title })}
              onCortina={(i) => setCortina(i)}
              onTapRow={tapRow}
              onOpenRow={openRow}
              onTransition={(i) => setTransition(i)}
              follow
            />
          </aside>
        )}
      </div>
      {phone && (
        <Sheet
          open={setOpen}
          onClose={() => setSetOpen(false)}
          title={t("booth.controlStrip.set_list")}
          trailing={t("booth.sheets.done")}
          detents={["large"]}
          testId="booth-set-sheet"
        >
          <div className="booth-set-sheet">
            <SetColumn
              jumpTo={jump}
              onFind={(id, title) => setFind({ id, title })}
              onCortina={(i) => setCortina(i)}
              onTapRow={tapRow}
              onOpenRow={openRow}
              onTransition={(i) => setTransition(i)}
            />
          </div>
        </Sheet>
      )}
      <BoothFlash />
      <ControlStrip
        onMore={() => {
          moreAnchor.current = document.querySelector<HTMLElement>('[data-testid="booth-more"]');
          setMore.current((v) => !v);
        }}
        onLevels={() => setLevels(true)}
        onStop={() => setStopOpen(true)}
        onSet={phone ? () => setSetOpen(true) : undefined}
        controlsOpen={ctlOpen}
        onControls={toggleControls}
      />
      <ControlsPanel
        open={ctlOpen}
        deckFolded={folded > 0}
        onClose={toggleControls}
        onStop={() => setStopOpen(true)}
        onKeys={() => setKeys(true)}
        onSong={(i) => setSong(i)}
      />
      <SheetHost<number | null>
        control={songCtl}
        initial={null}
        onChange={(v) => {
          songRef.current = v;
        }}
      >
        {(song, set) => (
          <SongSheet
            i={song}
            onClose={() => set(null)}
            onTransition={(i) => setTransition(i)}
            onPlayed={() => setSetOpen(false)}
          />
        )}
      </SheetHost>
      <NowPlayingView onInfo={(i) => setSong(i)} />
      <ShowSheet open={show} onClose={() => setShow(false)} />
      <HintLayer />
      <SheetHost<boolean> control={levelsCtl} initial={false}>
        {(levels, set) => (
          <LevelsSheet open={levels} onClose={() => set(false)} onEditTransitions={editTransitions} />
        )}
      </SheetHost>
      <TransitionSheet at={transition} onClose={() => setTransition(null)} />
      <StopSheet open={stopOpen} onClose={() => setStopOpen(false)} />
      <CortinaSheet planIndex={cortina} onClose={() => setCortina(null)} />
      {/* any browser: the folder as a FileList (Chromium prefers the persisted handle) */}
      <input
        id="booth-folder-input"
        type="file"
        multiple
        className="sr-only"
        aria-label={t("booth.music_folder")}
        data-testid="booth-folder-input"
        {...({ webkitdirectory: "" } as Record<string, string>)}
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) {
            // the File objects stay readable once copied; the input itself is cleared at once (Chromium's
            // renderer crashed when a sheet opened while the input still held a directory's FileList)
            const copy = Array.from(files);
            e.target.value = "";
            void b.loadFileList(copy);
          }
        }}
      />
      <OnboardingSheet
        open={onboarding}
        onClose={() => setOnboarding(false)}
        onStart={() => {
          setOnboarding(false);
          void b.start();
        }}
      />
      <BoothMore phone={phone} items={menu} anchorRef={moreAnchor} control={setMore} />
      <Sheet
        open={rehearsalAsk !== null}
        onClose={() => setRehearsalAsk(null)}
        title={
          rehearsalAsk === "preview" ? t("booth.ui2.rehearsal_ask_clips") : t("booth.ui2.rehearsal_ask_full")
        }
        testId="booth-rehearsal-ask"
      >
        <Group footer={t("booth.ui2.rehearsal_ask_footer")}>
          <ActionRow
            label={rehearsalAsk === "preview" ? t("booth.ui2.switch_clips") : t("booth.ui2.switch_full")}
            id="booth-rehearsal-switch"
            onClick={() => {
              const to = rehearsalAsk;
              setRehearsalAsk(null);
              if (to) void useBooth.getState().setSourceMode(to);
            }}
          />
        </Group>
      </Sheet>
      {/* 2026-11: a DJ controller over MIDI and the on-screen controller (Controls → Controller) */}
      <ControllerHost />
      <ShortcutsSheet open={keys} onClose={() => setKeys(false)} />
      <SheetHost<boolean> control={breakCtl} initial={false}>
        {(breakOpen, set) => <BreakSheet open={breakOpen} onClose={() => set(false)} />}
      </SheetHost>
      <Sheet
        open={momentsOpen}
        onClose={() => setMomentsOpen(false)}
        title={t("booth.nightBar.group_moments")}
        detents={["medium"]}
        testId="booth-moments-sheet"
      >
        <Group footer={t("booth.nightBar.marks_the_next_vals_tanda_for")}>
          <ActionRow
            label={t("booth.nightBar.break")}
            tip={t("booth.nightBar.a_timed_break_after_the_song")}
            disabled={!started}
            id="booth-moments-break"
            onClick={() => {
              setMomentsOpen(false);
              setBreakOpen(true);
            }}
          />
          <ActionRow
            label={t("booth.nightBar.birthday_vals")}
            disabled={!started}
            id="booth-moments-birthday"
            onClick={() => {
              useBooth.getState().birthdayVals();
              setMomentsOpen(false);
            }}
          />
        </Group>
      </Sheet>
      <FindFileSheet item={find} onClose={() => setFind(null)} />
      <ResumeSheet />
      <LoadNightSheet />
      <ImportNightSheet />
    </div>
  );
}
