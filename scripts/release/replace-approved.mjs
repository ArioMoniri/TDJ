#!/usr/bin/env node
// Replaces an approved but unreleased App Store version with a newer one, so the first public version is the new
// one. For each platform: the version that is Pending Developer Release is taken back from review (its review
// submission is cancelled, Apple then shows it as Developer Rejected), the same version record is renamed to the new
// version number, and the new build is attached. Metadata, screenshots, previews and the submission itself are the
// next steps of the Submit workflow (.github/workflows/submit-review.yml → replace_approved).
//
//   node scripts/release/replace-approved.mjs --version 1.1.0 [--build 470001] [--platforms IOS,MAC_OS]
//                                             [--app-id 123] [--dry-run]
//
// Apple's API (App Store Connect API reference):
//   GET   /v1/apps/{id}/appStoreVersions            the versions and their appVersionState
//   GET   /v1/reviewSubmissions?filter[app]=…       the submission that carries the version (appStoreVersionForReview)
//   PATCH /v1/reviewSubmissions/{id}  canceled:true "remove a submission from review"; App Store Connect Help lists
//                                                   Pending Developer Release among the states that allow it, and
//                                                   says the version becomes Developer Rejected
//   PATCH /v1/appStoreVersions/{id}   versionString the version number of an editable version
//   PATCH /v1/appStoreVersions/{id}/relationships/build
// Nothing is deleted, and a version that is on sale is never touched. --dry-run reads and prints, and changes nothing.
// If Apple refuses the cancel through the API, the run stops and names the two clicks that do it in the browser.
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createClient, loadKey } from "./asc.mjs";
import { readRelease } from "./version.mjs";

/** versions that can be edited (renamed, given a build, submitted) */
export const EDITABLE = new Set([
  "PREPARE_FOR_SUBMISSION",
  "DEVELOPER_REJECTED",
  "REJECTED",
  "METADATA_REJECTED",
  "INVALID_BINARY",
]);
/** approved or waiting, not public: these can be taken back from review */
export const RECALLABLE = new Set([
  "PENDING_DEVELOPER_RELEASE",
  "PENDING_APPLE_RELEASE",
  "WAITING_FOR_REVIEW",
  "IN_REVIEW",
  "WAITING_FOR_EXPORT_COMPLIANCE",
]);
/** public (or on its way): never touched by this script */
export const PUBLIC = new Set(["READY_FOR_DISTRIBUTION", "READY_FOR_SALE", "PROCESSING_FOR_DISTRIBUTION"]);

export const BROWSER_CANCEL =
  "App Store Connect → Apps → T-DJ → App Review (sidebar) → Submissions → the submission → Cancel Submission → Confirm " +
  "(or: the version's page → the link in the message at the top that removes the version from review). " +
  "Then run this again: it continues from Developer Rejected.";

const stateOf = (v) => v?.attributes?.appVersionState ?? v?.attributes?.appStoreState ?? "";
const isVersion = (s) => /^\d+\.\d+(\.\d+)?$/.test(String(s));

/**
 * What to do for one platform, from the versions App Store Connect holds. Pure: no request.
 * Returns { action, version?, reason? } with action one of
 *   "done"    the new version exists and is editable (nothing to cancel or rename)
 *   "rename"  an editable older version: rename it
 *   "recall"  an approved or waiting older version: cancel its submission, then rename
 *   "create"  nothing unreleased to reuse: deliver creates the new version (a public version stays as it is)
 *   "stop"    a state this script does not handle
 */
export function plan(versions, version) {
  const same = versions.find((v) => v.attributes?.versionString === version);
  if (same) {
    const s = stateOf(same);
    if (EDITABLE.has(s)) return { action: "done", version: same };
    if (RECALLABLE.has(s))
      return { action: "stop", reason: `${version} is already ${s}: nothing to replace it with` };
    return { action: "stop", reason: `${version} is ${s}` };
  }
  const recall = versions.find((v) => RECALLABLE.has(stateOf(v)));
  if (recall) return { action: "recall", version: recall };
  const editable = versions.find((v) => EDITABLE.has(stateOf(v)));
  if (editable) return { action: "rename", version: editable };
  return { action: "create" };
}

/** The review submission that carries a version: the newest one whose appStoreVersionForReview is that version. */
export async function submissionOf(client, appId, platform, versionId) {
  const path = `/v1/reviewSubmissions?filter[app]=${appId}&filter[platform]=${platform}&include=appStoreVersionForReview&fields[reviewSubmissions]=state,submittedDate,platform,appStoreVersionForReview&limit=50`;
  const list = (await client.get(path))?.data ?? [];
  return (
    list
      .filter((s) => s.relationships?.appStoreVersionForReview?.data?.id === versionId)
      .filter((s) => s.attributes?.state !== "CANCELING")
      .sort((a, b) =>
        String(b.attributes?.submittedDate ?? "").localeCompare(String(a.attributes?.submittedDate ?? "")),
      )[0] ?? null
  );
}

export async function replaceApproved({
  client,
  appId,
  version,
  build = "",
  platforms = ["IOS", "MAC_OS"],
  dryRun = false,
  timeoutMs = 10 * 60_000,
  intervalMs = 15_000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = () => Date.now(),
  log = console.log,
}) {
  if (!appId) throw new Error("no App Store app id (APPLE_APP_ID or package.json release.appStoreId)");
  if (!isVersion(version)) throw new Error(`not a version number: ${version}`);
  if (build && !/^\d+$/.test(String(build))) throw new Error(`not a build number: ${build}`);
  const say = (l) => log(dryRun ? `[dry run] ${l}` : l);
  const report = {};
  for (const platform of platforms) {
    const versions =
      (
        await client.get(
          `/v1/apps/${appId}/appStoreVersions?filter[platform]=${platform}&fields[appStoreVersions]=platform,versionString,appVersionState,appStoreState,releaseType&limit=20`,
        )
      )?.data ?? [];
    for (const v of versions) log(`${platform} ${v.attributes?.versionString}: ${stateOf(v)}`);
    if (versions.some((v) => PUBLIC.has(stateOf(v))))
      log(`${platform}: a version is public; it stays as it is`);
    const p = plan(versions, version);
    const steps = [];
    report[platform] = { action: p.action, steps };
    if (p.action === "stop") throw new Error(`${platform}: ${p.reason}`);
    if (p.action === "create") {
      say(
        `${platform}: no unreleased version to reuse; the metadata upload creates ${version} (fastlane deliver app_version:${version})`,
      );
      continue;
    }
    let target = p.version;
    if (p.action === "done")
      say(`${platform}: ${version} is already there and editable (${stateOf(target)})`);
    if (p.action === "recall") {
      const from = `${target.attributes.versionString} (${stateOf(target)})`;
      const sub = await submissionOf(client, appId, platform, target.id);
      if (!sub)
        throw new Error(
          `${platform}: ${from} has no review submission the API shows; take it back in the browser: ${BROWSER_CANCEL}`,
        );
      say(
        `${platform}: cancel review submission ${sub.id} (state ${sub.attributes?.state}) of ${from} → Developer Rejected`,
      );
      steps.push("cancel");
      if (!dryRun) {
        try {
          await client.patch(`/v1/reviewSubmissions/${sub.id}`, {
            data: { type: "reviewSubmissions", id: sub.id, attributes: { canceled: true } },
          });
        } catch (e) {
          throw new Error(
            `${platform}: App Store Connect refused to cancel the submission through the API (${e.message}). Do it in the browser: ${BROWSER_CANCEL}`,
          );
        }
        // the version leaves review asynchronously
        const until = now() + timeoutMs;
        for (;;) {
          const fresh = (
            await client.get(
              `/v1/appStoreVersions/${target.id}?fields[appStoreVersions]=versionString,appVersionState,appStoreState`,
            )
          )?.data;
          if (fresh && EDITABLE.has(stateOf(fresh))) {
            target = fresh;
            log(`${platform}: ${fresh.attributes.versionString} is now ${stateOf(fresh)}`);
            break;
          }
          if (now() >= until)
            throw new Error(
              `${platform}: the version is still ${stateOf(fresh)} after the cancel; run again in a few minutes`,
            );
          await sleep(intervalMs);
        }
      }
    }
    if (target.attributes?.versionString !== version) {
      say(
        `${platform}: rename version ${target.attributes?.versionString} → ${version} (the same version record)`,
      );
      steps.push("rename");
      if (!dryRun)
        await client.patch(`/v1/appStoreVersions/${target.id}`, {
          data: { type: "appStoreVersions", id: target.id, attributes: { versionString: version } },
        });
    }
    if (build) {
      const b = await client.get(
        `/v1/builds?filter[app]=${appId}&filter[version]=${build}&filter[preReleaseVersion.platform]=${platform}&fields[builds]=version,processingState&include=preReleaseVersion&fields[preReleaseVersions]=version&limit=1`,
      );
      const found = b?.data?.[0];
      const marketing = b?.included?.[0]?.attributes?.version;
      if (marketing && marketing !== version) {
        // a dry run may be given the old build, before the new one exists
        if (!dryRun) throw new Error(`${platform}: build ${build} is version ${marketing}, not ${version}`);
        say(`${platform}: build ${build} is version ${marketing}, not ${version}: a real run stops here`);
      } else if (!found) {
        // a dry run may come before the build is uploaded; a real run comes after wait-build
        if (!dryRun) throw new Error(`${platform}: build ${build} is not in App Store Connect`);
        say(
          `${platform}: build ${build} is not in App Store Connect yet (upload it with Release apps first)`,
        );
      } else if (found.attributes?.processingState !== "VALID") {
        say(
          `${platform}: build ${build} is ${found.attributes?.processingState}; the submit step attaches it once processed`,
        );
      } else {
        say(`${platform}: attach build ${build} to ${version}`);
        steps.push("build");
        if (!dryRun)
          await client.patch(`/v1/appStoreVersions/${target.id}/relationships/build`, {
            data: { type: "builds", id: found.id },
          });
      }
    }
  }
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({
    options: {
      version: { type: "string" },
      build: { type: "string", default: "" },
      "app-id": { type: "string", default: process.env.APPLE_APP_ID || "" },
      platforms: { type: "string", default: "IOS,MAC_OS" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  try {
    await replaceApproved({
      client: createClient(loadKey()),
      appId: values["app-id"] || readRelease().appStoreId,
      version: values.version,
      build: values.build,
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
