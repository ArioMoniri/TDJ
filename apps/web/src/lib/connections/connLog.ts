/**
 * 2026-12 (owner, 1.1.6): the Connection log. Every connector sign-in and test step (authorize opened, callback and
 * its state check, token exchange, refresh, /v1/me) with the time, host + path, status, which layer answered and the
 * provider's own error words. On this device only (localStorage, the last 50 entries); never sent anywhere. Nothing
 * secret is kept: query values, codes, tokens and Authorization are redacted before an entry is stored.
 */
export type ConnLayer = "provider" | "tdj" | "network" | "parse" | "app";
export interface ConnEntry {
  at: number;
  service: string;
  step: string;
  /** host + path, query values redacted */
  target?: string;
  status?: number;
  layer?: ConnLayer;
  ok: boolean;
  /** the provider's own error / error_description, or T-DJ's reason */
  detail?: string;
}
export const CONN_LOG_KEY = "tdj.connlog";
export const CONN_LOG_MAX = 50;
export const CONN_LOG_EVENT = "tdj:connlog";

/** host + path of an address with every query value (and any fragment or credentials) replaced by "…" */
export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw, "https://app.invalid");
    const q = [...u.searchParams.keys()].map((k) => `${k}=…`).join("&");
    const host =
      u.host === "app.invalid" ? "" : `${u.protocol === "https:" ? "" : u.protocol + "//"}${u.host}`;
    return `${host}${u.pathname}${q ? `?${q}` : ""}`;
  } catch {
    return "(address)";
  }
}

const SECRET =
  /(bearer\s+)[\w.~+/=-]+|((?:access_token|refresh_token|code|code_verifier|client_secret|token|state|key)["']?\s*[:=]\s*["']?)[^\s"'&,}]+/gi;
/** free text with bearer tokens and token/code/state/secret values removed, at most 400 characters */
export function redactText(s: string): string {
  return s
    .replace(SECRET, (_m, b, k) => `${b ?? k}…`)
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "…")
    .slice(0, 400);
}

/** the provider's own error words from a JSON body ({error, error_description} or {error:{message}}) */
export function providerWords(body: string): string {
  try {
    const j = JSON.parse(body) as { error?: unknown; error_description?: unknown; message?: unknown };
    const e = j.error;
    const parts = [
      typeof e === "string"
        ? e
        : typeof (e as { message?: unknown })?.message === "string"
          ? (e as { message: string }).message
          : "",
      typeof j.error_description === "string" ? j.error_description : "",
      typeof j.message === "string" ? j.message : "",
    ].filter(Boolean);
    return parts.join(": ");
  } catch {
    return "";
  }
}

/** the log never stands in the way of a sign-in: no window, no events, nothing thrown */
const notify = () => {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function")
      window.dispatchEvent(new Event(CONN_LOG_EVENT));
  } catch {}
};
const store = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function readConnLog(): ConnEntry[] {
  try {
    const j = JSON.parse(store()?.getItem(CONN_LOG_KEY) ?? "[]");
    return Array.isArray(j) ? (j as ConnEntry[]) : [];
  } catch {
    return [];
  }
}

export function logConn(e: Omit<ConnEntry, "at"> & { at?: number }): ConnEntry {
  const entry: ConnEntry = {
    ...e,
    at: e.at ?? Date.now(),
    ...(e.target ? { target: redactUrl(e.target) } : {}),
    ...(e.detail ? { detail: redactText(e.detail) } : {}),
  };
  const s = store();
  if (s && typeof s.setItem === "function") {
    const next = [...readConnLog(), entry].slice(-CONN_LOG_MAX);
    try {
      s.setItem(CONN_LOG_KEY, JSON.stringify(next));
    } catch {}
    notify();
  }
  return entry;
}

export function clearConnLog() {
  try {
    store()?.removeItem(CONN_LOG_KEY);
  } catch {}
  notify();
}

const LAYER: Record<ConnLayer, string> = {
  provider: "provider",
  tdj: "T-DJ (app allowlist)",
  network: "network/offline",
  parse: "parse",
  app: "app",
};
/** the log as plain text for "Copy log" */
export function formatConnLog(entries: ConnEntry[], service?: string | readonly string[]): string {
  const want = typeof service === "string" ? [service] : service;
  return entries
    .filter((e) => !want || want.includes(e.service))
    .map((e) =>
      [
        new Date(e.at).toISOString(),
        e.service,
        e.step,
        e.ok ? "ok" : "FAILED",
        e.status !== undefined ? String(e.status) : "",
        e.layer ? `layer=${LAYER[e.layer]}` : "",
        e.target ?? "",
        e.detail ? `— ${e.detail}` : "",
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join("\n");
}
