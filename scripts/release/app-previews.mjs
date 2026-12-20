#!/usr/bin/env node
// App previews to App Store Connect, with the team API key, robustly (replaces fastlane deliver's preview upload).
//
//   node scripts/release/app-previews.mjs --platform IOS|MAC_OS [--version 1.1.3] [--dir apps/desktop/fastlane]
//                                         [--dry-run] [--timeout 1800]
//
// Why not fastlane (2.241.2, deliver/sync_app_previews.rb + spaceship app_preview.rb): it deletes the live previews
// first, then uploads; when the `uploaded: true` commit gets a 5xx it re-fetches and re-raises unless the asset is
// already COMPLETE (it never is that early); its poll waits only for `videoUrl`, never reads assetDeliveryState (a
// FAILED video polls forever) and then PATCHes the poster frame, which Apple refuses with 409 "Asset Not in Complete
// state" while processing still runs. 1.1.2's previews ended so after App Store Connect 500s.
//
// Here, per locale and preview type (Apple: https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications):
//   1. the file is checked with ffprobe first (15–30 s, H.264 ≤ High 4.0 or ProRes, ≤ 30 fps, the type's exact
//      size, stereo AAC/PCM 44.1/48 kHz, < 500 MB); a bad file stops the run before anything changes;
//   2. a preview with the same MD5 that is COMPLETE is left alone (idempotent re-runs);
//   3. else reserve → PUT the parts → commit `uploaded: true` (5xx retried with backoff; a 409 after a lost
//      response counts as done) → poll assetDeliveryState with backoff until COMPLETE; FAILED (or stuck in
//      AWAITING_UPLOAD) → delete it and upload once more; a second failure fails the run;
//   4. only then the poster frame is set (409 "not in complete state" retried) and the set's OLD previews deleted,
//      so the live listing never loses a preview to a failed upload.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, loadKey } from "./asc.mjs";

/** Apple's accepted sizes per preview type (portrait and landscape) */
export const SIZES = {
  IPHONE_67: [
    [886, 1920],
    [1920, 886],
  ],
  IPHONE_65: [
    [886, 1920],
    [1920, 886],
  ],
  IPAD_PRO_3GEN_129: [
    [1200, 1600],
    [1600, 1200],
  ],
  DESKTOP: [[1920, 1080]],
};
/** version states in which previews can be changed (a version in review is locked: reject it from review first) */
export const EDITABLE = [
  "PREPARE_FOR_SUBMISSION",
  "DEVELOPER_REJECTED",
  "REJECTED",
  "METADATA_REJECTED",
  "INVALID_BINARY",
];
export const FRAME = "00:00:05:00";

/** the preview type a file name names (fastlane's convention: IPHONE_67_tdj.mp4) */
export function typeOf(name) {
  return Object.keys(SIZES).find((t) => name.startsWith(`${t}_`)) ?? null;
}

/** parse `ffprobe -show_streams -show_format -of json` */
export function parseProbe(json) {
  const j = typeof json === "string" ? JSON.parse(json) : json;
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.filter((s) => s.codec_type === "audio");
  const rate = (r) => {
    const [n, d] = String(r ?? "0/1")
      .split("/")
      .map(Number);
    return d ? n / d : n;
  };
  return {
    width: Number(v?.width ?? 0),
    height: Number(v?.height ?? 0),
    fps: Math.max(rate(v?.r_frame_rate), rate(v?.avg_frame_rate)),
    vcodec: v?.codec_name ?? null,
    profile: v?.profile ?? "",
    level: Number(v?.level ?? 0),
    duration: Number(j.format?.duration ?? v?.duration ?? 0),
    size: Number(j.format?.size ?? 0),
    audio: a.map((s) => ({ codec: s.codec_name, channels: Number(s.channels), rate: Number(s.sample_rate) })),
  };
}

/** Apple's rules for one file of one type; [] when it passes */
export function problems(p, type) {
  const out = [];
  const sizes = SIZES[type];
  if (!sizes) return [`unknown preview type ${type}`];
  if (!sizes.some(([w, h]) => p.width === w && p.height === h))
    out.push(`size ${p.width}x${p.height} (takes ${sizes.map((s) => s.join("x")).join(" or ")})`);
  if (!(p.duration >= 15 && p.duration <= 30)) out.push(`length ${p.duration.toFixed(2)} s (15–30 s)`);
  if (p.fps > 30.01) out.push(`${p.fps.toFixed(2)} fps (30 max)`);
  if (p.vcodec === "h264") {
    if (!/^(Constrained Baseline|Baseline|Main|High)$/.test(p.profile))
      out.push(`H.264 profile ${p.profile}`);
    if (p.level > 40) out.push(`H.264 level ${p.level / 10} (4.0 max)`);
  } else if (p.vcodec !== "prores") out.push(`codec ${p.vcodec} (H.264 or ProRes 422 HQ)`);
  const stereo =
    (p.audio.length === 1 && p.audio[0].channels === 2) ||
    (p.audio.length === 2 && p.audio.every((x) => x.channels === 1));
  const codecs = p.vcodec === "prores" ? /^(aac|pcm_s(16|24|32)[lb]e)$/ : /^aac$/;
  if (!stereo || !p.audio.every((x) => codecs.test(x.codec) && [44100, 48000].includes(x.rate)))
    out.push(
      `audio ${p.audio.map((x) => `${x.codec} ${x.channels}ch ${x.rate}Hz`).join(" + ") || "none"} (stereo AAC 44.1/48 kHz)`,
    );
  if (p.size > 500 * 1024 * 1024) out.push(`file ${(p.size / 1048576).toFixed(0)} MB (500 MB max)`);
  return out;
}

export function ffprobe(path) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path], {
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`ffprobe ${path}: ${r.stderr || r.error?.message}`);
  return parseProbe(r.stdout);
}

/** <dir>/<locale>/<TYPE>_*.{mp4,mov,m4v} → [{ locale, type, path, name }] (at most 3 per locale and type) */
export function discover(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const locale of readdirSync(dir).sort()) {
    const d = join(dir, locale);
    if (!statSync(d).isDirectory()) continue;
    const per = {};
    for (const name of readdirSync(d).sort()) {
      if (!/\.(mp4|mov|m4v)$/i.test(name)) continue;
      const type = typeOf(name);
      if (!type) continue;
      per[type] = (per[type] ?? 0) + 1;
      if (per[type] <= 3) out.push({ locale, type, path: join(d, name), name });
    }
  }
  return out;
}

/** backoff delays, ms: base·2^i capped at max */
export function backoff(i, { base = 5000, max = 60000 } = {}) {
  return Math.min(max, base * 2 ** i);
}

const transient = (e) => e?.status === 0 || e?.status === 429 || (e?.status >= 500 && e?.status < 600);

/** run `fn`, retrying transient (5xx / 429 / network) errors up to `tries` times with backoff */
export async function retry(
  fn,
  { tries = 5, sleep, isRetryable = transient, log = () => {}, what = "" } = {},
) {
  for (let i = 0; ; i++) {
    try {
      return await fn(i);
    } catch (e) {
      if (i + 1 >= tries || !isRetryable(e)) throw e;
      const ms = backoff(i);
      log(`  ${what}: ${e.message}; again in ${ms / 1000} s`);
      await sleep(ms);
    }
  }
}

/**
 * The uploader. `api` is asc.mjs's client (get/post/patch/del); `put(url, init)` sends an upload part.
 */
export function previewUploader({
  api,
  put = globalThis.fetch,
  sleep,
  log = console.log,
  now = Date.now,
  read = readFileSync,
}) {
  const state = (p) => p?.attributes?.assetDeliveryState?.state ?? null;
  const errorsOf = (p) =>
    (p?.attributes?.assetDeliveryState?.errors ?? [])
      .map((e) => `${e.code}: ${e.description ?? ""}`)
      .join("; ");

  async function waitComplete(id, name, timeoutMs) {
    const start = now();
    for (let i = 0; ; i++) {
      const res = await retry(() => api.get(`/v1/appPreviews/${id}`), { sleep, log, what: `${name} status` });
      const s = state(res?.data);
      if (s === "COMPLETE") return res.data;
      if (s === "FAILED")
        return { failed: `processing FAILED${errorsOf(res.data) ? ` (${errorsOf(res.data)})` : ""}` };
      if (now() - start > timeoutMs) return { failed: `still ${s} after ${Math.round(timeoutMs / 1000)} s` };
      await sleep(backoff(i, { base: 10000, max: 60000 }));
    }
  }

  async function uploadOnce(setId, file, md5, buf, timeoutMs) {
    const res = await retry(
      () =>
        api.post("/v1/appPreviews", {
          data: {
            type: "appPreviews",
            attributes: { fileName: file.name, fileSize: buf.length, previewFrameTimeCode: FRAME },
            relationships: { appPreviewSet: { data: { type: "appPreviewSets", id: setId } } },
          },
        }),
      { sleep, log, what: `${file.name} reserve` },
    );
    const id = res.data.id;
    for (const op of res.data.attributes?.uploadOperations ?? []) {
      const headers = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]));
      const body = buf.subarray(op.offset ?? 0, (op.offset ?? 0) + (op.length ?? buf.length));
      await retry(
        async () => {
          const r = await put(op.url, { method: op.method ?? "PUT", headers, body });
          if (!r.ok)
            throw Object.assign(new Error(`part at ${op.offset} → HTTP ${r.status}`), { status: r.status });
        },
        { sleep, log, what: `${file.name} part` },
      );
    }
    // the commit: a 5xx may have gone through; a retry then answers 409, which means it is committed
    await retry(
      async (i) => {
        try {
          await api.patch(`/v1/appPreviews/${id}`, {
            data: { type: "appPreviews", id, attributes: { uploaded: true, sourceFileChecksum: md5 } },
          });
        } catch (e) {
          if (i > 0 && e.status === 409) return;
          throw e;
        }
      },
      { sleep, log, what: `${file.name} commit` },
    );
    log(`  uploaded ${file.name}, waiting for processing`);
    const done = await waitComplete(id, file.name, timeoutMs);
    return done.failed ? { id, failed: done.failed } : { id, preview: done };
  }

  async function setFrame(id, name) {
    await retry(
      () =>
        api.patch(`/v1/appPreviews/${id}`, {
          data: { type: "appPreviews", id, attributes: { previewFrameTimeCode: FRAME } },
        }),
      { sleep, log, what: `${name} poster frame`, isRetryable: (e) => transient(e) || e?.status === 409 },
    );
  }

  /** make the set show `file` (its old previews go only once the new one is COMPLETE) */
  async function sync({ setId, existing, file, timeoutMs = 1_800_000 }) {
    const buf = read(file.path);
    const md5 = createHash("md5").update(buf).digest("hex");
    const same = existing.find((p) => p.attributes?.sourceFileChecksum === md5 && state(p) === "COMPLETE");
    if (same && existing.length === 1) {
      log(`  ${file.locale} ${file.type}: up to date`);
      return "unchanged";
    }
    let r = same ? { id: same.id, preview: same } : await uploadOnce(setId, file, md5, buf, timeoutMs);
    if (r.failed) {
      log(`  ${file.name}: ${r.failed}; deleting it and uploading once more`);
      await retry(() => api.del(`/v1/appPreviews/${r.id}`), {
        sleep,
        log,
        what: `${file.name} delete`,
      }).catch(() => {});
      r = await uploadOnce(setId, file, md5, buf, timeoutMs);
      if (r.failed)
        throw new Error(`${file.locale} ${file.name}: ${r.failed} (twice); the old previews are kept`);
    }
    await setFrame(r.id, file.name);
    for (const old of existing)
      if (old.id !== r.id)
        await retry(() => api.del(`/v1/appPreviews/${old.id}`), {
          sleep,
          log,
          what: `old preview ${old.id}`,
        });
    log(`  ${file.locale} ${file.type}: ${file.name} is live`);
    return "replaced";
  }

  return { sync, waitComplete };
}

/** the version to change: by version string, else the editable one; refuses a version that is not editable */
export function pickVersion(versions, wanted) {
  const v = wanted
    ? versions.find((x) => x.attributes?.versionString === wanted)
    : versions.find((x) => EDITABLE.includes(x.attributes?.appStoreState ?? x.attributes?.appVersionState));
  if (!v) throw new Error(wanted ? `no App Store version ${wanted}` : "no editable App Store version");
  const s = v.attributes?.appStoreState ?? v.attributes?.appVersionState;
  if (!EDITABLE.includes(s))
    throw new Error(
      `version ${v.attributes?.versionString} is ${s}: previews can be changed only in ${EDITABLE.join(", ")} (a version in review is locked; remove it from review or wait for the next version)`,
    );
  return v;
}

async function main(argv) {
  const arg = (k, d) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : d;
  };
  const platform = arg("platform", "IOS");
  const root = resolve(arg("dir", fileURLToPath(new URL("../../apps/desktop/fastlane", import.meta.url))));
  const dir = join(root, platform === "MAC_OS" ? "app_previews_mac" : "app_previews");
  const dry = argv.includes("--dry-run");
  const timeoutMs = Number(arg("timeout", "1800")) * 1000;
  const files = discover(dir);
  if (!files.length) return console.log(`no app previews under ${dir}`);
  // 1. every file meets Apple's spec before anything changes
  let bad = 0;
  for (const f of files) {
    const p = problems(ffprobe(f.path), f.type);
    console.log(
      `${f.locale}/${f.name}: ${p.length ? `NOT ACCEPTED: ${p.join(", ")}` : "meets Apple's spec"}`,
    );
    bad += p.length ? 1 : 0;
  }
  if (bad) throw new Error(`${bad} preview(s) do not meet Apple's spec; nothing uploaded`);
  if (dry) return;
  const api = createClient(loadKey());
  const bundle = process.env.TDJ_APP_BUNDLE_ID || "com.ariomoniri.tdj";
  const app = (await api.get(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundle)}`)).data?.[0];
  if (!app) throw new Error(`no app ${bundle}`);
  const versions = await api.all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=${platform}&limit=50`);
  const version = pickVersion(versions, arg("version", process.env.APP_VERSION || ""));
  const locs = await api.all(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`);
  const up = previewUploader({ api, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
  for (const f of files) {
    const loc = locs.find((l) => l.attributes?.locale === f.locale);
    if (!loc) {
      console.log(`${f.locale}: no such localization on ${version.attributes.versionString}; skipped`);
      continue;
    }
    const sets = await api.all(`/v1/appStoreVersionLocalizations/${loc.id}/appPreviewSets?limit=50`);
    let set = sets.find((s) => s.attributes?.previewType === f.type);
    if (!set)
      set = (
        await api.post("/v1/appPreviewSets", {
          data: {
            type: "appPreviewSets",
            attributes: { previewType: f.type },
            relationships: {
              appStoreVersionLocalization: { data: { type: "appStoreVersionLocalizations", id: loc.id } },
            },
          },
        })
      ).data;
    const existing = await api.all(`/v1/appPreviewSets/${set.id}/appPreviews?limit=50`);
    await up.sync({ setId: set.id, existing, file: f, timeoutMs });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
