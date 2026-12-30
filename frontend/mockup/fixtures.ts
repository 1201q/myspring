import { geometry, index } from "virtual:sample";
import { DISPLAY_CATEGORIES } from "../src/data/displayCategories";
import { areaOptions } from "../src/data/sigungu";
import { labelPoint } from "../src/lib/labelPoint";
import { monthIndex } from "../src/features/playback/playbackSeries";
import type { PermitMetricsDataset, PermitTuple } from "../src/features/dong/permitMetrics";
import type { PopulationDataset } from "../src/features/population/population";
import type { Business } from "../src/data/business";

export const regions = index.regions.map(([id, name, , bbox]) => ({ id, name, bbox }));
export const maxMonth = monthIndex(2026, 9);
export const categories = DISPLAY_CATEGORIES;
const leaves = categories.map(({ id, name, leafIds }, code) => ({
  id: leafIds[0],
  name,
  code,
  categoryId: id,
}));

// 새로고침해도 같은 화면을 비교할 수 있도록 행정동 코드로 예시 값을 고정한다.
export function sampleValue(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

const cache = new Map<string, ReturnType<typeof createRegion>>();
export function getRegion(id: string) {
  if (!cache.has(id)) cache.set(id, createRegion(id));
  return cache.get(id)!;
}

function createRegion(regionId: string) {
  const { boundaries, sigunguData } = geometry[regionId];
  const metrics: PermitMetricsDataset = {
    version: 1,
    regionId,
    boundaryVersion: index.version,
    sourceAsOf: "2026-09-30",
    windowMonths: 12,
    cohortWindowYears: 5,
    fields: [],
    leaves,
    dongs: {},
    unassigned: {},
    audit: {
      scannedRows: 0,
      assignedRows: 0,
      unassignedRows: 0,
      closedDateUnknownRows: 0,
      pre1990ActiveRows: 0,
    },
  };
  const population: PopulationDataset = {
    version: 1,
    regionId,
    boundaryVersion: index.version,
    months: ["2026-08", "2026-09"],
    rows: {},
  };
  const businesses: Business[] = [];
  const names = ["카페 온도", "동네커피", "모퉁이 식당", "오후의 빵집", "서울국수", "한결약국"];
  for (const {
    properties: { code, fullName },
    geometry,
  } of boundaries.features) {
    const seed = Number(code);
    const size = 0.4 + sampleValue(seed) * 1.6;
    const count = Math.round(16000 * size);
    const households = Math.round(count / 2.2);
    const row = {
      population: count,
      households,
      ages: [6, 8, 16, 18, 15, 15, 12, 7, 2, 1, 0].map((n) => Math.round((count * n) / 100)),
      householdSizes: [40, 28, 18, 11, 3].map((n) => Math.round((households * n) / 100)),
    };
    population.rows[code] = [{ ...row, population: count - Math.round(150 * (size - 1)) }, row];
    metrics.dongs[code] = Object.fromEntries(
      leaves.map(({ code: key }) => {
        const active = Math.round(size * (key < 3 ? 120 : 38) * (0.3 + sampleValue(seed + key)));
        const opened = Math.round(active * (0.09 + 0.15 * sampleValue(seed + key + 30)));
        const closed = Math.round(active * (0.06 + 0.14 * sampleValue(seed + key + 60)));
        const tuple: PermitTuple = [
          active,
          opened,
          closed,
          active,
          Math.round(active * 0.84),
          active,
          Math.round(active * (0.45 + 0.28 * sampleValue(seed + key + 90))),
          active,
          Math.round(active * 0.38),
          active * (40 + key * 4),
          active,
          1,
        ];
        return [key, tuple];
      }),
    );
    const [longitude, latitude] = labelPoint(geometry).position;
    names.forEach((name, i) => {
      const cafe = i < 2;
      const pharmacy = i === 5;
      businesses.push({
        id: seed * 10 + i,
        name: `${name} ${fullName.split(" ").at(-1)}점`,
        categoryId: cafe ? "rest_cafes" : pharmacy ? "pharmacies" : "general_restaurants",
        subCategoryId: cafe
          ? "rest_cafes_coffee"
          : pharmacy
            ? "pharmacies"
            : "general_restaurants_korean",
        businessType: cafe ? "커피숍" : pharmacy ? "약국" : "한식",
        roadAddress: `${fullName} 예시로 ${i + 1}`,
        lotAddress: null,
        permittedAt: "2024-03-15",
        closedAt: i % 2 ? "2026-09-07" : null,
        longitude: longitude + Math.cos(i) * 0.0007,
        latitude: latitude + Math.sin(i) * 0.0007,
        coordinateStatus: "OK",
        sourceUrl: null,
      });
    });
  }
  const businessesById = new Map(businesses.map((b) => [b.id, b]));
  return {
    ...geometry[regionId],
    areas: areaOptions(sigunguData),
    metrics,
    population,
    businesses,
    businessesById,
  };
}
