"use client";
import { Bug, ClipboardCopy, MessageSquareWarning, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { hasNative, invoke, nativeInfo } from "@/lib/app/native";
import { APP } from "@/lib/app/target";
import {
  type CrashEntry,
  clearCrashes,
  importNative,
  issueUrl,
  listCrashes,
  onCrashes,
  recordCrash,
  reportText,
} from "@/lib/crash/log";
import { fmtDate, getLocale, plural, t as tx } from "@/lib/i18n";
import { COMMIT, channelOf, REPO, VERSION } from "@/lib/release";
import { toast } from "@/lib/toast";
import { Group, Row, Tile } from "./Form";

const here = () => (typeof location === "undefined" ? undefined : location.pathname);

/**
 * Catches what nothing else caught (uncaught errors, promises nobody handled) and takes in the native app's panic
 * reports from its last run (src-tauri crash.rs). Everything goes to the on-device log (lib/crash/log.ts); nothing is
 * sent. Mounted once in the root layout; the pages that cannot render record through app/error.tsx.
 */
export function CrashReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => void recordCrash("error", e.error ?? e.message, { route: here() });
    const onRejection = (e: PromiseRejectionEvent) =>
      void recordCrash("promise", e.reason, { route: here() });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    if (hasNative())
      void invoke<{ at: number; text: string }[]>("crash_list")
        .then((list) => {
          if (list.length) importNative(list);
          return list.length ? invoke("crash_clear") : undefined;
        })
        .catch(() => {});
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}

/** The report as one text: the log plus this copy's version, channel and device. */
export async function currentReport(list: CrashEntry[] = listCrashes()): Promise<string> {
  const channel = channelOf(APP, APP ? await nativeInfo() : null);
  return reportText(list, {
    version: VERSION,
    channel,
    commit: COMMIT,
    userAgent: navigator.userAgent,
    locale: getLocale(),
  });
}

export async function copyReport() {
  try {
    await navigator.clipboard.writeText(await currentReport());
    toast(tx("crash.copied"));
  } catch {
    toast(tx("crash.copy_failed"));
  }
}

/** Settings → About: what was recorded on this device, and the three things the DJ can do with it. */
export function CrashReports() {
  const [list, setList] = useState<CrashEntry[]>([]);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    const load = () => setList(listCrashes());
    load();
    return onCrashes(load);
  }, []);
  useEffect(() => {
    if (!list.length) return setIssue("");
    void currentReport(list).then((r) => setIssue(issueUrl(r, REPO)));
  }, [list]);
  const n = list.length;
  const last = list[0];
  return (
    <Group
      header={tx("crash.header")}
      footer={tx("crash.footer")}
      id="settings-crash"
      data-testid="crash-reports"
    >
      <Row
        tile={
          <Tile color={n ? "#ff3b30" : "#8e8e93"}>
            <Bug size={16} strokeWidth={2} />
          </Tile>
        }
        label={n ? plural("plural.crashes", n) : tx("crash.none")}
        sub={last ? `${fmtDate(last.at)} · ${last.message}` : tx("crash.none_sub")}
        data-testid="crash-count"
      />
      {n > 0 && (
        <>
          <Row
            tile={
              <Tile color="#0a84ff">
                <ClipboardCopy size={16} strokeWidth={2} />
              </Tile>
            }
            label={tx("crash.copy")}
            sub={tx("crash.copy_sub")}
            onClick={() => void copyReport()}
            data-testid="crash-copy"
            chevron
          />
          {issue && (
            <Row
              tile={
                <Tile color="#1c1c1e">
                  <MessageSquareWarning size={16} strokeWidth={2} />
                </Tile>
              }
              label={tx("crash.github")}
              sub={tx("crash.github_sub")}
              href={issue}
              data-testid="crash-github"
              chevron
            />
          )}
          <Row
            tile={
              <Tile color="#8e8e93">
                <Trash2 size={16} strokeWidth={2} />
              </Tile>
            }
            label={tx("crash.clear")}
            onClick={() => {
              clearCrashes();
              toast(tx("crash.cleared"));
            }}
            data-testid="crash-clear"
          />
        </>
      )}
    </Group>
  );
}
