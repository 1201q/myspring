import { useEffect, useMemo, useRef, useState } from "react";
import type { Dataset } from "../../data/nationalPlaybackData";
import type { DongBoundaries, DongDetail, DongResult } from "./dongStatistics";
import { fetchJson } from "../../lib/fetchJson";
import { isFeatureCollection } from "../../lib/geo";

/** Worker에서 지역의 점을 행정동에 배정합니다. 동별 레이어를 켜거나 시군구를 고르면 동작합니다. */
export function useDongStatistics(
  enabled: boolean,
  data: Dataset | null,
  from: number,
  to: number,
  codes: number[],
  /** Code of the dong whose 12 months the map card shows, or null. */
  detailCode: string | null = null,
  includeTemporary = true,
) {
  const worker = useRef<Worker | null>(null),
    request = useRef(0);
  const datasetKey = data ? `${data.manifest.regionId}:${data.manifest.version}:${data.tier}` : "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    datasetKey: string;
    attempt: number;
    boundaries: DongBoundaries;
    ready: boolean;
    assignments: Int32Array[] | null;
  } | null>(null);
  const [result, setResult] = useState<{
    datasetKey: string;
    attempt: number;
    key: string;
    value: DongResult;
  } | null>(null);
  const [error, setError] = useState<{
    datasetKey: string;
    attempt: number;
    message: string;
  } | null>(null);
  const key = JSON.stringify([from, to, codes, includeTemporary]);
  const detailRequest = useRef(0);
  const [detail, setDetail] = useState<{
    datasetKey: string;
    key: string;
    value: DongDetail;
  } | null>(null);
  useEffect(() => {
    if (!enabled || !data) return;
    const controller = new AbortController();
    let activeWorker: Worker | undefined;
    const fail = (message: string) => setError({ datasetKey, attempt, message });
    async function initialize() {
      const boundaries = await fetchJson<DongBoundaries>(
        `/data/dongs/${data!.manifest.regionId}-20261001.geojson`,
        { signal: controller.signal, timeout: 20000, error: "행정동 경계를 불러오지 못했습니다." },
      );
      if (
        !isFeatureCollection(
          boundaries,
          ["Polygon", "MultiPolygon"],
          (p) => !!p?.code && !!p.fullName,
        )
      )
        throw new Error("행정동 경계 형식이 올바르지 않습니다.");
      if (controller.signal.aborted) return;
      const source = data!;
      activeWorker = new Worker(new URL("./dongStatistics.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = activeWorker;
      setState({
        datasetKey,
        attempt,
        boundaries,
        ready: false,
        assignments: null,
      });
      activeWorker.onmessage = (event) => {
        if (controller.signal.aborted) return;
        if (event.data.type === "ready") {
          setState({
            datasetKey,
            attempt,
            boundaries,
            ready: true,
            assignments: event.data.assignments,
          });
          setError(null);
        } else if (event.data.type === "error") fail(event.data.message);
        else if (event.data.type === "detail" && event.data.request === detailRequest.current)
          setDetail({ datasetKey, key: event.data.key, value: event.data.detail });
        else if (event.data.type === "result" && event.data.request === request.current)
          setResult({
            datasetKey,
            attempt,
            key: event.data.key,
            value: event.data.result,
          });
      };
      activeWorker.onerror = () => {
        if (!controller.signal.aborted)
          fail("행정동 집계 중 오류가 발생했습니다. 다시 시도해 주세요.");
      };
      activeWorker.postMessage({
        type: "init",
        boundaries,
        points: [source.open, source.close],
        min: source.manifest.minMonth,
        max: source.manifest.maxMonth,
        categories: source.manifest.categories.length,
      });
    }
    initialize().catch((reason) => {
      if (!controller.signal.aborted)
        fail(reason instanceof Error ? reason.message : "행정동 조회 실패");
    });
    return () => {
      controller.abort();
      activeWorker?.terminate();
      if (worker.current === activeWorker) worker.current = null;
    };
  }, [enabled, data, datasetKey, attempt]);
  useEffect(() => {
    if (
      !enabled ||
      !state?.ready ||
      state.datasetKey !== datasetKey ||
      state.attempt !== attempt ||
      !worker.current
    )
      return;
    worker.current.postMessage({
      type: "query",
      request: ++request.current,
      key,
      from,
      to,
      codes,
      includeTemporary,
    });
  }, [enabled, state, datasetKey, from, to, codes, includeTemporary, key, attempt]);
  const detailDong = useMemo(() => {
    if (!detailCode || !state) return null;
    const index = state.boundaries.features.findIndex((f) => f.properties.code === detailCode);
    return index < 0 ? null : index;
  }, [detailCode, state]);
  const detailKey = JSON.stringify([detailDong, to, codes, includeTemporary]);
  useEffect(() => {
    if (
      detailDong === null ||
      !enabled ||
      !state?.ready ||
      state.datasetKey !== datasetKey ||
      state.attempt !== attempt ||
      !worker.current
    )
      return;
    worker.current.postMessage({
      type: "detail",
      request: ++detailRequest.current,
      key: detailKey,
      dong: detailDong,
      to,
      codes,
      includeTemporary,
    });
  }, [detailDong, detailKey, enabled, state, datasetKey, attempt, to, codes, includeTemporary]);
  const current =
    enabled &&
    data &&
    from >= data.loadedMinMonth &&
    state?.datasetKey === datasetKey &&
    result?.datasetKey === datasetKey &&
    result.attempt === attempt &&
    result.key === key
      ? result.value
      : null;
  const live = enabled && state?.datasetKey === datasetKey && state.attempt === attempt;
  return {
    boundaries: live ? state.boundaries : null,
    result: current,
    /** 12 months of `detailDong` for the current period and filter. */
    detail:
      data &&
      Math.max(data.manifest.minMonth, to - 11) >= data.loadedMinMonth &&
      detailDong !== null &&
      detail?.datasetKey === datasetKey &&
      detail.key === detailKey
        ? detail.value
        : null,
    /** Worker가 모든 점을 배정한 뒤의 점별 동 인덱스(개업, 폐업). 시군구 필터에 씁니다. */
    assignments: live ? state.assignments : null,
    error:
      enabled && error?.datasetKey === datasetKey && error.attempt === attempt ? error.message : "",
    retry: () => setAttempt((v) => v + 1),
  };
}
