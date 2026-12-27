import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { loadDataset } from "./subwayDataset.ts";

test("수도권과 지역 자료를 합치고 잘못된 역 좌표와 노선 형식을 거절한다", async (t) => {
  let invalid = "";
  t.mock.method(globalThis, "fetch", async (path) => {
    const file = new URL("../../../public" + path, import.meta.url);
    const data = JSON.parse(await readFile(file, "utf8"));
    if (invalid && path.endsWith(invalid)) {
      if (data.lines) delete data.lines[0].id;
      else data.features[0].geometry.coordinates = [null, 37];
    }
    return Response.json(data);
  });
  const signal = new AbortController().signal;
  const result = await loadDataset(signal);
  for (const region of ["seoul", "busan"])
    assert.ok(result.manifest.lines.some((line) => line.region === region));
  for (invalid of ["regional-manifest.json", "regional-routes.geojson", "regional-stations.geojson"])
    await assert.rejects(loadDataset(signal), /형식/);
});
