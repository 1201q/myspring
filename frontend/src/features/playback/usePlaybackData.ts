import { useCallback, useEffect, useState } from "react";
import {
  loadRegionDataset,
  loadRegions,
  lastAvailableMonth,
  upgradeRegionDataset,
  type Dataset,
  type LoadProgress,
  type Region,
} from "../../data/nationalPlaybackData.ts";
import { loadRegionBoundaries, type RegionBoundaries } from "../../data/regionBoundaries.ts";
import { loadSigungu, type SigunguBoundaries } from "../../data/sigungu.ts";

const initialProgress: LoadProgress = {
  stage: "preparing",
  bytes: 0,
  total: 0,
};

export function usePlaybackData(initial?: {
  regionId?: string;
  monthIndex?: number | null;
  unit?: number;
}) {
  const [regions, setRegions] = useState<Region[]>([]);
  const [regionId, setRegionId] = useState(initial?.regionId || "seoul");
  const [boundaries, setBoundaries] = useState<RegionBoundaries | null>(null);
  const [boundaryError, setBoundaryError] = useState("");
  const [boundaryAttempt, setBoundaryAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Dataset | null>(null);
  const data = loaded?.manifest.regionId === regionId ? loaded : null;
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<LoadProgress>(initialProgress);
  const [month, setMonth] = useState<number | null>(initial?.monthIndex ?? null);
  const [fullRequestedRegion, setFullRequestedRegion] = useState<string | null>(() =>
    initial?.unit === 0 ? initial.regionId || "seoul" : null,
  );
  const [upgrading, setUpgrading] = useState(false);
  const [sigungu, setSigungu] = useState<{ regionId: string; data: SigunguBoundaries } | null>(
    null,
  );
  const [sigunguError, setSigunguError] = useState("");
  const [sigunguAttempt, setSigunguAttempt] = useState(0);
  const selectedRegion = regions.find((r) => r.id === regionId);
  const sigunguData = sigungu?.regionId === regionId ? sigungu.data : null;
  const max = data ? lastAvailableMonth(data.manifest) : 0,
    min = data?.manifest.minMonth ?? 0;
  const currentMonth = Math.max(min, Math.min(max, month ?? min));

  const selectRegion = useCallback((id: string) => {
    setError("");
    setProgress(initialProgress);
    setLoaded(null);
    setUpgrading(false);
    setFullRequestedRegion(null);
    setRegionId(id);
  }, []);

  const ensureFullHistory = useCallback(() => {
    setFullRequestedRegion(regionId);
  }, [regionId]);

  useEffect(() => {
    const controller = new AbortController();
    loadRegionBoundaries(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setBoundaries(result);
          setBoundaryError("");
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setBoundaryError(reason instanceof Error ? reason.message : "지역 선택 경계 조회 실패");
      });
    return () => controller.abort();
  }, [boundaryAttempt]);

  useEffect(() => {
    if (regions.length) return;
    const controller = new AbortController();
    loadRegions(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setRegions(result);
          setError("");
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : "재생 지역 목록 조회 실패");
      });
    return () => controller.abort();
  }, [regions.length, attempt]);

  useEffect(() => {
    if (!selectedRegion) return;
    const controller = new AbortController();
    loadSigungu(regionId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setSigungu({ regionId, data: result });
        setSigunguError("");
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setSigunguError(reason instanceof Error ? reason.message : "시군구 경계 조회 실패");
      });
    return () => controller.abort();
  }, [selectedRegion, regionId, sigunguAttempt]);

  // Tier 1: Fast initial load (recent ~12 months binary from R2 CDN, ~350KB)
  useEffect(() => {
    if (!selectedRegion || data) return;
    const controller = new AbortController();
    const preferRecent = fullRequestedRegion !== regionId;
    loadRegionDataset(
      regionId,
      controller.signal,
      (value) => {
        if (!controller.signal.aborted) setProgress(value);
      },
      { preferRecent },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoaded(result);
        const last = lastAvailableMonth(result.manifest);
        setMonth((value) => Math.max(result.manifest.minMonth, Math.min(last, value ?? last)));
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : "재생 데이터 조회 실패");
      });
    return () => controller.abort();
  }, [selectedRegion, regionId, attempt, data, fullRequestedRegion]);

  // Tier 2: On-demand full 36-year upgrade when user enters 누적, plays, or seeks into history
  useEffect(() => {
    if (!data || data.tier === "full" || fullRequestedRegion !== regionId) return;
    const controller = new AbortController();
    const manifest = data.manifest;
    let active = true;
    queueMicrotask(() => {
      if (active) setUpgrading(true);
    });
    upgradeRegionDataset(manifest, controller.signal, (value) => {
      if (!controller.signal.aborted) setProgress(value);
    })
      .then((fullDataset) => {
        if (controller.signal.aborted) return;
        setLoaded(fullDataset);
        setUpgrading(false);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setUpgrading(false);
          setError(reason instanceof Error ? reason.message : "전체 재생 데이터 조회 실패");
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [data, fullRequestedRegion, regionId, attempt]);

  return {
    regions,
    regionId,
    selectedRegion,
    selectRegion,
    boundaries,
    boundaryError,
    sigunguData,
    sigunguError,
    data,
    upgrading: upgrading && data?.tier === "recent",
    ensureFullHistory,
    error,
    progress,
    min,
    max,
    currentMonth,
    requestedMonth: month,
    setMonth,
    retry: () => {
      setError("");
      setProgress(initialProgress);
      setUpgrading(false);
      setAttempt((value) => value + 1);
    },
    retryBoundaries: () => setBoundaryAttempt((value) => value + 1),
    retrySigungu: () => setSigunguAttempt((value) => value + 1),
  };
}
