import assert from "node:assert/strict";
import test from "node:test";
import { buildInsight, insightPolicy } from "./insights.ts";

function makeSnapshot(comparable, active = 100, open12m = 12, close12m = 8) {
  return {
    asOf: "2026-12-09",
    windowMonths: 12,
    populationMonth: "2026-11",
    scopeId: "",
    active,
    open12m,
    close12m,
    net12m: open12m - close12m,
    denominators: { active, tenure: active, survival3: 50, population: 5000 },
    comparable: {
      turnover: null,
      tenure: null,
      survival3: null,
      density: null,
      netRate: null,
      ...comparable,
    },
  };
}

function makeDistribution(metric, values, baseline, selectedIndex = 0) {
  const points = values.map((value, i) => ({
    code: `p${i}`,
    name: `지역${i}`,
    value,
  }));
  const me = points[selectedIndex].value;
  const at = 1 + points.filter((p) => p.value > me).length;
  return {
    metric,
    rank: { at, of: points.length },
    points,
    baseline,
    validCount: points.length,
  };
}

test("buildInsight는 반올림 차이가 0일 때 '차이 0.1 미만'으로 표시해 부호 모순을 막는다", () => {
  // Unrounded value (15.04) > baseline (15.01), but both format to 15.0%.
  const snapshot = makeSnapshot({ turnover: 15.04 });
  const comparison = {
    base: { name: "서울" },
    distributions: [
      makeDistribution("turnover", [15.04, 15.0, 14.9, 14.8, 14.7], 15.01, 0),
    ],
  };
  const result = buildInsight(snapshot, comparison);
  assert.equal(result.metric, "turnover");
  assert.equal(result.difference, 0);
  assert.equal(result.headline, "회전율이 서울 평균보다 높습니다");
  assert.match(result.description, /차이 0\.1%p 미만/);
  assert.doesNotMatch(result.description, /\+0\.0%p/);
});

test("buildInsight는 최소 표본(5곳)과 중앙 거리(0.15) 경계를 엄격히 적용한다", () => {
  // 4 peers (< minimumPeers=5) -> fallback
  const fourPeers = buildInsight(makeSnapshot({ turnover: 50 }), {
    base: { name: "서울" },
    distributions: [makeDistribution("turnover", [50, 10, 9, 8], 12, 0)],
  });
  assert.equal(fourPeers.metric, null);
  assert.match(fourPeers.headline, /개업 12건 · 폐업 8건/);

  // 5 peers, rank 3 of 5 (exact median -> distance 0 <= 0.15) -> fallback
  const median = buildInsight(makeSnapshot({ turnover: 20 }), {
    base: { name: "서울" },
    distributions: [makeDistribution("turnover", [40, 30, 20, 10, 5], 21, 2)],
  });
  assert.equal(median.metric, null);

  // 7 peers, rank 3 of 7 -> midrank distance = |2*2 - 6| / 12 = 1/6 ≈ 0.167 > 0.15 -> selected!
  assert.equal(insightPolicy.minimumPeers, 5);
  assert.equal(insightPolicy.centralDistance, 0.15);
  const justOutside = buildInsight(makeSnapshot({ turnover: 30 }), {
    base: { name: "서울" },
    distributions: [makeDistribution("turnover", [50, 40, 30, 20, 15, 10, 5], 22, 2)],
  });
  assert.equal(justOutside.metric, "turnover");
});

test("buildInsight는 동일 거리 동점 시 metricsOrder 우선순위를 따르고 조사(이/가)를 구분한다", () => {
  // Both tenure and density are 1st of 5 (same distance = 0.5). Earlier distribution (tenure) wins.
  const tied = buildInsight(makeSnapshot({ tenure: 18.2, density: 95.0 }), {
    base: { name: "서울" },
    distributions: [
      makeDistribution("tenure", [18.2, 12, 11, 10, 9], 11.9, 0),
      makeDistribution("density", [95.0, 40, 30, 20, 10], 25.0, 0),
    ],
  });
  assert.equal(tied.metric, "tenure");
  assert.equal(tied.headline, "평균 업력이 서울 평균보다 깁니다");

  // Density alone uses Korean particle '가'.
  const densityOnly = buildInsight(makeSnapshot({ density: 95.0 }), {
    base: { name: "서울" },
    distributions: [makeDistribution("density", [95.0, 40, 30, 20, 10], 25.0, 0)],
  });
  assert.equal(densityOnly.metric, "density");
  assert.equal(densityOnly.headline, "주민 천 명당 점포 수가 서울 평균보다 많습니다");
});
