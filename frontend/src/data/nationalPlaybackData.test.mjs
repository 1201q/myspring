import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  deriveShortTermFlags,
  filterMonthlyCounts,
  lastAvailableMonth,
  loadRegionDataset,
} from "./nationalPlaybackData.ts";

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;
globalThis.window = { location: { origin: "http://localhost" }, setTimeout, clearTimeout };
after(() => {
  globalThis.fetch = originalFetch;
  globalThis.window = originalWindow;
});
function fixture() {
  const histogram = Array(244).fill(0);
  histogram[240] = 1;
  histogram[243] = 1;
  const manifest = {
    regionId: "busan",
    region: "부산",
    version: "0123456789abcdef",
    binaryUrl: "/api/v1/map/playback/national/busan/events.bin?v=0123456789abcdef",
    count: 2,
    minMonth: 0,
    maxMonth: 121,
    recordBytes: 16,
    monthBase: 1990,
    categories: [{ code: 0, id: "pharmacies", name: "약국" }],
    monthlyCounts: histogram,
    opens: 1,
    closes: 1,
  };
  const bytes = new Uint8Array(32),
    view = new DataView(bytes.buffer);
  for (let kind = 0; kind < 2; kind++) {
    const p = kind * 16;
    view.setFloat32(p, 129.07, true);
    view.setFloat32(p + 4, 35.18, true);
    view.setInt16(p + 8, 120 + kind, true);
    view.setUint8(p + 10, kind);
    view.setUint8(p + 11, 0);
    view.setUint32(p + 12, 4294967295, true);
  }
  return { manifest, bytes };
}
function serve(manifest, bytes) {
  globalThis.fetch = async (url) =>
    String(url).includes("manifest.json")
      ? Response.json(manifest)
      : new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(bytes.subarray(0, 16));
              controller.enqueue(bytes.subarray(16));
              controller.close();
            },
          }),
        );
}
test("playback ends at the published complete month and supports older manifests", () => {
  const { manifest } = fixture();
  assert.equal(lastAvailableMonth(manifest), 120);
  assert.equal(lastAvailableMonth({ ...manifest, completeThroughMonth: 118 }), 118);
  assert.equal(lastAvailableMonth({ ...manifest, completeThroughMonth: 122 }), 121);
});
test("streamed regional data preserves split event attributes and uint32 IDs", async () => {
  const { manifest, bytes } = fixture();
  serve(manifest, bytes);
  const progress = [];
  const data = await loadRegionDataset("busan", new AbortController().signal, (value) =>
    progress.push(value),
  );
  // events.bin stores 32-bit floats, so Float32Array preserves full precision while halving RAM/VRAM.
  assert.ok(data.open.pos instanceof Float32Array);
  assert.ok(data.close.pos instanceof Float32Array);
  assert.deepEqual(data.open.pos, data.close.pos);
  assert.equal(data.uniquePosCount, 1);
  assert.equal(data.open.posId?.[0], 0);
  assert.equal(data.close.posId?.[0], 0);
  assert.equal(data.open.pos[0], Math.fround(129.07));
  assert.equal(data.open.length, 1);
  assert.equal(data.close.length, 1);
  assert.equal(data.open.ids[0], 4294967295);
  assert.equal(data.close.month[0], 121);
  assert.equal(data.open.cat[0], 0);
  assert.ok(Math.abs(data.open.pos[0] - 129.07) < 0.00002);
  assert.ok(progress.some((value) => value.stage === "downloading" && value.bytes === 32));
  assert.equal(progress.at(-1).stage, "decoding");
});
test("region mismatches and incomplete streams fail before displaying wrong records", async () => {
  const { manifest, bytes } = fixture();
  serve({ ...manifest, regionId: "seoul" }, bytes);
  await assert.rejects(
    loadRegionDataset("busan", new AbortController().signal, () => {}),
    /형식/,
  );
  serve(manifest, bytes.subarray(0, 16));
  await assert.rejects(
    loadRegionDataset("busan", new AbortController().signal, () => {}),
    /일부만/,
  );
});
test("cancelling a region during preparation stops its retry loop", async () => {
  const controller = new AbortController();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    queueMicrotask(() => controller.abort());
    return new Response(null, { status: 503, headers: { "Retry-After": "2" } });
  };
  await assert.rejects(
    loadRegionDataset("busan", controller.signal, () => {}),
    { name: "AbortError" },
  );
  assert.equal(calls, 1);
});

test("derives short-term flags from open/close month pairs and filters monthlyCounts accurately", () => {
  const open = {
    length: 2,
    pos: new Float64Array([127, 37, 127.1, 37.1]),
    month: new Float32Array([100, 100]),
    cat: new Float32Array([0, 0]),
    ids: new Uint32Array([1, 2]),
  };
  const close = {
    length: 2,
    pos: new Float64Array([127, 37, 127.1, 37.1]),
    month: new Float32Array([101, 105]), // id 1: 1-month span (temp), id 2: 5-month span (normal)
    cat: new Float32Array([0, 0]),
    ids: new Uint32Array([1, 2]),
  };
  deriveShortTermFlags(open, close);
  assert.deepEqual([...open.temp], [1, 0]);
  assert.deepEqual([...close.temp], [1, 0]);

  const normalCounts = filterMonthlyCounts([open, close], 100, 105, 1, true);
  assert.equal(normalCounts[0], 1); // month 100 open: only id 2
  assert.equal(normalCounts[3], 0); // month 101 close: id 1 excluded
  assert.equal(normalCounts[11], 1); // month 105 close: id 2 kept
});

test("reads bit-1 exact temporary flag from binary kind byte without falling back to month span", async () => {
  const { manifest, bytes } = fixture();
  const copy = new Uint8Array(bytes);
  const view = new DataView(copy.buffer);
  // Set bit 1 on OPEN (0 | 2 = 2) and keep CLOSE normal (1) to prove exact bit takes precedence
  view.setUint8(10, 2);
  view.setUint8(26, 1);
  serve(manifest, copy);
  const data = await loadRegionDataset("busan", new AbortController().signal, () => {});
  assert.equal(data.hasExactTempFlag, true);
  assert.deepEqual([...data.open.temp], [1]);
  assert.deepEqual([...data.close.temp], [0]);
});
