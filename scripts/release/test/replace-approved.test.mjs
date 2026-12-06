import assert from "node:assert/strict";
import { test } from "node:test";
import { BROWSER_CANCEL, plan, replaceApproved } from "../replace-approved.mjs";

const ver = (id, versionString, state) => ({
  id,
  attributes: { versionString, appVersionState: state, platform: "IOS" },
});

/** an App Store Connect that holds one version per platform and one review submission for it */
function fake({ state = "PENDING_DEVELOPER_RELEASE", refuseCancel = false, buildState = "VALID" } = {}) {
  const calls = [];
  const versions = { IOS: ver("vi", "1.0.0", state), MAC_OS: ver("vm", "1.0.0", state) };
  const byId = { vi: versions.IOS, vm: versions.MAC_OS };
  return {
    calls,
    versions,
    get: async (p) => {
      calls.push(["GET", p]);
      const platform = /platform\]=(IOS|MAC_OS)/.exec(p)?.[1];
      if (p.includes("/appStoreVersions?")) return { data: [versions[platform]] };
      if (p.startsWith("/v1/reviewSubmissions?"))
        return {
          data: [
            {
              id: `old-${platform}`,
              attributes: { state: "COMPLETE", submittedDate: "2026-11-01T10:00:00Z" },
              relationships: { appStoreVersionForReview: { data: { id: "someone-else" } } },
            },
            {
              id: `sub-${platform}`,
              attributes: { state: "COMPLETE", submittedDate: "2026-11-20T10:00:00Z" },
              relationships: { appStoreVersionForReview: { data: { id: versions[platform].id } } },
            },
          ],
        };
      if (p.startsWith("/v1/appStoreVersions/")) return { data: byId[p.split("/")[3].split("?")[0]] };
      if (p.startsWith("/v1/builds?"))
        return {
          data: [{ id: `b-${platform}`, attributes: { version: "470001", processingState: buildState } }],
          included: [{ attributes: { version: "1.1.0" } }],
        };
      return { data: [] };
    },
    patch: async (p, body) => {
      calls.push(["PATCH", p, body]);
      if (p.startsWith("/v1/reviewSubmissions/")) {
        if (refuseCancel) throw new Error("409 the resource is in a state that does not allow this");
        const platform = p.endsWith("IOS") ? "IOS" : "MAC_OS";
        versions[platform].attributes.appVersionState = "DEVELOPER_REJECTED";
      }
      if (/^\/v1\/appStoreVersions\/[^/]+$/.test(p))
        byId[p.split("/")[3]].attributes.versionString = body.data.attributes.versionString;
      return {};
    },
  };
}
const patches = (c) => c.calls.filter((x) => x[0] === "PATCH").map((x) => x[1]);

test("plan: recall an approved version, rename an editable one, leave a public one, stop on the unknown", () => {
  assert.equal(plan([ver("a", "1.0.0", "PENDING_DEVELOPER_RELEASE")], "1.1.0").action, "recall");
  assert.equal(plan([ver("a", "1.0.0", "DEVELOPER_REJECTED")], "1.1.0").action, "rename");
  assert.equal(plan([ver("a", "1.1.0", "PREPARE_FOR_SUBMISSION")], "1.1.0").action, "done");
  assert.equal(plan([ver("a", "1.0.0", "READY_FOR_DISTRIBUTION")], "1.1.0").action, "create");
  assert.equal(plan([], "1.1.0").action, "create");
  assert.equal(plan([ver("a", "1.1.0", "PENDING_DEVELOPER_RELEASE")], "1.1.0").action, "stop");
  // a public version next to an approved newer one: only the unreleased one is taken back
  const p = plan(
    [ver("live", "1.0.0", "READY_FOR_DISTRIBUTION"), ver("b", "1.0.1", "PENDING_DEVELOPER_RELEASE")],
    "1.1.0",
  );
  assert.equal(p.action, "recall");
  assert.equal(p.version.id, "b");
});

test("dry run: reads, prints what it would do, changes nothing", async () => {
  const c = fake();
  const lines = [];
  const r = await replaceApproved({
    client: c,
    appId: "1",
    version: "1.1.0",
    build: "470001",
    dryRun: true,
    log: (l) => lines.push(l),
  });
  assert.deepEqual(patches(c), []);
  assert.deepEqual(r.IOS.steps, ["cancel", "rename", "build"]);
  assert.deepEqual(r.MAC_OS.steps, ["cancel", "rename", "build"]);
  assert.ok(lines.some((l) => /\[dry run\] IOS: cancel review submission sub-IOS/.test(l)));
  assert.ok(lines.some((l) => /\[dry run\] MAC_OS: rename version 1\.0\.0 → 1\.1\.0/.test(l)));
});

test("cancels the version's own submission, waits for Developer Rejected, renames, attaches the build", async () => {
  const c = fake();
  await replaceApproved({
    client: c,
    appId: "1",
    version: "1.1.0",
    build: "470001",
    platforms: ["IOS"],
    sleep: async () => {},
    log: () => {},
  });
  assert.deepEqual(patches(c), [
    "/v1/reviewSubmissions/sub-IOS",
    "/v1/appStoreVersions/vi",
    "/v1/appStoreVersions/vi/relationships/build",
  ]);
  const cancel = c.calls.find((x) => x[1] === "/v1/reviewSubmissions/sub-IOS")[2];
  assert.deepEqual(cancel.data.attributes, { canceled: true });
  assert.equal(c.versions.IOS.attributes.versionString, "1.1.0");
  const build = c.calls.find((x) => x[1].endsWith("/relationships/build"))[2];
  assert.deepEqual(build.data, { type: "builds", id: "b-IOS" });
});

test("a refused cancel stops the run before anything is renamed and names the browser path", async () => {
  const c = fake({ refuseCancel: true });
  await assert.rejects(
    replaceApproved({ client: c, appId: "1", version: "1.1.0", platforms: ["IOS"], log: () => {} }),
    (e) => e.message.includes(BROWSER_CANCEL) && /refused/.test(e.message),
  );
  assert.deepEqual(patches(c), ["/v1/reviewSubmissions/sub-IOS"]);
  assert.equal(c.versions.IOS.attributes.versionString, "1.0.0");
});

test("continues from Developer Rejected (a cancel done in the browser): rename only", async () => {
  const c = fake({ state: "DEVELOPER_REJECTED" });
  const r = await replaceApproved({
    client: c,
    appId: "1",
    version: "1.1.0",
    platforms: ["MAC_OS"],
    log: () => {},
  });
  assert.deepEqual(patches(c), ["/v1/appStoreVersions/vm"]);
  assert.deepEqual(r.MAC_OS.steps, ["rename"]);
});

test("a second run is a no-op; a build that is still processing is left to the submit step", async () => {
  const c = fake({ state: "DEVELOPER_REJECTED", buildState: "PROCESSING" });
  c.versions.IOS.attributes.versionString = "1.1.0";
  const r = await replaceApproved({
    client: c,
    appId: "1",
    version: "1.1.0",
    build: "470001",
    platforms: ["IOS"],
    log: () => {},
  });
  assert.deepEqual(patches(c), []);
  assert.equal(r.IOS.action, "done");
});

test("refuses a bad version or build number before any request", async () => {
  const c = fake();
  await assert.rejects(replaceApproved({ client: c, appId: "1", version: "next", log: () => {} }));
  await assert.rejects(
    replaceApproved({ client: c, appId: "1", version: "1.1.0", build: "x1", log: () => {} }),
  );
  assert.equal(c.calls.length, 0);
});
