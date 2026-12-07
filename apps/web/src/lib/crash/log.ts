/**
 * Crash reports, kept on the device. What failed (an uncaught error, a rejected promise nobody handled, a page that
 * could not render, a panic in the native app), where (the route), and in which version: the newest MAX entries in
 * localStorage. Nothing is sent anywhere: the DJ reads them under Settings → About and decides to copy the report or
 * open a GitHub issue with it. That keeps the App Store's "Data Not Collected" true (apps/desktop/fastlane/
 * app_privacy.md) and needs no account or service.
 *
 * Every text is redacted before it is stored (`redact`): keys, tokens, query strings, e-mail addresses and the
 * user's folder name never reach the log, so a copied report is safe to paste in public.
 */
export type CrashKind = "error" | "promise" | "render" | "native";

export interface CrashEntry {
  id: string;
  /** when it last happened (ms) */
  at: number;
  kind: CrashKind;
  message: string;
  stack?: string;
  /** the page it happened on (path only) */
  route?: string;
  /** how many times in a row */
  count: number;
}

export const MAX = 20;
const KEY = "tdj-crashes";
const MAX_MESSAGE = 500;
const MAX_STACK = 3000;
/** what a GitHub "new issue" address may carry before browsers and GitHub refuse it */
const MAX_URL = 7000;

const listeners = new Set<() => void>();
export function onCrashes(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Removes anything that identifies the DJ or opens an account from a text. */
export function redact(text: string): string {
  return (
    text
      // JSON Web Tokens
      .replace(/\beyJ[\w-]{6,}\.[\w-]{6,}\.[\w-]{6,}/g, "[token]")
      // "Bearer x", "Basic x"
      .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, "$1 [token]")
      // provider keys: sk-…, pk-…, AIza…, ghp_…, xi-…
      .replace(/\b(sk|pk|rk|xi)-[\w-]{12,}/g, "[key]")
      .replace(/\bAIza[\w-]{20,}/g, "[key]")
      .replace(/\bgh[pousr]_\w{20,}/g, "[key]")
      // addresses: no query, no fragment (codes and tokens travel there)
      .replace(/((?:https?|tdj|blob|file):\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1")
      // name=value pairs that are secrets by name
      .replace(
        /\b((?:access_|refresh_|id_)?token|code|secret|password|api[_-]?key|client_secret)=[^\s&"']+/gi,
        "$1=[redacted]",
      )
      // e-mail addresses
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
      // the user's folder
      .replace(/(\/(?:Users|home)\/)[^/\s:"']+/g, "$1~")
      .replace(/([A-Za-z]:\\Users\\)[^\\\s:"']+/g, "$1~")
      // anything else long and random-looking
      .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[redacted]")
  );
}

const NOISE = [
  /^ResizeObserver loop/,
  /^Script error\.?$/,
  // a navigation or a newer request ended an older one: not a failure
  /AbortError/,
  /The user aborted a request/,
  /^NEXT_(REDIRECT|NOT_FOUND)/,
];

function describe(err: unknown): { message: string; stack?: string } {
  if (err instanceof Error) {
    const name = err.name && err.name !== "Error" ? `${err.name}: ` : "";
    return { message: `${name}${err.message}`, stack: err.stack };
  }
  if (typeof err === "string") return { message: err };
  if (err && typeof err === "object") {
    const o = err as { message?: unknown; status?: unknown; name?: unknown };
    if (typeof o.message === "string") {
      const name = typeof o.name === "string" ? `${o.name}: ` : "";
      return { message: `${name}${o.message}${o.status ? ` (${String(o.status)})` : ""}` };
    }
    try {
      return { message: JSON.stringify(err) };
    } catch {
      /* falls through */
    }
  }
  return { message: String(err) };
}

function read(): CrashEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? (v as CrashEntry[]) : [];
  } catch {
    return [];
  }
}
function write(list: CrashEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* private window or full storage: the report is lost, the app carries on */
  }
  for (const fn of listeners) fn();
}

/** The newest first. */
export const listCrashes = (): CrashEntry[] => read();

export function clearCrashes() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
  for (const fn of listeners) fn();
}

const pathOnly = (route?: string) => (route ? redact(route.split(/[?#]/)[0] ?? "").slice(0, 120) : undefined);

/** Records one failure. Never throws: a logger that fails must not become the failure. */
export function recordCrash(
  kind: CrashKind,
  err: unknown,
  extra: { route?: string; stack?: string; at?: number; id?: string } = {},
): CrashEntry | null {
  try {
    const d = describe(err);
    if (NOISE.some((n) => n.test(d.message))) return null;
    const message = redact(d.message).slice(0, MAX_MESSAGE);
    const rawStack = extra.stack ?? d.stack;
    const stack = rawStack ? redact(rawStack).slice(0, MAX_STACK) : undefined;
    const at = extra.at ?? Date.now();
    const list = read();
    const last = list[0];
    if (last && !extra.id && last.kind === kind && last.message === message && last.stack === stack) {
      last.count += 1;
      last.at = at;
      write(list);
      return last;
    }
    const entry: CrashEntry = {
      id: extra.id ?? `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      at,
      kind,
      message,
      ...(stack ? { stack } : {}),
      ...(extra.route ? { route: pathOnly(extra.route) } : {}),
      count: 1,
    };
    write([entry, ...list]);
    return entry;
  } catch {
    return null;
  }
}

/** The native app's panic reports (crash.rs), each taken in once. Returns how many were new. */
export function importNative(reports: { at: number; text: string }[]): number {
  const known = new Set(read().map((c) => c.id));
  let n = 0;
  for (const r of reports) {
    const id = `native-${r.at}`;
    if (known.has(id)) continue;
    const [first, ...rest] = String(r.text).split("\n");
    if (recordCrash("native", first || "native crash", { id, at: r.at, stack: rest.join("\n") || undefined }))
      n++;
  }
  return n;
}

export interface ReportEnv {
  version: string;
  channel: string;
  commit?: string;
  userAgent?: string;
  locale?: string;
}

/** One text with everything a maintainer needs; safe to paste (already redacted). */
export function reportText(list: CrashEntry[], env: ReportEnv): string {
  const head = [
    `T-DJ ${env.version} (${env.channel})${env.commit ? ` · ${env.commit.slice(0, 7)}` : ""}`,
    env.userAgent ? `Device: ${redact(env.userAgent)}` : "",
    env.locale ? `Language: ${env.locale}` : "",
    `Reports: ${list.length}`,
  ].filter(Boolean);
  const body = list.map((c) =>
    [
      `--- ${new Date(c.at).toISOString()} · ${c.kind}${c.count > 1 ? ` · ×${c.count}` : ""}${c.route ? ` · ${c.route}` : ""}`,
      c.message,
      c.stack ?? "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [...head, "", ...body].join("\n");
}

/** A prefilled "new issue" address; the report is cut to what an address can carry (the newest come first). */
export function issueUrl(report: string, repo: string): string {
  const base = `https://github.com/${repo}/issues/new?`;
  const title = "Crash report";
  const intro = "What I was doing when it happened:\n\n\n";
  let text = report;
  for (;;) {
    const body = `${intro}\`\`\`\n${text}\n\`\`\`\n`;
    const url = `${base}${new URLSearchParams({ title, labels: "crash", body }).toString()}`;
    if (url.length <= MAX_URL || text.length < 200) return url;
    text = `${text.slice(0, Math.floor(text.length * 0.8))}\n… (cut: copy the full report from Settings → About)`;
  }
}
