import assert from "node:assert/strict";
import { test } from "node:test";
import { releasePending } from "../release-pending.mjs";

const v = (id, versionString, appVersionState) => ({ id, attributes: { versionString, appVersionState } });

test("only a version pending the developer's release is released, once per platform", async () => {
  const posts = [];
  const client = {
    all: async (p) =>
      p.includes("IOS")
        ? [v("a", "1.1.2", "PENDING_DEVELOPER_RELEASE"), v("b", "1.1.1", "READY_FOR_SALE")]
        : [v("c", "1.1.0", "READY_FOR_SALE")],
    post: async (p, b) => posts.push([p, b.data.relationships.appStoreVersion.data.id]),
  };
  const out = await releasePending({ client, appId: "1", platforms: ["IOS", "MAC_OS"], log: () => {} });
  assert.deepEqual(out, ["IOS 1.1.2"]);
  assert.deepEqual(posts, [["/v1/appStoreVersionReleaseRequests", "a"]]);
});

test("a dry run changes nothing", async () => {
  const client = {
    all: async () => [v("a", "1.1.2", "PENDING_DEVELOPER_RELEASE")],
    post: async () => assert.fail("posted in a dry run"),
  };
  assert.deepEqual(
    await releasePending({ client, appId: "1", platforms: ["IOS"], dryRun: true, log: () => {} }),
    [],
  );
});
