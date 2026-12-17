import { useEffect, useState } from "react";
import type { DongBoundaries } from "./dongStatistics";
import { fetchJson } from "../../lib/fetchJson";
import { validPermitMetricsDataset } from "./permitMetrics";
import type { PermitMetricsDataset } from "./permitMetrics";

/** 지역별 사전 집계된 행정동 인허가 원장 지표(영업 점포·회전율·생존율·세부 업태)를 불러옵니다. */
export function usePermitMetrics(
  enabled: boolean,
  regionId: string,
  boundaries?: DongBoundaries | null,
) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    regionId: string;
    attempt: number;
    data?: PermitMetricsDataset;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !regionId) return;
    const controller = new AbortController();
    fetchJson<PermitMetricsDataset>(`/data/permit-metrics/${regionId}.json`, {
      signal: controller.signal,
      timeout: 20000,
      error: "동별 인허가 원장 지표를 불러오지 못했습니다.",
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!validPermitMetricsDataset(data, regionId)) {
          throw new Error("동별 인허가 원장 지표 형식이 올바르지 않습니다.");
        }
        setState({ regionId, attempt, data });
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setState({
            regionId,
            attempt,
            error: reason instanceof Error ? reason.message : "동별 원장 지표 조회 실패",
          });
        }
      });
    return () => controller.abort();
  }, [enabled, regionId, attempt]);

  const current =
    enabled && state?.regionId === regionId && state.attempt === attempt ? state : null;
  const data =
    current?.data && (!boundaries || validPermitMetricsDataset(current.data, regionId, boundaries))
      ? current.data
      : null;
  const error =
    current?.error ||
    (current?.data && boundaries && !data ? "원장 지표와 행정동 경계의 버전이 맞지 않습니다." : "");

  return {
    data,
    error,
    retry: () => setAttempt((v) => v + 1),
  };
}
