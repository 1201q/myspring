import assert from "node:assert/strict";
import { test } from "node:test";
import { decodePlayback } from "./decodePlayback.ts";
import { loadRegionDataset } from "./nationalPlaybackData.ts";

const manifest = {
  regionId: "busan", region: "부산", version: "0123456789abcdef",
  binaryUrl: "/api/v1/map/playback/national/busan/events.bin?v=0123456789abcdef",
  count: 2, minMonth: 0, maxMonth: 0, recordBytes: 16, monthBase: 1990,
  categories: [{ code: 0, id: "pharmacies", name: "약국" }],
  monthlyCounts: [1, 1], opens: 1, closes: 1,
};
function events() {
  const bytes = new Uint8Array(32);
  const view = new DataView(bytes.buffer);
  for (let kind = 0; kind < 2; kind++) {
    view.setFloat32(kind * 16, 129.07, true);
    view.setFloat32(kind * 16 + 4, 35.18, true);
    view.setUint8(kind * 16 + 10, kind);
    view.setUint32(kind * 16 + 12, kind + 1, true);
  }
  return bytes;
}

/** Runs one full-history load against a fake Worker whose script behaves as `start` says. */
function setup(t, start) {
  const log = { downloads: 0, sent: 0, terminated: 0 };
  globalThis.window = { location: { origin: "http://localhost" }, setTimeout, clearTimeout };
  globalThis.Worker = class {
    constructor() { queueMicrotask(() => start(this)); }
    postMessage(request, transfer) {
      log.sent++;
      const received = structuredClone(request, { transfer });
      queueMicrotask(() => this.receive(received));
    }
    terminate() { log.terminated++; }
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.Worker;
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("manifest.json")) return Response.json(manifest);
    log.downloads++;
    return new Response(events());
  });
  const controller = new AbortController();
  const load = () => loadRegionDataset("busan", controller.signal, () => {}, { preferRecent: false });
  return { log, controller, load };
}
const expected = () => decodePlayback({ bytes: events(), manifest, tier: "full", loadedMinMonth: 0 });

test("Worker 파일을 받지 못하면 받은 자료를 그대로 동기 디코딩한다", async (t) => {
  const { log, load } = setup(t, (worker) => worker.onerror(new Event("error")));
  assert.deepEqual(await load(), expected());
  assert.deepEqual(log, { downloads: 1, sent: 0, terminated: 1 });
});

test("준비 응답 뒤에 버퍼를 넘기고 Worker 결과를 사용한다", async (t) => {
  const { log, load } = setup(t, (worker) => {
    worker.receive = (request) => worker.onmessage({ data: decodePlayback(request) });
    assert.equal(log.sent, 0);
    worker.onmessage({ data: null });
  });
  assert.deepEqual(await load(), expected());
  assert.deepEqual(log, { downloads: 1, sent: 1, terminated: 1 });
});

test("Worker를 기다리는 중 취소하면 결과 없이 Worker를 종료한다", async (t) => {
  const { log, controller, load } = setup(t, () => controller.abort());
  await assert.rejects(load(), { name: "AbortError" });
  assert.deepEqual(log, { downloads: 1, sent: 0, terminated: 1 });
});
