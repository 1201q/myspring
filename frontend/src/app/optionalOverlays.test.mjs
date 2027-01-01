import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "vite";

test("선택 레이어는 초기 실행 청크에서 제외하고 독립적으로 로드한다", async () => {
  const result = await build({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    mode: "check",
    logLevel: "error",
    build: { write: false, minify: false, reportCompressedSize: false },
  });
  const chunks = result.output.filter((item) => item.type === "chunk");
  const initial = new Set();
  function visit(chunk) {
    if (!chunk || initial.has(chunk)) return;
    initial.add(chunk);
    for (const file of chunk.imports) visit(chunks.find((item) => item.fileName === file));
  }
  visit(chunks.find((item) => item.isEntry && item.facadeModuleId?.endsWith("index.html")));
  assert.ok(initial.size > 0);
  for (const name of ["Elevation", "LandPrice", "LandZones", "CommercialRent", "Apartment"]) {
    const chunk = chunks.find((item) =>
      item.moduleIds.some((id) => id.endsWith(`/${name}Overlay.tsx`)));
    assert.ok(chunk, name);
    assert.ok(!initial.has(chunk), name);
  }
  assert.equal(
    chunks.some((chunk) => chunk.moduleIds.some((id) => id.includes("/mockup/"))),
    false,
    "목업 코드는 프로덕션 번들에 포함되지 않아야 한다",
  );
  const reportChunk = chunks.find((chunk) =>
    chunk.moduleIds.some((id) => id.endsWith("/features/dong/report/ReportBody.tsx")),
  );
  assert.ok(reportChunk, "J-2 리포트 본문 청크가 프로덕션 번들에 포함되어야 한다");
  assert.ok(!initial.has(reportChunk), "J-2 리포트 본문은 초기 진입 청크에서 분리되어야 한다");
});
