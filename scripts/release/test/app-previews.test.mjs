import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backoff,
  parseProbe,
  pickVersion,
  previewUploader,
  problems,
  retry,
  typeOf,
} from "../app-previews.mjs";

const good = {
  width: 886,
  height: 1920,
  fps: 30,
  vcodec: "h264",
  profile: "High",
  level: 40,
  duration: 28,
  size: 30e6,
  audio: [{ codec: "aac", channels: 2, rate: 48000 }],
};

test("app-previews: Apple's spec per type (size, 15–30 s, ≤ 30 fps, H.264 ≤ 4.0, stereo AAC)", () => {
  assert.deepEqual(problems(good, "IPHONE_67"), []);
  assert.deepEqual(problems({ ...good, width: 1200, height: 1600 }, "IPAD_PRO_3GEN_129"), []);
  assert.deepEqual(problems({ ...good, width: 1920, height: 1080 }, "DESKTOP"), []);
  assert.match(problems({ ...good, width: 1080, height: 1920 }, "IPHONE_67").join(), /size 1080x1920/);
  assert.match(problems({ ...good, duration: 31 }, "IPHONE_67").join(), /length/);
  assert.match(problems({ ...good, duration: 14.9 }, "IPHONE_67").join(), /length/);
  assert.match(problems({ ...good, fps: 60 }, "IPHONE_67").join(), /fps/);
  assert.match(problems({ ...good, level: 41 }, "IPHONE_67").join(), /level/);
  assert.match(problems({ ...good, vcodec: "hevc" }, "IPHONE_67").join(), /codec hevc/);
  assert.match(problems({ ...good, audio: [] }, "IPHONE_67").join(), /audio none/);
  assert.match(
    problems({ ...good, audio: [{ codec: "aac", channels: 1, rate: 48000 }] }, "IPHONE_67").join(),
    /audio/,
  );
  assert.match(problems({ ...good, width: 1920, height: 1080 }, "DESKTOP").join(), /^$/);
  assert.match(problems({ ...good, width: 1080, height: 1920 }, "DESKTOP").join(), /size/);
  assert.equal(typeOf("IPHONE_67_tdj.mp4"), "IPHONE_67");
  assert.equal(typeOf("IPAD_PRO_3GEN_129_tdj.mp4"), "IPAD_PRO_3GEN_129");
  assert.equal(typeOf("tdj.mp4"), null);
});

test("app-previews: parses ffprobe's JSON (fps from the frame rate, two mono tracks count as stereo)", () => {
  const p = parseProbe({
    streams: [
      {
        codec_type: "video",
        codec_name: "h264",
        profile: "High",
        level: 40,
        width: 886,
        height: 1920,
        r_frame_rate: "30/1",
        avg_frame_rate: "30000/1001",
      },
      { codec_type: "audio", codec_name: "aac", channels: 1, sample_rate: "48000" },
      { codec_type: "audio", codec_name: "aac", channels: 1, sample_rate: "48000" },
    ],
    format: { duration: "27.5", size: "1000" },
  });
  assert.equal(p.fps, 30);
  assert.deepEqual(problems(p, "IPHONE_67"), []);
});

test("app-previews: a version in review is refused, an editable one is taken", () => {
  const v = (s, st) => ({ id: s, attributes: { versionString: s, appStoreState: st } });
  assert.throws(() => pickVersion([v("1.1.3", "WAITING_FOR_REVIEW")], "1.1.3"), /locked/);
  assert.throws(() => pickVersion([v("1.1.3", "IN_REVIEW")], "1.1.3"), /locked/);
  assert.equal(
    pickVersion([v("1.1.2", "READY_FOR_SALE"), v("1.1.4", "PREPARE_FOR_SUBMISSION")], "").id,
    "1.1.4",
  );
  assert.throws(() => pickVersion([v("1.1.2", "READY_FOR_SALE")], ""), /no editable/);
});

test("app-previews: backoff doubles to a cap; retry retries 5xx and not 4xx", async () => {
  assert.deepEqual(
    [0, 1, 2, 5].map((i) => backoff(i)),
    [5000, 10000, 20000, 60000],
  );
  const sleeps = [];
  let n = 0;
  const r = await retry(
    async () => {
      if (++n < 3) throw Object.assign(new Error("500"), { status: 500 });
      return "ok";
    },
    { sleep: async (ms) => sleeps.push(ms) },
  );
  assert.equal(r, "ok");
  assert.deepEqual(sleeps, [5000, 10000]);
  n = 0;
  await assert.rejects(
    retry(
      async () => {
        n++;
        throw Object.assign(new Error("403"), { status: 403 });
      },
      { sleep: async () => {} },
    ),
    /403/,
  );
  assert.equal(n, 1);
});

/** a fake App Store Connect: previews walk through `states` per upload; the commit can 500 once */
function fakeAsc({ uploads = [["UPLOAD_COMPLETE", "COMPLETE"]], commit500 = false, frame409 = 0 } = {}) {
  const log = [];
  let made = 0;
  const previews = {};
  let commitFailed = false;
  let frameFails = frame409;
  const api = {
    post: async (path, body) => {
      log.push(`POST ${path}`);
      const id = `p${++made}`;
      previews[id] = { polls: 0, states: uploads[made - 1] ?? ["COMPLETE"] };
      assert.equal(body.data.relationships.appPreviewSet.data.id, "set1");
      return {
        data: {
          id,
          attributes: { uploadOperations: [{ url: `u/${id}`, offset: 0, length: 4, requestHeaders: [] }] },
        },
      };
    },
    patch: async (path, body) => {
      log.push(`PATCH ${path} ${Object.keys(body.data.attributes).join(",")}`);
      if ("uploaded" in body.data.attributes && commit500 && !commitFailed) {
        commitFailed = true;
        throw Object.assign(new Error("500"), { status: 500 });
      }
      if ("uploaded" in body.data.attributes && commitFailed && commit500 === "applied")
        throw Object.assign(new Error("409"), { status: 409 });
      if (!("uploaded" in body.data.attributes) && frameFails-- > 0)
        throw Object.assign(new Error("Asset Not in Complete state"), { status: 409 });
      return { data: {} };
    },
    get: async (path) => {
      const id = path.split("/").pop();
      const p = previews[id];
      const s = p.states[Math.min(p.polls++, p.states.length - 1)];
      return {
        data: {
          id,
          attributes: {
            assetDeliveryState: {
              state: s,
              errors: s === "FAILED" ? [{ code: "X", description: "bad" }] : [],
            },
          },
        },
      };
    },
    del: async (path) => log.push(`DELETE ${path}`),
  };
  const put = async (url) => {
    log.push(`PUT ${url}`);
    return { ok: true, status: 200 };
  };
  return { api, put, log };
}
const file = { locale: "en-US", type: "IPHONE_67", name: "IPHONE_67_tdj.mp4", path: "x" };
const base = { sleep: async () => {}, log: () => {}, read: () => Buffer.from("abcd") };

test("app-previews: uploads, waits for COMPLETE, sets the poster, and only then deletes the old preview", async () => {
  const f = fakeAsc();
  const up = previewUploader({ ...f, ...base });
  const r = await up.sync({ setId: "set1", existing: [{ id: "old", attributes: {} }], file });
  assert.equal(r, "replaced");
  const frame = f.log.findIndex(
    (l) =>
      l.includes("previewFrameTimeCode") && l.startsWith("PATCH /v1/appPreviews/p1 previewFrameTimeCode"),
  );
  assert.ok(frame > 0 && f.log.indexOf("DELETE /v1/appPreviews/old") > frame);
});

test("app-previews: a commit 500 is retried (a 409 after it means it went through); a poster 409 is retried", async () => {
  for (const commit500 of [true, "applied"]) {
    const f = fakeAsc({ commit500, frame409: 2 });
    const r = await previewUploader({ ...f, ...base }).sync({ setId: "set1", existing: [], file });
    assert.equal(r, "replaced");
    assert.equal(f.log.filter((l) => l.includes("uploaded")).length, 2);
  }
});

test("app-previews: FAILED processing → delete and upload once more; twice → error, old previews kept", async () => {
  const f = fakeAsc({ uploads: [["UPLOAD_COMPLETE", "FAILED"], ["COMPLETE"]] });
  assert.equal(
    await previewUploader({ ...f, ...base }).sync({ setId: "set1", existing: [], file }),
    "replaced",
  );
  assert.ok(f.log.includes("DELETE /v1/appPreviews/p1"));
  assert.equal(f.log.filter((l) => l.startsWith("POST")).length, 2);

  const g = fakeAsc({ uploads: [["FAILED"], ["FAILED"]] });
  await assert.rejects(
    previewUploader({ ...g, ...base }).sync({
      setId: "set1",
      existing: [{ id: "old", attributes: {} }],
      file,
    }),
    /twice.*old previews are kept/,
  );
  assert.ok(!g.log.includes("DELETE /v1/appPreviews/old"));
});

test("app-previews: a stuck upload times out into the one re-upload", async () => {
  const f = fakeAsc({ uploads: [["UPLOAD_COMPLETE"], ["COMPLETE"]] });
  let t = 0;
  const r = await previewUploader({ ...f, ...base, now: () => (t += 60_000) }).sync({
    setId: "set1",
    existing: [],
    file,
    timeoutMs: 120_000,
  });
  assert.equal(r, "replaced");
});

test("app-previews: the same file already COMPLETE is left alone", async () => {
  const f = fakeAsc();
  const md5 = "e2fc714c4727ee9395f324cd2e7f331f"; // md5("abcd")
  const existing = [
    { id: "same", attributes: { sourceFileChecksum: md5, assetDeliveryState: { state: "COMPLETE" } } },
  ];
  assert.equal(await previewUploader({ ...f, ...base }).sync({ setId: "set1", existing, file }), "unchanged");
  assert.deepEqual(f.log, []);
});
