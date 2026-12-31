"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import {
  cancelPlayAsk,
  confirmPlayAsk,
  opensInCompose,
  renameNight,
  usePlayAsk,
  useRenameAsk,
} from "@/lib/nightActions";
import { useStore } from "@/lib/store";
import { clearTonight, closeClearTonight, useTonightClear, useTonightExport } from "@/lib/tonight";
import { ConfirmActions } from "./ConfirmActions";
import { Group } from "./Form";
import { Sheet } from "./Sheet";

const ExportSheet = dynamic(() => import("./ExportSheet").then((m) => m.ExportSheet), { ssr: false });

/**
 * 2026-11 — the two sheets every place shares for a night (lib/nightActions.ts), mounted once in the layout:
 * - "Another night is playing" before Play in the Booth replaces it (Replace / Cancel; never silently);
 * - Rename (the sidebar's Recent nights and History's menus): the History entry and the night open in Compose and
 *   the Booth take the new name, with an Undo.
 */
export function NightActions() {
  return (
    <>
      <PlayAskSheet />
      <RenameSheet />
      <ClearTonightSheet />
      <TonightExport />
    </>
  );
}

function PlayAskSheet() {
  const ask = usePlayAsk((s) => s.ask);
  return (
    <Sheet
      open={!!ask}
      onClose={cancelPlayAsk}
      title={t("nights.play_ask_title")}
      detents={["medium"]}
      testId="play-in-booth-ask"
      hideCancel
    >
      {ask && (
        <ConfirmActions
          label={t("nights.play_ask_replace")}
          cancelLabel={t("nights.play_ask_cancel")}
          onConfirm={() => void confirmPlayAsk()}
          onCancel={cancelPlayAsk}
          confirmTestId="play-in-booth-replace"
          cancelTestId="play-in-booth-cancel"
          note={t("nights.play_ask_footer", {
            playing: ask.playing,
            name: ask.playlist.name || t("booth.load.untitled"),
          })}
        />
      )}
    </Sheet>
  );
}

function RenameSheet() {
  const id = useRenameAsk((s) => s.id);
  const entry = useStore((s) => (id ? s.history.find((h) => h.id === id) : undefined));
  const [draft, setDraft] = useState("");
  // DJ round 3 (N7): renaming the entry that IS the night open in Compose renames that night too — said here, first
  const openNight = useStore((s) => (id && s.playlist ? opensInCompose(id) : false));
  useEffect(() => {
    if (entry) setDraft(entry.title);
  }, [entry]);
  const close = () => useRenameAsk.setState({ id: null });
  const save = () => {
    if (id) renameNight(id, draft);
    close();
  };
  return (
    <Sheet
      open={!!id && !!entry}
      onClose={close}
      title={t("history.rename")}
      trailing={t("history.save")}
      onTrailing={save}
      detents={["medium"]}
      testId="rename-night"
    >
      <Group
        footer={
          openNight ? (
            <span data-testid="rename-night-open">{t("nights.rename_open_in_compose")}</span>
          ) : (
            t("nights.rename_footer")
          )
        }
      >
        <label htmlFor="rename-night-field" className="cell">
          <span className="sr-only">{t("history.name")}</span>
          <input
            id="rename-night-field"
            className="field"
            data-autofocus
            data-testid="rename-night-field"
            value={draft}
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
            autoComplete="off"
          />
        </label>
      </Group>
    </Sheet>
  );
}

/** 2026-12: Export… from the sidebar's Tonight menu (lib/tonight.ts) */
function TonightExport() {
  const open = useTonightExport((s) => s.open);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  return mounted ? (
    <ExportSheet open={open} onClose={() => useTonightExport.setState({ open: false })} />
  ) : null;
}

/** 2026-12: Clear Tonight…, asked once (the sidebar's Tonight menu, lib/tonight.ts); its History entry stays */
function ClearTonightSheet() {
  const open = useTonightClear((s) => s.open);
  const name = useStore((s) => s.playlist?.name);
  return (
    <Sheet
      open={open}
      onClose={closeClearTonight}
      title={t("tonight.clear_title")}
      detents={["medium"]}
      testId="tonight-clear-ask"
      hideCancel
    >
      <ConfirmActions
        label={t("tonight.clear_confirm")}
        cancelLabel={t("tonight.clear_cancel")}
        onConfirm={() => clearTonight()}
        onCancel={closeClearTonight}
        confirmTestId="tonight-clear-confirm"
        cancelTestId="tonight-clear-cancel"
        note={t("tonight.clear_footer", { name: name || t("booth.load.untitled") })}
      />
    </Sheet>
  );
}
