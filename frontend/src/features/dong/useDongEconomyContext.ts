import { useEffect, useState } from "react";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { createPolygonLocator, polygonsOf, ringBounds } from "../../lib/geo";
import { fetchJson } from "../../lib/fetchJson";
import type { DongFeature } from "../../ui/FilterCapsule";

export type SgisDongEconomyFile = {
  version: number;
  year: number;
  dongs: Record<string, [number, number, number]>;
};

type CommercialRentFeature = {
  type: "Feature";
  geometry: Polygon | MultiPolygon;
  properties: Record<string, unknown>;
};

export type DongSgisEconomy = {
  year: number;
  businesses: number;
  workers: number;
  jobRatio: number | null;
  typeLabel: string;
};

export type DongCommercialRentItem = {
  name: string;
  quarter: string;
  smallRent: number | null;
  largeRent: number | null;
  complexRent: number | null;
  smallVacancy: number | null;
  largeVacancy: number | null;
  complexVacancy: number | null;
};

export type DongEconomyContext = {
  source?: SgisDongEconomyFile | null;
  rentFailed?: boolean;
  sgis: DongSgisEconomy | null;
  rents: DongCommercialRentItem[];
};

let sgisCache: SgisDongEconomyFile | null = null;
let sgisInflight: Promise<SgisDongEconomyFile | null> | null = null;
let rentCache: CommercialRentFeature[] | null = null;
let rentInflight: Promise<CommercialRentFeature[] | null> | null = null;

function loadSgis(): Promise<SgisDongEconomyFile | null> {
  if (sgisCache) return Promise.resolve(sgisCache);
  if (sgisInflight) return sgisInflight;
  sgisInflight = fetchJson<SgisDongEconomyFile>("/data/sgis-census/dong-economy-2024.json", {
    signal: new AbortController().signal,
    timeout: 15000,
    error: "SGIS 종사자 자료 조회 실패",
  })
    .then((d) => {
      sgisCache = d?.version === 1 ? d : null;
      return sgisCache;
    })
    .catch(() => null)
    .finally(() => {
      sgisInflight = null;
    });
  return sgisInflight;
}

function loadRents(): Promise<CommercialRentFeature[] | null> {
  if (rentCache) return Promise.resolve(rentCache);
  if (rentInflight) return rentInflight;
  rentInflight = fetchJson<FeatureCollection<Polygon | MultiPolygon, Record<string, unknown>>>(
    "/data/national-commercial-rents-2024q3-2026q2.geojson",
    {
      signal: new AbortController().signal,
      timeout: 15000,
      error: "상가 임대료 자료 조회 실패",
    },
  )
    .then((fc) => {
      rentCache = Array.isArray(fc?.features) ? (fc.features as CommercialRentFeature[]) : [];
      return rentCache;
    })
    .catch(() => null)
    .finally(() => {
      rentInflight = null;
    });
  return rentInflight;
}

function classifyJobRatio(ratio: number | null): string {
  if (ratio === null) return "자료 없음";
  if (ratio >= 2.0) return "업무 중심 상권";
  if (ratio >= 1.1) return "직장인 우세 상권";
  if (ratio >= 0.7) return "직주 균형 상권";
  return "주거 중심 상권";
}

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

function vacancyOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v / 10 : null;
}

function overlapsDong(dongFeature: DongFeature, rentFeature: CommercialRentFeature): boolean {
  const [dw, ds, de, dn] = ringBounds(polygonsOf(dongFeature.geometry).map(([shell]) => shell));
  const rentPolys = polygonsOf(rentFeature.geometry);
  const [rw, rs, re, rn] = ringBounds(rentPolys.map(([shell]) => shell));
  if (re < dw || rw > de || rn < ds || rs > dn) return false;

  const locateInDong = createPolygonLocator([dongFeature.geometry]);
  const rcx = (rw + re) / 2;
  const rcy = (rs + rn) / 2;
  if (locateInDong(rcx, rcy) === 0) return true;
  for (const [shell] of rentPolys) {
    const step = Math.max(1, Math.floor(shell.length / 12));
    for (let i = 0; i < shell.length; i += step) {
      if (locateInDong(shell[i][0], shell[i][1]) === 0) return true;
    }
  }
  const locateInRent = createPolygonLocator([rentFeature.geometry]);
  if (locateInRent((dw + de) / 2, (ds + dn) / 2) === 0) return true;
  return false;
}

/**
 * Lazily loads SGIS 2024 workers/businesses (job-to-resident ratio) and overlapping
 * major commercial district rent/vacancy rates for any scope (dong, area, or region).
 */
export function useDongEconomyContext(
  feature: DongFeature | null,
  dongPopulation: number | null,
  targetCodes?: string[],
  includeRents = true,
): { context: DongEconomyContext | null; loading: boolean } {
  const code = feature?.properties.code ?? null;
  const codesKey = code ? JSON.stringify([code, targetCodes, includeRents]) : null;
  const [state, setState] = useState<{ key: string; context: DongEconomyContext } | null>(null);

  useEffect(() => {
    if (!feature || !code || !codesKey) return;
    let cancelled = false;
    const codes = targetCodes && targetCodes.length > 0 ? targetCodes : [code];

    Promise.all([loadSgis(), includeRents ? loadRents() : Promise.resolve(null)]).then(
      ([sgisFile, rentFeatures]) => {
        if (cancelled) return;

        let sgis: DongSgisEconomy | null = null;
        if (sgisFile) {
          let businesses = 0;
          let workers = 0;
          let sgisPop = 0;
          let found = false;
          for (const c of codes) {
            const entry = sgisFile.dongs[c];
            if (!entry) continue;
            found = true;
            businesses += entry[0];
            workers += entry[1];
            sgisPop += entry[2];
          }
          if (found) {
            const denom = sgisPop > 0 ? sgisPop : (dongPopulation ?? 0);
            const jobRatio = denom > 0 ? workers / denom : null;
            sgis = {
              year: sgisFile.year,
              businesses,
              workers,
              jobRatio,
              typeLabel: classifyJobRatio(jobRatio),
            };
          }
        }

        const rents: DongCommercialRentItem[] = [];
        if (rentFeatures && includeRents) {
          for (const rf of rentFeatures) {
            if (!overlapsDong(feature, rf)) continue;
            const p = rf.properties;
            rents.push({
              name: String(p.name ?? ""),
              quarter: "2026.2Q",
              smallRent: numOrNull(p.small_2026q2),
              largeRent: numOrNull(p.large_2026q2),
              complexRent: numOrNull(p.complex_2026q2),
              smallVacancy: vacancyOrNull(p.vacancy_small_2026q2),
              largeVacancy: vacancyOrNull(p.vacancy_large_2026q2),
              complexVacancy: vacancyOrNull(p.vacancy_complex_2026q2),
            });
            if (rents.length >= 3) break;
          }
        }

        setState({
          key: codesKey,
          context: { sgis, rents, source: sgisFile, rentFailed: includeRents && !rentFeatures },
        });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [feature, code, codesKey, dongPopulation, targetCodes, includeRents]);

  const current = codesKey && state?.key === codesKey ? state.context : null;
  return { context: current, loading: !!codesKey && !current };
}
