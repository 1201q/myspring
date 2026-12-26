import { useEffect, useState } from "react";
import type { DongBoundaries } from "./dongStatistics";
import { fetchJson } from "../../lib/fetchJson.ts";
import { validSemasStoresDataset, type SemasStoresDataset } from "./semasStores.ts";

/** 지역별 소진공 상가(상권)정보 현재 영업 상가 스냅샷을 불러옵니다. */
export function useSemasStores(
  enabled: boolean,
  regionId: string,
  boundaries?: DongBoundaries | null,
) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    attempt: number;
    regionId: string;
    data?: SemasStoresDataset;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !regionId) return;
    const controller = new AbortController();
    fetchJson<SemasStoresDataset>(`/data/semas-stores/${regionId}.json`, {
      signal: controller.signal,
      timeout: 20000,
      error: "소진공 상가 스냅샷을 불러오지 못했습니다.",
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!validSemasStoresDataset(data, regionId)) {
          throw new Error("소진공 상가 스냅샷 형식이 올바르지 않습니다.");
        }
        setState({ regionId, attempt, data });
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setState({
            attempt,
            regionId,
            error: reason instanceof Error ? reason.message : "소진공 상가 조회 실패",
          });
        }
      });
    return () => controller.abort();
  }, [enabled, regionId, attempt]);

  const current = enabled && state?.regionId === regionId && state.attempt === attempt ? state : null;
  const data =
    current?.data && (!boundaries || validSemasStoresDataset(current.data, regionId, boundaries))
      ? current.data
      : null;
  return {
    data,
    loading: enabled && !!regionId && !current,
    error: current?.error ?? (current?.data && !data ? "소진공 상가 자료와 행정동 경계가 맞지 않습니다." : ""),
    retry: () => setAttempt((n) => n + 1),
  };
}
