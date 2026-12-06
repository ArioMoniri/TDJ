#!/usr/bin/env node
/**
 * The GitHub Release text for one linked release: the store's "what's new" (fastlane metadata, en-US), then where
 * this same version runs (web, iPhone + iPad, Mac App Store, DMG), with the commit and build number every build
 * of the release shares. mac-build.sh writes it to the draft release; the workflow summary shows the same lines.
 *   node scripts/release/release-notes.mjs --version 1.0.0 --build 459871 --commit 0123abcd [--notes file]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CASK_TOKEN, minimumMacos, TAURI_CONF } from "./cask.mjs";
import { ROOT, readRelease } from "./version.mjs";

export const NOTES_FILE = "apps/desktop/fastlane/metadata/en-US/release_notes.txt";

const MACOS_NAMES = {
  11: "Big Sur",
  12: "Monterey",
  13: "Ventura",
  14: "Sonoma",
  15: "Sequoia",
  26: "Tahoe",
};
/**
 * Which systems this release runs on, read from what the bundles declare (tauri.conf.json), so the release text,
 * the README and the cask cannot drift from the build:
 *   - `macos`: "macOS 13 Ventura" (the DMG's and the Mac App Store build's LSMinimumSystemVersion)
 *   - `ios`: "16" (iPhone and iPad)
 * The UI needs the web engine of Safari 16.4, which is the system's own WebKit (it moves with macOS and iOS
 * updates): that is macOS 13.3 and iOS / iPadOS 16.4, said as `engine`.
 */
export function platformSupport(root = ROOT) {
  const mac = minimumMacos(root);
  const major = Number(mac.split(".")[0]);
  const conf = JSON.parse(readFileSync(join(root, TAURI_CONF), "utf8"));
  const ios = String(conf.bundle?.iOS?.minimumSystemVersion ?? "").replace(/\.0$/, "");
  return {
    macosMajor: major,
    macos: `macOS ${major}${MACOS_NAMES[major] ? ` ${MACOS_NAMES[major]}` : ""}`,
    ios,
    engine: { macos: "13.3", ios: "16.4" },
  };
}

/** The lines every release carries about Macs: which systems, both chip families, and what older Macs can do. */
export function macSupportLines({ repo, version, support }) {
  const tap = repo.toLowerCase().replace(/\/.*$/, "");
  return [
    `**Macs.** One DMG for every supported Mac: Apple silicon and Intel in the same download (a universal app), ${support.macos} or later, kept current to ${support.engine.macos} or later (free in Software Update). That is every Mac that runs Ventura: Intel Macs from about 2017 on.`,
    `**Older Macs.** macOS ${support.macosMajor - 1} and earlier cannot run the app: its screens need the system web engine of Safari 16.4, which comes with macOS ${support.engine.macos} and later (an app uses the system's engine, which is updated with macOS itself, not with Safari). On those Macs use the web app in a current Chrome or Firefox: [deploy your own](https://github.com/${repo}/blob/v${version}/docs/SELF_DEPLOY.md).`,
    `**Homebrew.** \`brew tap ${tap}/tdj https://github.com/${repo}\` then \`brew install --cask ${tap}/tdj/${CASK_TOKEN}\` installs this same DMG (the cask follows a release once it is published).`,
  ];
}

export function releaseNotes({
  version,
  build,
  commit,
  notes,
  release = readRelease(),
  support = platformSupport(),
}) {
  const store = release.appStoreLive
    ? `[App Store](${release.appStoreUrl}) (iPhone and iPad) · [Mac App Store](${release.macAppStoreUrl})`
    : release.testflightUrl
      ? `TestFlight beta: ${release.testflightUrl} (App Store review pending)`
      : "TestFlight (invited testers), App Store review pending";
  // the README's download buttons, at this release's tag (the Releases tab and the README show the same buttons)
  const badge = (file) =>
    `https://raw.githubusercontent.com/${release.repo}/v${version}/media/badges/${file}`;
  const appStore = release.appStoreUrl || `https://apps.apple.com/app/id${release.appStoreId}`;
  const macStore = release.macAppStoreUrl || `${appStore}?platform=mac`;
  const buttons = [
    [appStore, "download-on-the-app-store-black-en-us.svg", "Download on the App Store, for iPhone and iPad"],
    [macStore, "download-on-the-mac-app-store-black-en-us.svg", "Download on the Mac App Store"],
    [
      `https://github.com/${release.repo}/blob/v${version}/docs/SELF_DEPLOY.md`,
      "deploy-your-own-web-app-black.svg",
      "Deploy your own web app",
    ],
    [
      `https://github.com/${release.repo}/releases/download/v${version}/T-DJ-macOS.dmg`,
      "download-the-mac-dmg-black.svg",
      "Download the Mac app (DMG)",
    ],
  ]
    .map(([href, file, alt]) => `<a href="${href}"><img src="${badge(file)}" alt="${alt}" height="40"></a>`)
    .join("&nbsp;&nbsp;\n  ");
  return `<p align="center">
  ${buttons}
</p>

${notes.replace(/\r\n/g, "\n").trim()}

## This release everywhere

| | |
|---|---|
| Version | **${version}** (build ${build}) |
| Commit | \`${commit}\` |
| Web | ${release.webUrl || `self-hosted: [deploy your own](https://github.com/${release.repo}/blob/v${version}/docs/SELF_DEPLOY.md)`} |
| iPhone, iPad, Mac App Store | ${store}; iOS and iPadOS ${support.ios} or later, ${support.macos} or later |
| Mac download | [T-DJ-macOS.dmg](https://github.com/${release.repo}/releases/download/v${version}/T-DJ-macOS.dmg): Apple silicon and Intel, ${support.macos} or later, signed and notarised, updates itself; \`SHA256SUMS\` attached |

${macSupportLines({ repo: release.repo, version, support }).join("\n\n")}
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({
    options: {
      version: { type: "string" },
      build: { type: "string", default: "" },
      commit: { type: "string", default: "" },
      notes: { type: "string", default: NOTES_FILE },
    },
  });
  const release = readRelease();
  process.stdout.write(
    releaseNotes({
      version: values.version ?? release.version,
      build: values.build,
      commit: values.commit,
      notes: readFileSync(join(ROOT, values.notes), "utf8"),
      release,
    }),
  );
}
