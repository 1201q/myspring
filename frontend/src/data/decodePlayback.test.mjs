import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { decodePlayback } from "./decodePlayback.ts";

test("전체 파일을 Worker로 이전한 결과가 동기 디코딩과 일치한다", async (t) => {
  const url = new URL("./decodePlayback.worker.ts", import.meta.url);
  const code = `
    import { parentPort } from "node:worker_threads";
    globalThis.self = { postMessage: (data, options) => parentPort.postMessage(data, options?.transfer) };
    await import("${url.href}");
    parentPort.on("message", (data) => self.onmessage({ data }));
  `;
  const worker = new Worker(new URL("data:text/javascript," + encodeURIComponent(code)));
  t.after(() => worker.terminate());
  const bytes = new Uint8Array(32);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < 2; i++) {
    view.setFloat32(i * 16, 127.123, true);
    view.setInt16(i * 16 + 8, i, true);
    view.setUint8(i * 16 + 10, i);
    view.setUint32(i * 16 + 12, 4294967295, true);
  }
  const request = { bytes, manifest: { categories: [{}] }, tier: "full", loadedMinMonth: 0 };
  const expected = decodePlayback(request);
  const next = () =>
    new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
    });
  assert.equal(await next(), null, "준비 응답을 먼저 보낸다");
  const received = next();
  worker.postMessage(request, [bytes.buffer]);
  assert.equal(bytes.byteLength, 0);
  assert.deepEqual(await received, expected);
});
