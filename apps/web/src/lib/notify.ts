"use client";
import { type AlertKind, mayNotify, type NotifyGate } from "./booth/alerts";
import { t } from "./i18n";

/**
 * 2026-12: system notifications for the Booth's two alerts (lib/booth/alerts.ts), through the web's Notification
 * API. Where it exists (desktop browsers, an installed web app) the Settings row shows; where it does not (the Mac
 * and iOS apps' web view has no Notification API; docs/specs/notch-live-activity.md has the plan for a native one)
 * the row is not offered, so the switch never promises what the device cannot do.
 */
type Api = { permission: NotificationPermission; requestPermission(): Promise<NotificationPermission> };
const api = (): (Api & (new (title: string, o?: NotificationOptions) => Notification)) | null =>
  typeof window !== "undefined" && "Notification" in window
    ? (window.Notification as unknown as Api & (new (title: string, o?: NotificationOptions) => Notification))
    : null;

export const notifySupported = () => !!api();
export const notifyPermission = (): NotifyGate["permission"] => api()?.permission ?? "unsupported";

/** Asked only from the Settings switch (a tap), never on load. */
export async function askNotify(): Promise<boolean> {
  const n = api();
  if (!n) return false;
  if (n.permission === "granted") return true;
  if (n.permission === "denied") return false;
  try {
    return (await n.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

export const alertText = (kind: AlertKind, where?: string | null): { title: string; body: string } =>
  kind === "stopped"
    ? {
        title: t("notify.stopped.title"),
        body: where ? t("notify.stopped.body_at", { where }) : t("notify.stopped.body"),
      }
    : { title: t("notify.ending.title"), body: t("notify.ending.body") };

/** Shows the alert unless the gate says no (off, no permission, or T-DJ is in front). True when it was shown. */
export function sendAlert(kind: AlertKind, enabled: boolean, where?: string | null): boolean {
  const n = api();
  if (!n || typeof document === "undefined") return false;
  const gate: NotifyGate = {
    enabled,
    permission: n.permission,
    visible: document.visibilityState === "visible",
    focused: document.hasFocus(),
  };
  if (!mayNotify(gate)) return false;
  const { title, body } = alertText(kind, where);
  try {
    // one per kind: a second hold replaces the first banner instead of stacking
    const note = new n(title, { body, tag: `tdj-${kind}`, icon: "/icon-192.png" });
    note.onclick = () => {
      window.focus();
      note.close();
    };
    return true;
  } catch {
    // Chrome on Android only shows notifications from a service worker, which T-DJ does not run
    return false;
  }
}
