import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  CASK_FILE,
  CASK_TOKEN,
  checkCask,
  dmgName,
  macosSymbol,
  minimumMacos,
  readCask,
  renderCask,
  shaFromSums,
} from "../cask.mjs";
import { macSupportLines, platformSupport, releaseNotes } from "../release-notes.mjs";
import { compareVersions, ROOT, readRelease } from "../version.mjs";

const SHA = "732530433833901d31ebd6f512da56ec94218beae8c9dc03e185d8ce121dffa5";
const SUMS = `${SHA}  T-DJ-macOS.dmg
${SHA}  T-DJ-1.1.0-macOS.dmg
${SHA}  TDJ-macOS.dmg
f7b293caaec9a921386323a2ee1fc4eeb784917620fefaa2b70f2a342aac63a2  TDJ-macOS.app.tar.gz
`;
const cask = (o = {}) =>
  renderCask({ version: "1.2.0", sha256: SHA, bundleId: "com.ariomoniri.tdj", macos: "13.0", ...o });

test("cask: the hash is the versioned DMG's line of SHA256SUMS", () => {
  assert.equal(dmgName("1.1.0"), "T-DJ-1.1.0-macOS.dmg");
  assert.equal(shaFromSums(SUMS, dmgName("1.1.0")), SHA);
  // the tarball's hash is never taken for the DMG's, and a release without the DMG is an error, not an empty cask
  assert.throws(() => shaFromSums(SUMS, dmgName("1.2.0")), /no line for T-DJ-1\.2\.0-macOS\.dmg/);
  assert.equal(shaFromSums(`${SHA} *T-DJ-1.1.0-macOS.dmg\r\n`, dmgName("1.1.0")), SHA);
});

test("cask: a release writes its version and hash, pinned to the versioned asset", () => {
  const text = cask();
  assert.deepEqual(readCask(text), { token: "t-dj", version: "1.2.0", sha256: SHA, macos: "ventura" });
  assert.match(
    text,
    /url "https:\/\/github\.com\/ArioMoniri\/TDJ\/releases\/download\/v#\{version\}\/T-DJ-#\{version\}-macOS\.dmg"/,
  );
  for (const line of [
    'name "T-DJ"',
    'homepage "https://github.com/ArioMoniri/TDJ"',
    "auto_updates true",
    "depends_on macos: :ventura",
    'app "T-DJ.app"',
    "strategy :github_latest",
    '"~/Library/Application Support/com.ariomoniri.tdj",',
    '"~/Library/WebKit/com.ariomoniri.tdj",',
  ])
    assert.ok(text.includes(`  ${line}`), line);
  // Homebrew's stanza order: version, sha256, url, name, desc, homepage, livecheck, auto_updates, depends_on, app, zap
  const at = (s) => text.indexOf(s);
  const order = [
    "version ",
    "sha256 ",
    "url ",
    "name ",
    "desc ",
    "homepage ",
    "livecheck do",
    "auto_updates",
    "depends_on",
    "app ",
    "zap ",
  ];
  assert.deepEqual(
    order.map((s) => at(`\n  ${s}`)),
    order.map((s) => at(`\n  ${s}`)).sort((a, b) => a - b),
  );
  assert.ok(order.every((s) => at(`\n  ${s}`) > 0));
});

test("cask: a fork's repository and bundle ID, and nothing that is not a version or a hash", () => {
  const text = cask({ repo: "someone/tango", bundleId: "org.example.tdj" });
  assert.match(text, /github\.com\/someone\/tango\/releases\/download/);
  assert.match(text, /~\/Library\/Caches\/org\.example\.tdj"/);
  assert.throws(() => cask({ version: "1.2" }), /not a version/);
  assert.throws(() => cask({ sha256: "abc" }), /not a SHA-256/);
  assert.throws(() => cask({ bundleId: 'x"; system("id") #' }), /not a bundle ID/);
  assert.throws(() => cask({ repo: "a/b/c" }), /not a repository/);
});

test("cask: the macOS floor is the bundle's, by Homebrew's name", () => {
  assert.equal(macosSymbol("13.0"), "ventura");
  assert.equal(macosSymbol("12.0"), "monterey");
  assert.equal(macosSymbol("26.0"), "tahoe");
  assert.throws(() => macosSymbol("10.15"), /no Homebrew name/);
  assert.match(cask({ macos: "14.0" }), /depends_on macos: :sonoma/);
});

test("cask: the committed file is generated, matches the app's minimum and never leads the version", () => {
  assert.deepEqual(checkCask(), []);
  const c = readCask(readFileSync(join(ROOT, CASK_FILE), "utf8"));
  assert.equal(c.token, CASK_TOKEN);
  assert.equal(c.macos, macosSymbol(minimumMacos()));
  // the cask follows a published release: it may be behind package.json (a version being prepared), never ahead
  assert.ok(compareVersions(c.version, readRelease().version) <= 0);
});

test("cask: the command line writes the file mac-build.sh keeps next to SHA256SUMS", () => {
  const dir = mkdtempSync(join(tmpdir(), "tdj-cask-"));
  try {
    const out = join(dir, "t-dj.rb");
    execFileSync(process.execPath, [
      join(ROOT, "scripts/release/cask.mjs"),
      "--version",
      "1.1.0",
      "--sha256",
      SHA,
      "--out",
      out,
    ]);
    assert.equal(
      readFileSync(out, "utf8"),
      renderCask({ version: "1.1.0", sha256: SHA, bundleId: readRelease().bundleId, macos: minimumMacos() }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("which Macs: the release text, the README and the docs say the bundle's minimum", () => {
  const s = platformSupport();
  assert.equal(s.macos, "macOS 13 Ventura");
  assert.equal(s.ios, "16");
  const notes = releaseNotes({ version: "1.2.0", build: "7", commit: "abc", notes: "New." });
  assert.match(notes, /Mac download \|.*Apple silicon and Intel, macOS 13 Ventura or later/);
  assert.match(notes, /iOS and iPadOS 16 or later, macOS 13 Ventura or later/);
  assert.match(notes, /\*\*Older Macs\.\*\* macOS 12 and earlier cannot run the app/);
  assert.match(notes, /brew install --cask ariomoniri\/tdj\/t-dj/);
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  assert.ok(readme.includes(`one DMG for Apple silicon and Intel`));
  assert.ok(readme.includes(`${s.macos} or later`), "README: the DMG's minimum macOS");
  assert.ok(readme.includes("**Older Macs**"), "README: the older Macs note");
  assert.ok(readme.includes("brew tap ariomoniri/tdj https://github.com/ArioMoniri/TDJ"));
  assert.ok(readme.includes(`brew install --cask ariomoniri/tdj/${CASK_TOKEN}`));
  const releasing = readFileSync(join(ROOT, "docs/RELEASING.md"), "utf8");
  assert.ok(releasing.includes("## Which Macs"));
  assert.ok(releasing.includes("pnpm release:cask"));
});

test("which Macs: a lower minimum would be said everywhere at once", () => {
  const lines = macSupportLines({
    repo: "ArioMoniri/TDJ",
    version: "2.0.0",
    support: {
      macosMajor: 12,
      macos: "macOS 12 Monterey",
      ios: "16",
      engine: { macos: "13.3", ios: "16.4" },
    },
  }).join("\n");
  assert.match(lines, /macOS 12 Monterey or later/);
  assert.match(lines, /macOS 11 and earlier cannot run the app/);
});
