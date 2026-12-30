"use client";
import { Laptop, Speaker, Waves } from "lucide-react";
import { useEffect, useState } from "react";
import { FADES_HELP_EVENT, OPEN_ROOM_EVENT } from "@/lib/booth/sources/spotify";
import { t } from "@/lib/i18n";
import { ActionRow, Group } from "../Form";
import { Sheet } from "../Sheet";
import { useSpotifyRoomName } from "./SpotifyRoom";

/**
 * 2026-12 — the owner: "Spotify plays the night on Ario's MacBook Pro … fades don't. How to avoid it?" The banner's
 * "How to fix": why there are no fades (the device doesn't let T-DJ set its volume) and the three ways out — T-DJ as
 * its own player (a desktop browser with Widevine), a device that allows its volume, Spotify's Crossfade (with its
 * side effects on cortinas and tandas).
 */
export function SpotifyFadesHelp() {
  const [open, setOpen] = useState(false);
  const name = useSpotifyRoomName() ?? t("booth.fadesHelp.this_device");
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(FADES_HELP_EVENT, show);
    return () => window.removeEventListener(FADES_HELP_EVENT, show);
  }, []);
  const close = () => setOpen(false);
  const rows = [
    { icon: Laptop, title: t("booth.fadesHelp.in_tdj_title"), body: t("booth.fadesHelp.in_tdj_body") },
    { icon: Speaker, title: t("booth.fadesHelp.device_title"), body: t("booth.fadesHelp.device_body") },
    { icon: Waves, title: t("booth.fadesHelp.crossfade_title"), body: t("booth.fadesHelp.crossfade_body") },
  ];
  return (
    <Sheet
      open={open}
      onClose={close}
      title={t("booth.fadesHelp.title")}
      trailing={t("booth.playerToolbar.done")}
      testId="booth-fades-help"
    >
      <p className="text-subhead px-4 pb-3 text-[var(--label-2)]">{t("booth.fadesHelp.intro", { name })}</p>
      <Group header={t("booth.fadesHelp.options")} footer={t("booth.fadesHelp.footer")}>
        {rows.map((r) => (
          <div key={r.title} className="cell items-start gap-3 py-3">
            <r.icon size={20} aria-hidden className="mt-0.5 shrink-0 text-[var(--tint)]" />
            <div className="min-w-0 flex-1">
              <div className="text-body">{r.title}</div>
              <div className="text-footnote text-[var(--label-2)]">{r.body}</div>
            </div>
          </div>
        ))}
        <ActionRow
          label={t("booth.fadesHelp.change_device")}
          onClick={() => {
            close();
            window.dispatchEvent(new Event(OPEN_ROOM_EVENT));
          }}
        />
      </Group>
    </Sheet>
  );
}
