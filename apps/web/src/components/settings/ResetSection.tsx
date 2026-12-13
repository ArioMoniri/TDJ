"use client";
import { useState } from "react";
import { ActionRow, Group } from "@/components/Form";
import { Sheet } from "@/components/Sheet";
import { t } from "@/lib/i18n";
import { SECTION_META } from "@/lib/settingsIndex";
import { toast } from "@/lib/toast";

/**
 * 2026-12 — "Reset this section": the last row of a pane whose settings are plain choices (General, Booth & Playback,
 * Night rules; Keyboard has its own "Reset all keys"). It asks first, in a sheet that says in one sentence what goes
 * back and what is kept, and it writes the same store the rows write: each key back to its default, nothing else.
 * No reset where a pane holds things a DJ made or signed in to (keys, accounts, outputs, a controller's mapping, the
 * library, what T-DJ learned).
 */
export function ResetSection({
  section,
  body,
  onReset,
}: {
  section: "general" | "booth" | "night";
  /** what goes back to its default and what is kept */
  body: string;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const name = t(SECTION_META[section].title);
  return (
    <>
      <Group className="settings-reset" data-testid={`settings-reset-${section}`}>
        <ActionRow
          label={t(`settings.reset.${section}`)}
          tip={t("settings.reset.tip")}
          setting={`reset-${section}`}
          destructive
          onClick={() => setOpen(true)}
        />
      </Group>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t("settings.reset.title", { name })}
        detents={["medium"]}
        testId="settings-reset-sheet"
      >
        <Group footer={body}>
          <ActionRow
            label={t("settings.reset.confirm")}
            id={`settings-reset-confirm-${section}`}
            destructive
            onClick={() => {
              onReset();
              setOpen(false);
              toast(t("settings.reset.done", { name }));
            }}
          />
        </Group>
      </Sheet>
    </>
  );
}
