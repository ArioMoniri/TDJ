"use client";
import { ChevronDown, Laptop, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { ActionRow, FieldRow, Group, Row, SegmentedRow, Tile } from "@/components/Form";
import { QrCode } from "@/components/QrCode";
import { Sheet } from "@/components/Sheet";
import { APP } from "@/lib/app/target";
import { fmtDate, plural } from "@/lib/i18n";
import { useT } from "@/lib/i18n/useT";
import { DEVICE_NAME_MAX, deviceName } from "@/lib/sync/client";
import { codeLink, webLink } from "@/lib/sync/code";
import type { SpaceDevice } from "@/lib/sync/engine";
import type { SpacePeek } from "@/lib/sync/peek";
import { toast } from "@/lib/toast";

/**
 * The sheets of Settings → Sync (docs/SYNC.md): Link another device (a QR code, a link, the code), the look at a
 * library before this device joins it, and one device of the list (rename this one, remove another).
 */
export const when = (iso: string | number) =>
  fmtDate(iso, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const DeviceTile = ({ platform }: { platform: string }) => (
  <Tile color="#8e8e93">
    {/mac|windows|other/.test(platform) ? (
      <Laptop size={16} strokeWidth={2} />
    ) : (
      <Smartphone size={16} strokeWidth={2} />
    )}
  </Tile>
);

const copy = (text: string, done: string) =>
  void navigator.clipboard?.writeText(text).then(
    () => toast(done),
    () => {},
  );

type Target = "app" | "web";

/**
 * Link another device. One thing to do: point the other device's camera at the QR code. The QR code holds a link
 * with the code in its fragment (`tdj://sync#…` for the app, `https://…/settings#sync=…` for a browser), which no
 * server ever receives; the other device shows the library and asks before it joins. The link can be shared or
 * copied; the code to type is behind a disclosure.
 */
export function LinkDeviceSheet({
  open,
  onClose,
  code,
  webOrigin,
}: {
  open: boolean;
  onClose: () => void;
  code: string;
  /** a T-DJ site the other device can open in its browser ("" when this app knows none) */
  webOrigin: string;
}) {
  const t = useT();
  const [target, setTarget] = useState<Target>(APP || !webOrigin ? "app" : "web");
  const [typed, setTyped] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  useEffect(() => {
    if (!open) setTyped(false);
  }, [open]);
  const kind: Target = webOrigin ? target : "app";
  const link = kind === "web" ? webLink(webOrigin, code) : codeLink(code);
  const share = () =>
    void navigator.share({ url: link }).catch((e: unknown) => {
      // closed without sharing: nothing; a system that will not share this kind of link: copy it instead
      if ((e as Error)?.name !== "AbortError") copy(link, t("devsync.link_copied"));
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("devsync.code_title")}
      trailing={t("settings.done")}
      testId="sync-link-sheet"
      initialFocus="title"
    >
      <Group footer={t("devsync.code_foot")}>
        <div className="flex flex-col items-center gap-3 px-4 pt-5 pb-4">
          <QrCode value={link} label={t("devsync.qr_label")} size={208} />
          <p
            className="text-subhead max-w-[30ch] text-center text-[var(--label-2)]"
            data-testid="sync-link-how"
          >
            {t(kind === "web" ? "devsync.link_how_web" : "devsync.link_how_app")}
          </p>
        </div>
        {webOrigin && (
          <SegmentedRow
            label={t("devsync.link_target")}
            value={kind}
            items={[
              ["app", t("devsync.link_target_app")],
              ["web", t("devsync.link_target_web")],
            ]}
            onChange={setTarget}
          />
        )}
        {canShare ? (
          <ActionRow label={t("devsync.share_link")} onClick={share} id="sync-share-link" />
        ) : (
          <ActionRow
            label={t("devsync.copy_link")}
            onClick={() => copy(link, t("devsync.link_copied"))}
            id="sync-copy-link"
          />
        )}
      </Group>
      {/* the link as text, for the checks and for a screen reader: never sent anywhere */}
      <span className="sr-only" data-testid="sync-link" data-kind={kind}>
        {link}
      </span>
      <Group>
        <button
          type="button"
          className="cell cell-tap w-full"
          aria-expanded={typed}
          onClick={() => setTyped((v) => !v)}
          data-testid="sync-code-disclosure"
        >
          <span className="min-w-0 flex-1 text-left">
            <span className="cell-label" data-row-label>
              {t("devsync.code_instead")}
            </span>
            <span className="text-footnote cell-sub text-[var(--label-2)]">
              {t("devsync.code_instead_sub")}
            </span>
          </span>
          <ChevronDown
            size={18}
            className={`shrink-0 text-[var(--label-3)] transition-transform ${typed ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>
        {typed && (
          <div className="flex flex-col items-center gap-1 px-4 pt-3 pb-2">
            <code className="text-body select-all break-all text-center font-mono" data-testid="sync-code">
              {code}
            </code>
            <div className="flex flex-wrap justify-center gap-x-4">
              <button
                type="button"
                className="btn-plain min-h-11"
                onClick={() => copy(code, t("devsync.copied"))}
                data-testid="sync-copy-code"
              >
                {t("devsync.copy_code")}
              </button>
              {canShare && (
                <button
                  type="button"
                  className="btn-plain min-h-11"
                  onClick={() => copy(link, t("devsync.link_copied"))}
                  data-testid="sync-copy-link"
                >
                  {t("devsync.copy_link")}
                </button>
              )}
            </div>
          </div>
        )}
      </Group>
    </Sheet>
  );
}

export interface JoinPreview {
  code: string;
  /** null: still looking */
  peek: SpacePeek | null;
}

/**
 * The look before joining: what the library holds, what this device holds, and what joining does. One primary
 * action (join, keeping both sides' nights); using only the library's nights is a second, two-tap action. A code that
 * opens nothing, a server that does not answer and a replaced code each say so instead of joining blindly.
 */
export function JoinPreviewSheet({
  preview,
  localNights,
  switching,
  busy,
  onClose,
  onJoin,
  onRetry,
}: {
  preview: JoinPreview | null;
  localNights: number;
  /** this device is in another library now */
  switching: boolean;
  busy: boolean;
  onClose: () => void;
  onJoin: (replace: boolean) => void;
  onRetry: () => void;
}) {
  const t = useT();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  const p = preview?.peek ?? null;
  const found = !!p && p.reachable && p.records > 0;
  const state = !p
    ? "checking"
    : found
      ? "found"
      : p.replaced
        ? "replaced"
        : p.reachable
          ? "empty"
          : "unreachable";
  const names = p?.devices.map((d) => d.name).filter(Boolean) ?? [];
  const mine = localNights - (p?.shared ?? 0);
  const primary =
    state === "found" ? (
      <button
        type="button"
        className="btn btn-primary w-full"
        disabled={busy}
        onClick={() => onJoin(false)}
        data-testid="sync-join-confirm"
      >
        {t(localNights > 0 ? "devsync.preview_merge" : "devsync.preview_join")}
      </button>
    ) : state === "unreachable" ? (
      <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={onRetry}>
        {t("devsync.preview_retry")}
      </button>
    ) : undefined;
  return (
    <Sheet
      open={!!preview}
      onClose={onClose}
      title={t("devsync.preview_title")}
      testId="sync-join-preview"
      footer={primary}
      initialFocus="title"
    >
      <div data-testid="sync-preview-state" data-state={state}>
        {state === "checking" && (
          <Group>
            <Row label={t("devsync.preview_checking")} busy />
          </Group>
        )}
        {state === "found" && p && (
          <>
            <Group
              footer={
                <>
                  {switching && <>{t("devsync.preview_switch")} </>}
                  {t(localNights > 0 ? "devsync.preview_merge_foot" : "devsync.preview_join_foot")}
                </>
              }
            >
              <Row
                label={t("devsync.preview_library")}
                sub={
                  <span data-testid="sync-preview-library">
                    {plural("devsync.nights", p.nights)} ·{" "}
                    {plural("devsync.linked_devices", p.devices.length)}
                    {names.length > 0 && (
                      <>
                        <br />
                        {names.join(", ")}
                      </>
                    )}
                  </span>
                }
              />
              <Row
                label={t("devsync.preview_here")}
                sub={
                  <span data-testid="sync-preview-here">
                    {plural("devsync.nights", localNights)}
                    {p.shared > 0 && <> · {plural("devsync.preview_shared", p.shared)}</>}
                  </span>
                }
              />
            </Group>
            {mine > 0 && (
              <Group>
                <ActionRow
                  destructive
                  disabled={busy}
                  label={
                    armed ? plural("devsync.preview_replace_confirm", mine) : t("devsync.preview_replace")
                  }
                  onClick={() => {
                    if (!armed) return setArmed(true);
                    setArmed(false);
                    onJoin(true);
                  }}
                  id="sync-join-replace"
                />
              </Group>
            )}
          </>
        )}
        {state === "empty" && (
          <Group footer={t("devsync.preview_empty_sub")}>
            <Row label={t("devsync.preview_empty")} />
            <ActionRow
              label={t("devsync.preview_empty_join")}
              disabled={busy}
              onClick={() => onJoin(false)}
              id="sync-join-empty"
            />
          </Group>
        )}
        {state === "unreachable" && (
          <Group footer={t("devsync.preview_unreachable_sub")}>
            <Row label={t("devsync.preview_unreachable")} />
          </Group>
        )}
        {state === "replaced" && (
          <Group footer={t("devsync.preview_replaced_sub")}>
            <Row label={t("devsync.preview_replaced")} />
          </Group>
        )}
      </div>
    </Sheet>
  );
}

/**
 * One device of the list. This device: its name. Another: remove it, which changes the sync code (the only way to
 * shut a device out of a library that one code opens); the devices that stay follow by themselves.
 */
export function DeviceSheet({
  device,
  seenMs,
  busy,
  onClose,
  onRename,
  onRemove,
}: {
  device: SpaceDevice | null;
  seenMs: number;
  busy: boolean;
  onClose: () => void;
  onRename: (name: string) => void;
  onRemove: (id: string) => void;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [armed, setArmed] = useState(false);
  // the field starts from the device's name when the sheet opens for a device, and never again while it is open:
  // the list hands a fresh object on every render of Settings (a sync report, going offline), and resetting on
  // each one took the name back from under the DJ's typing and left Save disabled
  const openFor = device ? `${device.id}:${device.self}` : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: per device opened, not per object
  useEffect(() => {
    if (device?.self) setName(deviceName() || device.name);
    setArmed(false);
  }, [openFor]);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <Sheet
      open={!!device}
      onClose={onClose}
      title={device?.name || t("devsync.device_title")}
      trailing={t("settings.done")}
      testId="sync-device-sheet"
      initialFocus="title"
    >
      {device && (
        <>
          <Group footer={device.self ? t("devsync.device_self_foot") : undefined}>
            {device.self && (
              <FieldRow
                label={t("devsync.device_name")}
                sub={t("devsync.device_name_sub")}
                id="sync-device-name"
              >
                <input
                  id="sync-device-name"
                  className="field field-value min-w-0 flex-1"
                  value={name}
                  maxLength={DEVICE_NAME_MAX}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onRename(name);
                  }}
                  autoComplete="off"
                  data-testid="sync-device-name"
                />
                <button
                  type="button"
                  className="btn-plain -mr-2 min-h-11"
                  disabled={busy || name.trim() === device.name}
                  onClick={() => onRename(name)}
                  data-testid="sync-device-save"
                >
                  {t("devsync.device_save")}
                </button>
              </FieldRow>
            )}
            <Row
              tile={<DeviceTile platform={device.platform} />}
              label={t("devsync.device_kind")}
              value={t(
                device.platform.startsWith("app-") ? "devsync.device_kind_app" : "devsync.device_kind_web",
              )}
            />
            <Row label={t("devsync.device_last")} value={seenMs ? when(seenMs) : t("devsync.device_never")} />
          </Group>
          {!device.self && (
            <Group footer={t("devsync.device_remove_foot")}>
              <ActionRow
                destructive
                busy={busy}
                label={armed ? t("devsync.device_remove_confirm") : t("devsync.device_remove")}
                onClick={() => {
                  if (!armed) return setArmed(true);
                  setArmed(false);
                  onRemove(device.id);
                }}
                id="sync-device-remove"
              />
            </Group>
          )}
        </>
      )}
    </Sheet>
  );
}
