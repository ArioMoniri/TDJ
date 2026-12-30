import { DEFAULT_MODEL, type KeyProvider, RETIRED_DEFAULTS } from "./models";

/**
 * 2026-12 — the model picker's list: each provider's own live list of models, read with the DJ's own key only when
 * the DJ opens or refreshes the picker (never in the background), filtered to chat models, newest first, and kept on
 * this device with the date it was read (offline shows that list). Pure functions plus one fetch; the fetch goes
 * straight to the provider (the apps: natively, with the Keychain's key, src-tauri/src/net.rs → model_target).
 */
export interface ModelInfo {
  id: string;
  name: string;
  /** release / creation date as YYYY-MM-DD, when the provider gives one */
  date?: string;
  /** a short tag only where the provider's own data says so (its family name) */
  tag?: "most_capable" | "balanced" | "fastest";
}
export interface ModelCache {
  at: string;
  models: ModelInfo[];
}

export const MODEL_LIST_URL: Record<KeyProvider, string> = {
  anthropic: "https://api.anthropic.com/v1/models?limit=1000",
  openai: "https://api.openai.com/v1/models",
  gemini: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
  openrouter: "https://openrouter.ai/api/v1/models",
};
/** the newest this many show before "All models" */
export const SHORT_LIST = 8;

const day = (d: Date) => (Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10));
const fromUnix = (n: unknown) => (typeof n === "number" && n > 0 ? day(new Date(n * 1000)) : undefined);
const fromIso = (s: unknown) => (typeof s === "string" && s ? day(new Date(s)) : undefined);

/** anything that is not a text chat model, and families each provider has retired */
const NOT_CHAT =
  /embed|whisper|tts|transcribe|dall-e|image|imagen|veo|audio|realtime|moderation|search|aqa|speech|computer-use|davinci|babbage|instruct|similarity|\blive\b|-live|lyria|robotics/i;
const LEGACY: Record<KeyProvider, RegExp> = {
  anthropic: /^claude-(?:1|2|instant)|^claude-3-(?!7)/,
  openai: /^gpt-3\.5|^gpt-4(?:-|$)|^gpt-4-turbo|^chatgpt-4o|^o1-(?:mini|preview)|codex/,
  gemini: /^gemini-(?:1\.|1-|pro$|pro-vision)|gemma|learnlm/,
  openrouter: /(?:^|\/)gpt-3\.5|(?:^|\/)claude-(?:1|2|instant)|deprecated/i,
};
const SNAPSHOT = /-\d{4}-\d{2}-\d{2}$|-\d{4}$|-\d{8}$/;

function tagOf(id: string): ModelInfo["tag"] {
  const s = id.toLowerCase();
  if (/opus|-pro\b|ultra/.test(s)) return "most_capable";
  if (/haiku|nano|lite|-mini\b/.test(s)) return "fastest";
  if (/sonnet/.test(s)) return "balanced";
  return undefined;
}

/** a version read from the id (gemini-3.8-flash → 3.8): orders Gemini, which gives no dates */
const versionOf = (id: string) => Number(/(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);
const TIER = (id: string) => (/lite/.test(id) ? 2 : /flash/.test(id) ? 1 : 0);

type Raw = Record<string, unknown>;
const arr = (j: unknown, k: string): Raw[] =>
  j && typeof j === "object" && Array.isArray((j as Raw)[k]) ? ((j as Raw)[k] as Raw[]) : [];

/** one provider's documented response → its chat models, newest first */
export function parseModels(p: KeyProvider, json: unknown): ModelInfo[] {
  let out: ModelInfo[] = [];
  if (p === "anthropic") {
    out = arr(json, "data").map((m) => ({
      id: String(m.id ?? ""),
      name: String(m.display_name ?? m.id ?? ""),
      date: fromIso(m.created_at),
    }));
  } else if (p === "openai") {
    out = arr(json, "data")
      .map((m) => ({ id: String(m.id ?? ""), name: String(m.id ?? ""), date: fromUnix(m.created) }))
      .filter((m) => /^(?:gpt-|o\d|chatgpt-)/.test(m.id) && !SNAPSHOT.test(m.id));
  } else if (p === "gemini") {
    out = arr(json, "models")
      .filter((m) => {
        const methods = m.supportedGenerationMethods;
        return Array.isArray(methods) && methods.includes("generateContent");
      })
      .map((m) => {
        const id = String(m.name ?? "").replace(/^models\//, "");
        return { id, name: String(m.displayName ?? id) };
      })
      .filter((m) => m.id.startsWith("gemini-"));
  } else {
    out = arr(json, "data")
      .filter((m) => {
        const outMod = (m.architecture as Raw | undefined)?.output_modalities;
        return !Array.isArray(outMod) || (outMod.includes("text") && outMod.length === 1);
      })
      .map((m) => ({
        id: String(m.id ?? ""),
        name: String(m.name ?? m.id ?? ""),
        date: fromUnix(m.created),
      }));
  }
  const seen = new Set<string>();
  const list = out
    .filter((m) => m.id && !NOT_CHAT.test(m.id) && !LEGACY[p].test(m.id) && !seen.has(m.id) && seen.add(m.id))
    .map((m) => {
      const tag = tagOf(p === "openrouter" ? m.id.split("/").pop() || m.id : m.id);
      return tag ? { ...m, tag } : m;
    });
  return sortModels(list);
}

/** newest first: by date where every model has one, else by version and tier (Gemini) */
export function sortModels(list: ModelInfo[]): ModelInfo[] {
  return [...list].sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (!a.date && !b.date) {
      const v = versionOf(b.id) - versionOf(a.id);
      if (v) return v;
      const t = TIER(a.id) - TIER(b.id);
      if (t) return t;
      // the stable name before its previews
      const pa = /preview|exp/.test(a.id) ? 1 : 0;
      const pb = /preview|exp/.test(b.id) ? 1 : 0;
      if (pa !== pb) return pa - pb;
    }
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * The model used when the DJ has chosen none: the provider's newest general model in the list (Anthropic and
 * OpenRouter: the newest Sonnet, the balanced one; OpenAI: the newest full gpt model; Gemini: the newest that is not
 * a lite or preview); the built-in default when there is no list.
 */
export function defaultFrom(p: KeyProvider, list: ModelInfo[] | null | undefined): string {
  const l = list ?? [];
  const pick =
    p === "anthropic"
      ? l.find((m) => /sonnet/.test(m.id))
      : p === "openrouter"
        ? l.find((m) => /^anthropic\/claude-sonnet/.test(m.id))
        : p === "openai"
          ? l.find((m) => /^gpt-\d/.test(m.id) && !/mini|nano|pro|chat/.test(m.id))
          : l.find((m) => !/lite|preview|exp/.test(m.id));
  return pick?.id ?? l[0]?.id ?? DEFAULT_MODEL[p];
}

/** the model a call uses: the DJ's choice, else the default of the cached list (a retired default counts as none) */
export function chosenModel(p: KeyProvider, model: string | undefined, cache?: ModelCache | null): string {
  const m = (model ?? "").trim();
  if (m && !RETIRED_DEFAULTS.includes(m)) return m;
  return defaultFrom(p, cache?.models);
}

// ---------------------------------------------------------------- cache (this device only)
const CACHE_KEY = (p: KeyProvider) => `tdj.models.${p}`;
type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};
export function readCache(p: KeyProvider, s: Store | null = local()): ModelCache | null {
  try {
    const j = JSON.parse(s?.getItem(CACHE_KEY(p)) ?? "null") as ModelCache | null;
    return j && typeof j.at === "string" && Array.isArray(j.models) ? j : null;
  } catch {
    return null;
  }
}
export function writeCache(p: KeyProvider, models: ModelInfo[], at = new Date(), s: Store | null = local()) {
  const c: ModelCache = { at: at.toISOString(), models };
  try {
    s?.setItem(CACHE_KEY(p), JSON.stringify(c));
  } catch {
    /* a full or private storage: the list still shows this time */
  }
  return c;
}

/** the request for a provider's list; a key mark (the apps) is replaced natively by the Keychain's key */
export function listRequest(
  p: KeyProvider,
  key: string,
  browser: boolean,
): { url: string; init: RequestInit } {
  const headers: Record<string, string> =
    p === "anthropic"
      ? {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          ...(browser ? { "anthropic-dangerous-direct-browser-access": "true" } : {}),
        }
      : p === "gemini"
        ? { "x-goog-api-key": key }
        : { authorization: `Bearer ${key}` };
  return { url: MODEL_LIST_URL[p], init: { method: "GET", headers } };
}

export class ModelListError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** read the live list, keep it on this device; throws ModelListError (the caller shows the cached list) */
export async function fetchModels(
  p: KeyProvider,
  key: string,
  o: { fetch?: typeof fetch; browser?: boolean; store?: Store | null; now?: Date } = {},
): Promise<ModelCache> {
  const { url, init } = listRequest(p, key, o.browser ?? true);
  let r: Response;
  try {
    r = await (o.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new ModelListError("offline", 0);
  }
  if (!r.ok) throw new ModelListError(r.status === 401 || r.status === 403 ? "key" : "failed", r.status);
  const models = parseModels(p, await r.json().catch(() => null));
  if (!models.length) throw new ModelListError("empty", 502);
  return writeCache(p, models, o.now ?? new Date(), o.store === undefined ? local() : o.store);
}
