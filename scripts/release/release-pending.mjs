#!/usr/bin/env node
// Releases a version that App Review approved and that waits for the developer (Pending Developer Release), the
// same as pressing "Release This Version" in App Store Connect. Used by the Submit workflow (release_pending) when
// the owner has asked for it; a newer version can then be submitted.
//
//   node scripts/release/release-pending.mjs [--platforms IOS,MAC_OS] [--app-id 123] [--dry-run]
//
// Apple's API: GET /v1/apps/{id}/appStoreVersions?filter[platform]=…; POST /v1/appStoreVersionReleaseRequests.
// Only Pending Developer Release is touched; nothing else is changed.
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createClient, loadKey } from "./asc.mjs";
import { readRelease } from "./version.mjs";

const stateOf = (v) => v?.attributes?.appVersionState ?? v?.attributes?.appStoreState ?? "";

export async function releasePending({ client, appId, platforms, dryRun = false, log = console.log }) {
  const released = [];
  for (const platform of platforms) {
    const versions = await client.all(
      `/v1/apps/${appId}/appStoreVersions?filter[platform]=${platform}&fields[appStoreVersions]=versionString,appVersionState,appStoreState&limit=50`,
    );
    const pending = versions.filter((v) => stateOf(v) === "PENDING_DEVELOPER_RELEASE");
    if (!pending.length) {
      log(`${platform}: nothing waits for release`);
      continue;
    }
    for (const v of pending) {
      const name = `${platform} ${v.attributes?.versionString}`;
      if (dryRun) {
        log(`${name}: would release (dry run)`);
        continue;
      }
      await client.post("/v1/appStoreVersionReleaseRequests", {
        data: {
          type: "appStoreVersionReleaseRequests",
          relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: v.id } } },
        },
      });
      log(`${name}: released`);
      released.push(name);
    }
  }
  return released;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      "app-id": { type: "string", default: process.env.APPLE_APP_ID || "" },
      platforms: { type: "string", default: "IOS,MAC_OS" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  try {
    await releasePending({
      client: createClient(loadKey()),
      appId: values["app-id"] || readRelease().appStoreId,
      platforms: values.platforms
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      dryRun: values["dry-run"],
    });
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
