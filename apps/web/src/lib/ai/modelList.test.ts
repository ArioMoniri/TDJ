import { describe, expect, it } from "vitest";
import {
  chosenModel,
  defaultFrom,
  fetchModels,
  listRequest,
  parseModels,
  readCache,
  writeCache,
} from "./modelList";
import { DEFAULT_MODEL } from "./models";
import { keyOf } from "./settings";

// fixtures in each provider's documented response shape
const anthropic = {
  data: [
    {
      type: "model",
      id: "claude-haiku-5-5",
      display_name: "Claude Haiku 5.5",
      created_at: "2026-09-01T00:00:00Z",
    },
    {
      type: "model",
      id: "claude-opus-5-5",
      display_name: "Claude Opus 5.5",
      created_at: "2026-10-01T00:00:00Z",
    },
    {
      type: "model",
      id: "claude-sonnet-5-5",
      display_name: "Claude Sonnet 5.5",
      created_at: "2026-09-20T00:00:00Z",
    },
    {
      type: "model",
      id: "claude-3-haiku-20240307",
      display_name: "Claude Haiku 3",
      created_at: "2024-03-07T00:00:00Z",
    },
  ],
  has_more: false,
};
const openai = {
  object: "list",
  data: [
    { id: "gpt-5.2", object: "model", created: 1790000000, owned_by: "openai" },
    { id: "gpt-5.2-mini", object: "model", created: 1790000100, owned_by: "openai" },
    { id: "gpt-5.2-2026-08-01", object: "model", created: 1790000000, owned_by: "openai" },
    { id: "text-embedding-3-large", object: "model", created: 1705953180, owned_by: "system" },
    { id: "whisper-1", object: "model", created: 1677532384, owned_by: "openai" },
    { id: "gpt-4o-realtime-preview", object: "model", created: 1727659998, owned_by: "system" },
    { id: "tts-1", object: "model", created: 1681940951, owned_by: "openai" },
    { id: "omni-moderation-latest", object: "model", created: 1731689265, owned_by: "system" },
    { id: "dall-e-3", object: "model", created: 1698785189, owned_by: "system" },
    { id: "gpt-3.5-turbo", object: "model", created: 1677610602, owned_by: "openai" },
    { id: "gpt-6", object: "model", created: 1795000000, owned_by: "openai" },
  ],
};
const gemini = {
  models: [
    {
      name: "models/gemini-3.8-flash",
      displayName: "Gemini 3.8 Flash",
      supportedGenerationMethods: ["generateContent", "countTokens"],
    },
    {
      name: "models/gemini-4-pro-preview",
      displayName: "Gemini 4 Pro Preview",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-4-flash",
      displayName: "Gemini 4 Flash",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-4-flash-lite",
      displayName: "Gemini 4 Flash-Lite",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/text-embedding-004",
      displayName: "Text Embedding 004",
      supportedGenerationMethods: ["embedContent"],
    },
    {
      name: "models/gemini-4-flash-image",
      displayName: "Image",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-1.5-pro",
      displayName: "Gemini 1.5 Pro",
      supportedGenerationMethods: ["generateContent"],
    },
  ],
};
const openrouter = {
  data: [
    {
      id: "openai/gpt-6",
      name: "OpenAI: GPT-6",
      created: 1795000000,
      architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    },
    {
      id: "anthropic/claude-sonnet-5-5",
      name: "Anthropic: Claude Sonnet 5.5",
      created: 1790000000,
      architecture: { output_modalities: ["text"] },
    },
    {
      id: "anthropic/claude-sonnet-5",
      name: "Anthropic: Claude Sonnet 5",
      created: 1780000000,
      architecture: { output_modalities: ["text"] },
    },
    {
      id: "google/gemini-4-flash-image",
      name: "Image",
      created: 1796000000,
      architecture: { output_modalities: ["image", "text"] },
    },
  ],
};

describe("model list", () => {
  it("Anthropic: chat models newest first, legacy dropped, tags from the family", () => {
    const l = parseModels("anthropic", anthropic);
    expect(l.map((m) => m.id)).toEqual(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
    expect(l[0]!).toMatchObject({ name: "Claude Opus 5.5", date: "2026-10-01", tag: "most_capable" });
    expect(l[2]?.tag).toBe("fastest");
  });
  it("OpenAI: drops embeddings, audio, image, moderation, tts, realtime, snapshots and legacy", () => {
    const l = parseModels("openai", openai);
    expect(l.map((m) => m.id)).toEqual(["gpt-6", "gpt-5.2", "gpt-5.2-mini"]);
    expect(l[0]?.date).toBe("2026-11-18");
  });
  it("Gemini: generateContent models only, ordered by version then tier, previews after", () => {
    const l = parseModels("gemini", gemini);
    expect(l.map((m) => m.id)).toEqual([
      "gemini-4-pro-preview",
      "gemini-4-flash",
      "gemini-4-flash-lite",
      "gemini-3.8-flash",
    ]);
    expect(l[0]?.date).toBeUndefined();
  });
  it("OpenRouter: text-out models only, newest first", () => {
    expect(parseModels("openrouter", openrouter).map((m) => m.id)).toEqual([
      "openai/gpt-6",
      "anthropic/claude-sonnet-5-5",
      "anthropic/claude-sonnet-5",
    ]);
  });
  it("a malformed body is an empty list", () => {
    expect(parseModels("openai", null)).toEqual([]);
    expect(parseModels("gemini", { models: "x" })).toEqual([]);
  });
});

describe("default model", () => {
  it("the newest general model per provider, the built-in one without a list", () => {
    expect(defaultFrom("anthropic", parseModels("anthropic", anthropic))).toBe("claude-sonnet-5-5");
    expect(defaultFrom("openai", parseModels("openai", openai))).toBe("gpt-6");
    expect(defaultFrom("gemini", parseModels("gemini", gemini))).toBe("gemini-4-flash");
    expect(defaultFrom("openrouter", parseModels("openrouter", openrouter))).toBe(
      "anthropic/claude-sonnet-5-5",
    );
    expect(defaultFrom("gemini", null)).toBe(DEFAULT_MODEL.gemini);
  });
  it("the DJ's choice wins; blank or a retired default means the default", () => {
    const cache = { at: "2026-12-30T00:00:00Z", models: parseModels("anthropic", anthropic) };
    expect(chosenModel("anthropic", "claude-opus-5-5", cache)).toBe("claude-opus-5-5");
    expect(chosenModel("anthropic", "", cache)).toBe("claude-sonnet-5-5");
    expect(chosenModel("openai", "", null)).toBe(DEFAULT_MODEL.openai);
  });
  it("migration: a model saved before per-provider keys is still the provider's choice", () => {
    const s = { ai: { provider: "openai" as const, key: "sk-x", model: "gpt-5.2-mini" } };
    expect(keyOf(s, "openai").model).toBe("gpt-5.2-mini");
  });
});

describe("cache and fetch", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("keeps the list with its date, per provider", () => {
    const s = mem();
    writeCache("openai", [{ id: "gpt-6", name: "gpt-6" }], new Date("2026-12-30T10:00:00Z"), s);
    expect(readCache("openai", s)).toEqual({
      at: "2026-12-30T10:00:00.000Z",
      models: [{ id: "gpt-6", name: "gpt-6" }],
    });
    expect(readCache("gemini", s)).toBeNull();
  });
  it("sends the key the way each provider reads it", () => {
    expect(listRequest("anthropic", "k", true).init.headers).toMatchObject({
      "x-api-key": "k",
      "anthropic-version": "2023-06-01",
    });
    expect(listRequest("gemini", "k", false).init.headers).toEqual({ "x-goog-api-key": "k" });
    expect(listRequest("openrouter", "k", false).url).toBe("https://openrouter.ai/api/v1/models");
  });
  it("fetches, filters and caches; a refused key and offline are errors", async () => {
    const s = mem();
    const ok = (async () => new Response(JSON.stringify(openai))) as unknown as typeof fetch;
    const c = await fetchModels("openai", "k", {
      fetch: ok,
      store: s,
      now: new Date("2026-12-30T00:00:00Z"),
    });
    expect(c.models[0]?.id).toBe("gpt-6");
    expect(readCache("openai", s)?.at).toBe("2026-12-30T00:00:00.000Z");
    const no = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    await expect(fetchModels("openai", "k", { fetch: no, store: s })).rejects.toMatchObject({
      message: "key",
    });
    const off = (async () => {
      throw new TypeError("network");
    }) as unknown as typeof fetch;
    await expect(fetchModels("openai", "k", { fetch: off, store: s })).rejects.toMatchObject({
      message: "offline",
    });
  });
});
