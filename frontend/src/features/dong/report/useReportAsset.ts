import { useEffect, useState } from "react";
import type { NationalTotals, ScopeInput } from "./benchmarks";
import { assetPath, validAsset, type RegionalAsset } from "./reportAssets";
import { fetchJson } from "../../../lib/fetchJson";

const cache = new Map<string, unknown>();
export function useReportAsset<T extends NationalTotals | RegionalAsset>(
  input: ScopeInput,
  national: boolean,
  enabled: boolean,
) {
  const path = assetPath(input, national);
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ path: string; attempt: number; data?: T }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const payload =
          cache.get(path) ??
          (await fetchJson(new URL(path, location.href), {
            signal: controller.signal,
            timeout: 12000,
            error: "리포트 추가 자료 조회 실패",
          }));
        if (controller.signal.aborted) return;
        if (!validAsset(payload, input, national)) throw Error("자료 버전 불일치");
        if (cache.size >= 12) cache.delete(cache.keys().next().value!);
        cache.set(path, payload);
        set({ path, attempt, data: payload as T });
      } catch {
        if (!controller.signal.aborted) set({ path, attempt });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, attempt, input, national, enabled]);
  const current = enabled && result?.path === path && result.attempt === attempt ? result : null;
  return {
    data: current?.data,
    failed: !!current && !current.data,
    retry: () => retry((a) => a + 1),
  };
}
