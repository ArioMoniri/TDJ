"use client";
import { Check, RotateCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  defaultFrom,
  fetchModels,
  type ModelCache,
  type ModelInfo,
  ModelListError,
  readCache,
  SHORT_LIST,
} from "@/lib/ai/modelList";
import { type KeyProvider, RETIRED_DEFAULTS } from "@/lib/ai/models";
import { APP, KEYCHAIN_KEY } from "@/lib/app/target";
import { fmtDate, type MsgKey, t } from "@/lib/i18n";
import { Group, Row } from "./Form";
import { SearchField } from "./SearchField";
import { Sheet } from "./Sheet";

/**
 * 2026-12 — Settings → Model and the AI guide's Model step: a grouped row that opens a sheet (growing from the row,
 * Sheet.tsx) with the provider's own newest models, read with the DJ's key only when the DJ opens this or presses
 * Refresh. A checkmark on the chosen one; "Default" follows the newest general model of the list.
 */
async function load(p: KeyProvider, key: string): Promise<ModelCache> {
  if (APP) {
    // the apps: natively, with the Keychain's key in place of the mark (src-tauri/src/net.rs → model_target)
    const { modelFetch } = await import("@/lib/app/ai");
    return fetchModels(p, KEYCHAIN_KEY, { fetch: modelFetch as typeof fetch, browser: false });
  }
  return fetchModels(p, key, { browser: true });
}

const nameOf = (list: ModelInfo[], id: string) => list.find((m) => m.id === id)?.name ?? id;

export function ModelRow({
  provider,
  keyValue,
  model,
  onChoose,
  fetchOnMount = false,
  id = "ai-model",
}: {
  provider: KeyProvider;
  /** the DJ's key, or the Keychain mark in the apps; blank: no list to read */
  keyValue: string;
  model: string;
  onChoose: (id: string) => void;
  /** a sheet the DJ opened with a key saved reads the list once */
  fetchOnMount?: boolean;
  id?: string;
}) {
  const [cache, setCache] = useState<ModelCache | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>("");
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const hasKey = !!keyValue;
  const chosen = model && !RETIRED_DEFAULTS.includes(model) ? model : "";
  const list = cache?.models ?? [];
  const def = defaultFrom(provider, list);

  useEffect(() => {
    setCache(readCache(provider));
    setError("");
    setAll(false);
    setQ("");
  }, [provider]);

  const refresh = useCallback(async () => {
    if (!hasKey) return;
    setBusy(true);
    setError("");
    try {
      setCache(await load(provider, keyValue));
    } catch (e) {
      const why = e instanceof ModelListError ? e.message : "failed";
      setError(t(`modelPicker.error_${why === "key" || why === "offline" ? why : "failed"}` as MsgKey));
    } finally {
      setBusy(false);
    }
  }, [provider, keyValue, hasKey]);

  // a key just saved, or (fetchOnMount) the guide sheet opened with one: read once; never in the background
  const prev = useRef<string | null>(fetchOnMount ? null : `${provider}:${keyValue}`);
  useEffect(() => {
    const k = `${provider}:${keyValue}`;
    if (prev.current === k) return;
    const keyChanged = prev.current === null || !prev.current.endsWith(`:${keyValue}`);
    prev.current = k;
    if (hasKey && (fetchOnMount || keyChanged)) void refresh();
  }, [provider, keyValue, hasKey, fetchOnMount, refresh]);

  const openPicker = () => {
    setOpen(true);
    void refresh();
  };

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle) return list.filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(needle));
    return all ? list : list.slice(0, SHORT_LIST);
  }, [list, all, q]);
  const searchable = provider === "openrouter" || all || list.length > 30;
  const custom = q.trim() && !list.some((m) => m.id === q.trim()) ? q.trim() : "";

  const pick = (v: string) => {
    onChoose(v);
    setOpen(false);
  };

  return (
    <>
      <Row
        label={t("settings.model")}
        value={
          <span className="block min-w-0 [overflow-wrap:anywhere]" data-testid={`${id}-value`}>
            {chosen ? nameOf(list, chosen) : t("modelPicker.default_is", { name: nameOf(list, def) })}
          </span>
        }
        chevron
        onClick={openPicker}
        id={id}
        data-testid={id}
        tip={t("modelPicker.tip")}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t("settings.model")}
        closeX
        testId="model-picker"
      >
        <div className="flex items-center justify-between gap-2 px-4 pb-2" data-testid="model-picker-meta">
          <span className="text-footnote text-[var(--label-2)]" data-testid="model-picker-updated">
            {cache
              ? t("modelPicker.updated", { date: fmtDate(cache.at, { dateStyle: "medium" }) })
              : hasKey
                ? t("modelPicker.not_read_yet")
                : t("modelPicker.add_key_first")}
          </span>
          <button
            type="button"
            className="btn-plain inline-flex min-h-11 items-center gap-1.5 px-2"
            onClick={() => void refresh()}
            disabled={!hasKey || busy}
            data-testid="model-picker-refresh"
          >
            <RotateCw
              size={15}
              strokeWidth={2}
              aria-hidden
              className={busy ? "animate-spin motion-reduce:animate-none" : ""}
            />
            {t("modelPicker.refresh")}
          </button>
        </div>
        {error && (
          <p
            className="text-footnote px-4 pb-2 text-[var(--red)]"
            role="status"
            data-testid="model-picker-error"
          >
            {error}
            {cache ? ` ${t("modelPicker.showing_saved")}` : ""}
          </p>
        )}
        {searchable && (
          <div className="px-4 pb-2">
            <SearchField
              id="model-picker-search"
              value={q}
              onChange={setQ}
              placeholder={t("modelPicker.search")}
              label={t("modelPicker.search")}
            />
          </div>
        )}
        <Group footer={t("modelPicker.footer")}>
          <div role="radiogroup" aria-label={t("settings.model")} data-testid="model-picker-list">
            <Choice
              checked={!chosen}
              label={t("modelPicker.default")}
              sub={nameOf(list, def)}
              onPick={() => pick("")}
              testId="model-option-default"
            />
            {shown.map((m) => (
              <Choice
                key={m.id}
                checked={chosen === m.id}
                label={m.name}
                sub={[
                  m.date ? fmtDate(m.date, { dateStyle: "medium" }) : "",
                  m.tag ? t(`modelPicker.tag_${m.tag}`) : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                mono={m.name === m.id ? undefined : m.id}
                onPick={() => pick(m.id)}
                testId={`model-option-${m.id}`}
              />
            ))}
            {chosen && !list.some((m) => m.id === chosen) && !q && (
              <Choice
                checked
                label={chosen}
                sub={t("modelPicker.typed")}
                onPick={() => pick(chosen)}
                testId="model-option-chosen"
              />
            )}
            {custom && (
              <Choice
                checked={false}
                label={t("modelPicker.use_typed", { id: custom })}
                onPick={() => pick(custom)}
                testId="model-option-custom"
              />
            )}
          </div>
          {!q && list.length > SHORT_LIST && (
            <button
              type="button"
              className="cell cell-tap w-full text-left text-[var(--tint)]"
              onClick={() => setAll((v) => !v)}
              aria-expanded={all}
              data-testid="model-picker-all"
            >
              {all ? t("modelPicker.fewer") : t("modelPicker.all", { n: list.length })}
            </button>
          )}
        </Group>
      </Sheet>
    </>
  );
}

function Choice({
  checked,
  label,
  sub,
  mono,
  onPick,
  testId,
}: {
  checked: boolean;
  label: string;
  sub?: string;
  mono?: string;
  onPick: () => void;
  testId: string;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a checkmark row in a radiogroup (iOS Settings), not a radio glyph
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onPick}
      className="cell cell-tap min-h-11 w-full text-left"
      data-testid={testId}
    >
      <span className="min-w-0 flex-1">
        <span className="cell-label block truncate">{label}</span>
        {(sub || mono) && (
          <span className="text-footnote cell-sub block truncate text-[var(--label-2)]">
            {[sub, mono].filter(Boolean).join(" · ")}
          </span>
        )}
      </span>
      <span className="grid h-5 w-5 shrink-0 place-items-center">
        {checked && <Check size={18} strokeWidth={2.5} className="text-[var(--tint)]" aria-hidden />}
      </span>
    </button>
  );
}
