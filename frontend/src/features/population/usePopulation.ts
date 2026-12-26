import { useEffect, useState } from "react";
import type { DongBoundaries } from "../dong/dongStatistics";
import { fetchJson } from "../../lib/fetchJson";
import { isFeatureCollection } from "../../lib/geo";
import {
  expandPopulationSummary,
  validPopulationDataset,
  validPopulationSummary,
} from "./population";
import type { PopulationDataset, PopulationSummaryDataset } from "./population";

type LoadedPopulationState = {
  regionId: string;
  attempt: number;
  data?: PopulationDataset;
  boundaries?: DongBoundaries;
  isFull?: boolean;
  error?: string;
};

/**
 * 2-tier population loader:
 * 1) Initially fetches the compact `{regionId}-summary.json` (~60-82 KB compressed)
 *    which covers the report panel, SEMAS density, 19-year trend chart, and latest-month map layer.
 * 2) Lazily upgrades to the full 227-month `{regionId}.json` only when `needHistoryForMap` is true
 *    and `requestedMonth` differs from the dataset's latest month (e.g. timeline scrubbing / playback).
 */
export function usePopulation(
  enabled: boolean,
  regionId: string,
  requestedMonth?: string | null,
  needHistoryForMap = false,
) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadedPopulationState | null>(null);

  // Tier 1: Lightweight summary + dong boundaries
  useEffect(() => {
    if (!enabled || !regionId) return;
    const controller = new AbortController();
    Promise.all([
      fetchJson<PopulationSummaryDataset>(`/data/population/${regionId}-summary.json`, {
        signal: controller.signal,
        timeout: 20000,
        error: "인구 자료를 불러오지 못했습니다.",
      }),
      fetchJson<DongBoundaries>(`/data/dongs/${regionId}-20261001.geojson`, {
        signal: controller.signal,
        timeout: 20000,
        error: "행정동 경계를 불러오지 못했습니다.",
      }),
    ])
      .then(([summary, boundaries]) => {
        if (controller.signal.aborted) return;
        if (
          !isFeatureCollection(
            boundaries,
            ["Polygon", "MultiPolygon"],
            (p) => !!p?.code && !!p.fullName,
          ) ||
          !validPopulationSummary(summary, regionId, boundaries)
        ) {
          throw new Error("인구 자료와 경계의 형식이 맞지 않습니다.");
        }
        setState({
          regionId,
          attempt,
          data: expandPopulationSummary(summary),
          boundaries,
          isFull: false,
        });
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setState({
            regionId,
            attempt,
            error: reason instanceof Error ? reason.message : "인구 자료 조회 실패",
          });
        }
      });
    return () => controller.abort();
  }, [enabled, regionId, attempt]);

  const current =
    enabled && state?.regionId === regionId && state.attempt === attempt ? state : null;
  const latestMonth = current?.data?.months.at(-1) ?? null;
  const needsFull = Boolean(
    enabled &&
      needHistoryForMap &&
      requestedMonth &&
      latestMonth &&
      requestedMonth !== latestMonth,
  );

  // Tier 2: On-demand full 227-month history upgrade for historical playback / scrubbing
  useEffect(() => {
    if (!needsFull || !current?.boundaries || current.isFull) return;
    const boundaries = current.boundaries;
    const controller = new AbortController();
    fetchJson<PopulationDataset>(`/data/population/${regionId}.json`, {
      signal: controller.signal,
      timeout: 25000,
      error: "과거 인구 시계열 자료를 불러오지 못했습니다.",
    })
      .then((fullData) => {
        if (controller.signal.aborted) return;
        if (!validPopulationDataset(fullData, regionId, boundaries)) {
          throw new Error("인구 자료와 경계의 형식이 맞지 않습니다.");
        }
        setState((prev) =>
          prev && prev.regionId === regionId && prev.attempt === attempt
            ? { ...prev, data: fullData, isFull: true, error: undefined }
            : prev,
        );
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setState((prev) =>
            prev && prev.regionId === regionId && prev.attempt === attempt
              ? {
                  ...prev,
                  error: reason instanceof Error ? reason.message : "과거 인구 자료 조회 실패",
                }
              : prev,
          );
        }
      });
    return () => controller.abort();
  }, [needsFull, current?.boundaries, current?.isFull, regionId, attempt]);

  return {
    data: current?.data ?? null,
    boundaries: current?.boundaries ?? null,
    ready: Boolean(current?.data && (!needsFull || current.isFull)),
    error: current?.error ?? "",
    retry: () => setAttempt((v) => v + 1),
  };
}
