#!/usr/bin/env node
/**
 * The Homebrew cask of the notarised DMG, served from this repository as a tap (Casks/t-dj.rb):
 *   brew tap ariomoniri/tdj https://github.com/ArioMoniri/TDJ
 *   brew install --cask ariomoniri/tdj/t-dj
 * The cask pins one release: its version and the SHA-256 of `T-DJ-<version>-macOS.dmg`. The hash exists only after
 * the build, so the file is written after a release is published and committed then (docs/RELEASING.md):
 *   pnpm release:cask                       # this version, hash from the published release's SHA256SUMS
 *   node scripts/release/cask.mjs --version 1.2.0 --sums out/SHA256SUMS [--out file]   # mac-build.sh, offline
 *   node scripts/release/cask.mjs --check   # the committed cask is what this script writes, and its macOS floor
 *                                           # is the app's (tauri.conf.json bundle.macOS.minimumSystemVersion)
 * The whole file is generated (never patched), so the DSL lives in one place: `renderCask`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isVersion, ROOT, readRelease } from "./version.mjs";

export const CASK_FILE = "Casks/t-dj.rb";
export const TAURI_CONF = "apps/desktop/src-tauri/tauri.conf.json";
/** The cask token: the app's name lower-cased, as Homebrew's token rules ask ("T-DJ" → "t-dj"). */
export const CASK_TOKEN = "t-dj";
export const dmgName = (version) => `T-DJ-${version}-macOS.dmg`;

/** macOS major → the symbol Homebrew's `depends_on macos:` takes. */
export const MACOS_SYMBOLS = {
  11: "big_sur",
  12: "monterey",
  13: "ventura",
  14: "sonoma",
  15: "sequoia",
  26: "tahoe",
};

/** "13.0" → "ventura". Homebrew compares major releases only. */
export function macosSymbol(minimumSystemVersion) {
  const major = Number(String(minimumSystemVersion).split(".")[0]);
  const sym = MACOS_SYMBOLS[major];
  if (!sym) throw new Error(`no Homebrew name for macOS ${minimumSystemVersion}`);
  return sym;
}

/** The DMG's minimum macOS, as the bundle declares it (LSMinimumSystemVersion). */
export function minimumMacos(root = ROOT) {
  const conf = JSON.parse(readFileSync(join(root, TAURI_CONF), "utf8"));
  const v = conf.bundle?.macOS?.minimumSystemVersion;
  if (!/^\d+\.\d+(\.\d+)?$/.test(String(v))) throw new Error(`${TAURI_CONF}: no macOS minimumSystemVersion`);
  return String(v);
}

/** The hash of `file` in a `shasum -a 256` listing ("<hex>  <name>" per line). */
export function shaFromSums(text, file) {
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m && m[2] === file) return m[1];
  }
  throw new Error(`SHA256SUMS has no line for ${file}`);
}

/**
 * The cask. `depends_on macos: :ventura` is a minimum (Homebrew's cask DSL parses a bare symbol with ">="),
 * `auto_updates true` because the app updates itself (Tauri updater, it asks first), `livecheck` reads the
 * repository's latest GitHub release, and `zap` lists what the app writes under ~/Library for the bundle ID.
 * Keychain items (the DJ's keys) are not files: `brew uninstall --zap` leaves them, as the caveat-free cask says
 * nothing it cannot do.
 */
export function renderCask({ version, sha256, repo = "ArioMoniri/TDJ", bundleId, macos }) {
  if (!isVersion(version)) throw new Error(`not a version: ${version}`);
  if (!/^[0-9a-f]{64}$/.test(String(sha256))) throw new Error(`not a SHA-256: ${sha256}`);
  if (!/^[A-Za-z0-9.-]+$/.test(String(bundleId))) throw new Error(`not a bundle ID: ${bundleId}`);
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error(`not a repository: ${repo}`);
  const zap = [
    `~/Library/Application Support/${bundleId}`,
    `~/Library/Caches/${bundleId}`,
    `~/Library/HTTPStorages/${bundleId}`,
    `~/Library/Logs/${bundleId}`,
    `~/Library/Preferences/${bundleId}.plist`,
    `~/Library/Saved Application State/${bundleId}.savedState`,
    `~/Library/WebKit/${bundleId}`,
  ];
  return `# Written by scripts/release/cask.mjs after a release is published (docs/RELEASING.md): do not edit by hand.
cask "${CASK_TOKEN}" do
  version "${version}"
  sha256 "${sha256}"

  url "https://github.com/${repo}/releases/download/v#{version}/T-DJ-#{version}-macOS.dmg"
  name "T-DJ"
  desc "Compose and play tango milongas: tandas, cortinas and the shape of the night"
  homepage "https://github.com/${repo}"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on macos: :${macosSymbol(macos)}

  app "T-DJ.app"

  zap trash: [
${zap.map((p) => `    "${p}",`).join("\n")}
  ]
end
`;
}

/** What the committed cask pins: its version, hash and macOS floor (read back for --check and the tests). */
export function readCask(text) {
  return {
    token: /^cask "([^"]+)" do$/m.exec(text)?.[1] ?? null,
    version: /^ {2}version "([^"]+)"$/m.exec(text)?.[1] ?? null,
    sha256: /^ {2}sha256 "([0-9a-f]{64})"$/m.exec(text)?.[1] ?? null,
    macos: /^ {2}depends_on macos: :(\w+)$/m.exec(text)?.[1] ?? null,
  };
}

/** [] when the committed cask is exactly what this script writes for its own version and hash, on the app's floor. */
export function checkCask(root = ROOT) {
  const problems = [];
  let text;
  try {
    text = readFileSync(join(root, CASK_FILE), "utf8");
  } catch {
    return [`${CASK_FILE} is missing: pnpm release:cask`];
  }
  const c = readCask(text);
  const r = readRelease(root);
  const want = macosSymbol(minimumMacos(root));
  if (c.token !== CASK_TOKEN) problems.push(`${CASK_FILE}: token ${c.token}, expected ${CASK_TOKEN}`);
  if (c.macos !== want)
    problems.push(`${CASK_FILE}: depends_on macos :${c.macos}, but ${TAURI_CONF} needs :${want}`);
  if (!c.version || !c.sha256) problems.push(`${CASK_FILE}: no version or sha256`);
  else if (
    text !==
    renderCask({
      version: c.version,
      sha256: c.sha256,
      repo: r.repo,
      bundleId: r.bundleId,
      macos: minimumMacos(root),
    })
  )
    problems.push(`${CASK_FILE} was edited by hand: pnpm release:cask writes it`);
  return problems;
}

async function publishedSums(repo, version) {
  const url = `https://github.com/${repo}/releases/download/v${version}/SHA256SUMS`;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status} (is v${version} published?)`);
  return res.text();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({
    options: {
      version: { type: "string" },
      sums: { type: "string" },
      sha256: { type: "string" },
      out: { type: "string" },
      check: { type: "boolean", default: false },
    },
  });
  if (values.check) {
    const problems = checkCask();
    if (problems.length) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    const c = readCask(readFileSync(join(ROOT, CASK_FILE), "utf8"));
    console.log(`${CASK_FILE}: T-DJ ${c.version}, macOS :${c.macos} or later`);
  } else {
    const r = readRelease();
    const version = values.version ?? r.version;
    const sha256 =
      values.sha256 ??
      shaFromSums(
        values.sums ? readFileSync(values.sums, "utf8") : await publishedSums(r.repo, version),
        dmgName(version),
      );
    const out = values.out ?? join(ROOT, CASK_FILE);
    writeFileSync(
      out,
      renderCask({ version, sha256, repo: r.repo, bundleId: r.bundleId, macos: minimumMacos() }),
    );
    console.log(`${out}: T-DJ ${version} ${sha256}`);
  }
}
