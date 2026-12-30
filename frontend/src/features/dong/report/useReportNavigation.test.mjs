import { parseUrlState } from "../../../lib/urlState.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { act } from "react";
import { mountHook } from "../../../lib/mountHook.mjs";
import {
  isLegacyReportSearch,
  previewSearch,
  reportDepth,
  useReportNavigation,
} from "./useReportNavigation.ts";

test("일반구와 행정동의 상위 경로에서 순위는 한 단계만 추가한다", () => {
  assert.equal(reportDepth(null, null, false, false), 0);
  assert.equal(reportDepth(null, null, false, true), 1);
  assert.equal(reportDepth("11110", "1111060000", false, true), 3);
  assert.equal(reportDepth("41111", null, true, false), 2);
  assert.equal(reportDepth("41111", "4111151500", true, true), 4);
});

test("기본 J-2 공유 링크는 깔끔하게 유지하고 레거시 URL 파라미터에서만 기존 화면을 복원한다", () => {
  assert.equal(isLegacyReportSearch(""), false);
  assert.equal(isLegacyReportSearch("?report=1111060000"), false);
  assert.equal(isLegacyReportSearch("?reportUI=legacy"), true);
  assert.equal(isLegacyReportSearch("?report=legacy"), true);

  const query = "?report=1111060000&temp=1";
  assert.equal(previewSearch(query, true), query);
  assert.equal(previewSearch("", true), "");
  assert.equal(previewSearch(query, false), query + "&reportUI=legacy");
  assert.equal(previewSearch("", false), "?reportUI=legacy");
  const restored = parseUrlState(previewSearch(query, false));
  assert.equal(restored.reportDongCode, "1111060000");
  assert.equal(restored.includeTemporary, true);
});

test("순위 복귀와 패널 재열기는 읽던 위치를 보존하고 권역 전환은 순위를 해제한다", async (t) => {
  const render = mountHook(t, ({ scope = "seoul", open = true, available = true }) =>
    useReportNavigation(true, scope, open, available),
  );
  const nav = await render();
  const location = { key: "seoul", chapter: "상권 변화", offset: 32 };
  nav.position.save(location);
  for (const props of [{ open: false }, { scope: "busan" }, { available: false }]) {
    await act(nav.showRank);
    assert.equal((await render()).ranking, true);
    assert.equal((await render(props)).ranking, false);
    const reopened = await render();
    assert.equal(reopened.ranking, false);
    assert.deepEqual(reopened.position.read(), location);
  }
  await act(nav.showRank);
  await act(nav.returnToReport);
  assert.equal((await render()).ranking, false);
});
