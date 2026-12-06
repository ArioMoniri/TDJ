#!/usr/bin/env node
// Read-only: what App Store Connect holds for the app right now, so "what is left to do" is read from Apple and not
// guessed. Versions and their review state, the review contact (set / not set, never the values), the age rating,
// categories, each locale's texts and screenshot sets, the newest builds. Changes nothing; prints no personal data.
//   node scripts/release/store-status.mjs [--app-id 123]
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createClient, loadKey } from "./asc.mjs";
import { readRelease } from "./version.mjs";

const set = (v) => (v == null || v === "" ? "—" : "set");
const tryGet = async (client, path) => {
  try {
    return await client.get(path);
  } catch (e) {
    return { error: e.message };
  }
};

export async function status({ client, appId, log = console.log }) {
  const out = { versions: {} };
  const app = (
    await tryGet(client, `/v1/apps/${appId}?fields[apps]=name,primaryLocale,contentRightsDeclaration`)
  )?.data;
  log(
    `app: ${app?.attributes?.name ?? "?"} · primary locale ${app?.attributes?.primaryLocale ?? "?"} · content rights ${app?.attributes?.contentRightsDeclaration ?? "not answered"}`,
  );
  for (const info of (
    await tryGet(client, `/v1/apps/${appId}/appInfos?include=primaryCategory,secondaryCategory&limit=5`)
  )?.data ?? []) {
    const a = info.attributes ?? {};
    const decl = (await tryGet(client, `/v1/appInfos/${info.id}/ageRatingDeclaration`))?.data;
    const unanswered = Object.entries(decl?.attributes ?? {})
      .filter(([, v]) => v === null)
      .map(([k]) => k);
    log(
      `app info [${a.state ?? a.appStoreState}] age rating ${a.appStoreAgeRating ?? "?"} · unanswered: ${unanswered.join(", ") || "none"} · categories ${info.relationships?.primaryCategory?.data?.id ?? "—"} / ${info.relationships?.secondaryCategory?.data?.id ?? "—"}`,
    );
    for (const l of (await tryGet(client, `/v1/appInfos/${info.id}/appInfoLocalizations?limit=20`))?.data ??
      []) {
      const x = l.attributes ?? {};
      log(
        `  ${x.locale}: name ${set(x.name)} · subtitle ${set(x.subtitle)} · privacy URL ${set(x.privacyPolicyUrl)} · privacy choices URL ${set(x.privacyChoicesUrl)}`,
      );
    }
  }
  // what the publish checklist (docs/store/PUBLISH_CHECKLIST.md) asks the owner to look at, read instead of guessed
  const price = await tryGet(client, `/v1/apps/${appId}/appPriceSchedule?include=baseTerritory,manualPrices`);
  const avail = await tryGet(
    client,
    `/v1/apps/${appId}/appAvailabilityV2?include=territoryAvailabilities&limit[territoryAvailabilities]=50`,
  );
  const territories = (avail.included ?? []).filter((t) => t.attributes?.available).length;
  log(
    `pricing: ${price.error ? "no price schedule yet" : `base territory ${price.data?.relationships?.baseTerritory?.data?.id ?? "?"}, ${price.data?.relationships?.manualPrices?.data?.length ?? 0} manual price(s)`} · availability: ${avail.error ? "not set" : `new territories ${avail.data?.attributes?.availableInNewTerritories ? "on" : "off"}, ${territories}${territories === 50 ? "+" : ""} available`}`,
  );
  const acc = await tryGet(
    client,
    `/v1/apps/${appId}/accessibilityDeclarations?fields[accessibilityDeclarations]=deviceFamily,state&limit=20`,
  );
  log(
    `accessibility labels: ${acc.error || !acc.data?.length ? "none declared (optional)" : acc.data.map((d) => `${d.attributes?.deviceFamily} ${d.attributes?.state}`).join(", ")}`,
  );
  const subs = await tryGet(
    client,
    `/v1/reviewSubmissions?filter[app]=${appId}&fields[reviewSubmissions]=state,platform,submittedDate&limit=10`,
  );
  for (const s of subs.data ?? [])
    log(
      `review submission ${s.id}: ${s.attributes?.platform} ${s.attributes?.state} · submitted ${s.attributes?.submittedDate?.slice(0, 16) ?? "—"}`,
    );
  const versions = (await tryGet(client, `/v1/apps/${appId}/appStoreVersions?limit=10`))?.data ?? [];
  for (const v of versions) {
    const a = v.attributes ?? {};
    const key = `${a.platform} ${a.versionString}`;
    out.versions[key] = a.appVersionState ?? a.appStoreState;
    log(
      `\n${key}: ${a.appVersionState ?? a.appStoreState} · release ${a.releaseType ?? "?"} · copyright ${set(a.copyright)}`,
    );
    const build = (
      await tryGet(client, `/v1/appStoreVersions/${v.id}/build?fields[builds]=version,processingState`)
    )?.data;
    log(
      `  build: ${build ? `${build.attributes?.version} (${build.attributes?.processingState})` : "none attached"}`,
    );
    const rd = (await tryGet(client, `/v1/appStoreVersions/${v.id}/appStoreReviewDetail`))?.data?.attributes;
    log(
      rd
        ? `  review contact: first name ${set(rd.contactFirstName)} · last name ${set(rd.contactLastName)} · email ${set(rd.contactEmail)} · phone ${set(rd.contactPhone)} · notes ${set(rd.notes)} · demo account required ${rd.demoAccountRequired}`
        : "  review contact: no review detail yet",
    );
    for (const l of (
      await tryGet(client, `/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?limit=20`)
    )?.data ?? []) {
      const x = l.attributes ?? {};
      const sets =
        (await tryGet(
          client,
          `/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?include=appScreenshots&limit=30`,
        )) ?? {};
      const counts = (sets.data ?? []).map(
        (s) =>
          `${s.attributes?.screenshotDisplayType?.replace(/^APP_/, "")}×${s.relationships?.appScreenshots?.data?.length ?? "?"}`,
      );
      const previews =
        (await tryGet(client, `/v1/appStoreVersionLocalizations/${l.id}/appPreviewSets?limit=30`))?.data
          ?.length ?? 0;
      log(
        `  ${x.locale}: description ${set(x.description)} · keywords ${set(x.keywords)} · promo ${set(x.promotionalText)} · what's new ${set(x.whatsNew)} · support URL ${set(x.supportUrl)} · marketing URL ${set(x.marketingUrl)}`,
      );
      log(`    screenshots: ${counts.join(", ") || "none"} · preview sets: ${previews}`);
    }
  }
  const builds =
    (await tryGet(
      client,
      `/v1/builds?filter[app]=${appId}&sort=-uploadedDate&limit=6&fields[builds]=version,processingState,uploadedDate,usesNonExemptEncryption,expired&include=preReleaseVersion&fields[preReleaseVersions]=version,platform`,
    )) ?? {};
  const pre = new Map((builds.included ?? []).map((p) => [p.id, p.attributes]));
  log("\nnewest builds:");
  for (const b of builds.data ?? []) {
    const p = pre.get(b.relationships?.preReleaseVersion?.data?.id) ?? {};
    log(
      `  ${p.platform ?? "?"} ${p.version ?? "?"} (${b.attributes?.version}) ${b.attributes?.processingState} · uploaded ${b.attributes?.uploadedDate?.slice(0, 16)} · export compliance ${b.attributes?.usesNonExemptEncryption == null ? "unanswered" : "answered"}`,
    );
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({
    options: { "app-id": { type: "string", default: process.env.APPLE_APP_ID || "" } },
  });
  try {
    await status({ client: createClient(loadKey()), appId: values["app-id"] || readRelease().appStoreId });
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
