import { onSearchArrival, planCamera, type CameraState } from "./mapCamera";
import type { DockKey, FillKey, LayerKey } from "../../ui/layers";
import { buildUrlSearch, type InitialUrlState } from "../../lib/urlState";
import { restoreScope } from "./restoreScope";
import { useInvalidLinkNotice } from "./useInvalidLinkNotice";
import { buildScopeReport } from "../dong/dongReport";
import { buildPreviewFlow } from "../dong/report/reportModel";
import { previewSearch, reportDepth, useReportNavigation } from "../dong/report/useReportNavigation";
import { useIsMobile } from "../../ui/useIsMobile";
import { buildScopeSemasSummary } from "../dong/semasStores";
import { useSemasStores } from "../dong/useSemasStores";
import { releaseUrl, syncUrl } from "../../lib/syncUrl";
import { useDongEconomyContext } from "../dong/useDongEconomyContext";
import { useDongInfraSummary } from "../dong/useDongInfraSummary";
import DongReportDrawer, { ReportHeaderActions } from "../dong/DongReportDrawer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  usePlaybackOverlays,
  AREA_HIGHLIGHTS,
  DONG_BACKGROUND,
  DONG_BORDER,
} from "./usePlaybackOverlays";
import { usePlaybackData } from "./usePlaybackData";
import { useAreaCounts } from "./useAreaCounts";
import { useVisibleLocations } from "./useVisibleLocations";
import { playbackPicking } from "./playbackPicking";
import { businessLayers, pointOpacityAtZoom, selectModePointOpacity } from "./businessLayers";
import { regionLayers, selectableAreasOf, selectableDongsOf } from "./regionLayers";
import { regionLabels } from "./regionLabels";
import { useRegionLabels } from "./useRegionLabels";
import { placeLayers, type PlaceCard } from "./placeLayers";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { DataFilterExtension } from "@deck.gl/extensions";
import type { GeoJSONSource, Map as LibreMap } from "maplibre-gl";
import type { LoadProgress } from "../../data/nationalPlaybackData";
import type { Business } from "../../data/business";
import type { LocationGroup } from "../business/locationGroups";
import { useDongStatistics } from "../dong/useDongStatistics";
import { dongClass, dongColor } from "../dong/dongStatistics";
import { DongCard, DongLegend, DongMetricMenu, DongRank } from "../dong/DongParts";
import type { DongRow } from "../dong/DongParts";
import { usePermitMetrics } from "../dong/usePermitMetrics";
import { usePopulation } from "../population/usePopulation";
import {
  aggregatePermitMetrics,
  dongLedgerClass,
  dongLedgerColor,
  dongLedgerMapValue,
  dongLedgerScale,
  formatLedgerMetric,
  matchingLeafCodes,
} from "../dong/permitMetrics";
import type { DongLedgerSummary, DongMetric } from "../dong/permitMetrics";
import { MAP_PALETTE } from "../../lib/theme";
import type { Theme } from "../../lib/theme";
import RankPanel from "../../ui/RankPanel";
import type { RankTab } from "../../ui/RankPanel";
import { MobileQuickActions } from "../../ui/LayerPanel";
import { usePlaybackScope } from "./usePlaybackScope";
import BizRank from "./BizRank";
import MapCard from "../../ui/MapCard";
import type { PlaybackView } from "../../app/playbackView";
import cardStyles from "../../ui/MapCard.module.css";
import PopulationCard from "../population/PopulationCard";
import { Grid3x3 } from "lucide-react";
import { createPolygonLocator, polygonsOf, ringBounds } from "../../lib/geo";
import { rgb } from "../../lib/theme";
import type { MapPalette } from "../../lib/theme";
import {
  DEFAULT_LAYER_STYLES,
  resolveBizColors,
  resolveDongRamp,
  resolveStatRamp,
  type LayerStyles,
} from "../../ui/layerStyles";
import styles from "./NationalPlayback.module.css";
import FilterCapsule, { type DongFeature } from "../../ui/FilterCapsule";
import type { PlaceSearchItem } from "../../data/placeSearch";
import {
  displayCategoryById,
  displayCategoryForLeaf,
  resolveManifestCodes,
} from "../../data/displayCategories";
import type { DisplayCategory } from "../../data/displayCategories";
import { areaBounds, dongInArea, areaOptions } from "../../data/sigungu";
import PlaybackBar, { PlaybackBarLoading } from "./PlaybackBar";
import { activitySeries, buildAnnualFlowSeries, formatMonth, monthYear } from "./playbackSeries";
import Toast from "../../ui/Toast";
import { MapNote, RankSkeleton } from "../../ui/States";
import { sumRange } from "../../lib/monthlyCounts";
import { formatCount, formatDelta } from "../../lib/format";
import { slidingIndicator } from "../../lib/slidingIndicator";
import { createPortal } from "react-dom";
import SchoolOverlay from "../schools/SchoolOverlay";
import HospitalOverlay from "../hospitals/HospitalOverlay";
import TraditionalMarketOverlay from "../markets/TraditionalMarketOverlay";
import CultureOverlay from "../culture/CultureOverlay";

import { PopulationDetails, default as PopulationPanel } from "../population/PopulationPanel";
import { populationColor, populationValue } from "../population/population";
import type { PopulationMetric } from "../population/population";
import statParts from "../../ui/StatParts.module.css";
import { StatHead, When } from "../../ui/StatParts";
import SgisGridPanel, { SgisGridDetails } from "../sgis/SgisGridPanel";
import {
  formatSgisValue,
  jobRatioLabel,
  SGIS_METRICS,
  useSgisGrid,
} from "../sgis/sgisGrid";

type Props = {
  initialUrl?: InitialUrlState;
  activeFillLayer?: FillKey | null;
  activeLayer: DockKey | null;
  showFill: boolean;
  layerStyles?: LayerStyles;
  onDongSequentialChange?: (sequential: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  regionSelectMode?: boolean;
  onRegionSelectModeChange?: (active: boolean) => void;
  onExitRegionSelectMode?: () => void;
  gpsTarget?: { lng: number; lat: number; seq: number } | null;
  showMarkets: boolean;
  muteFill: boolean;
  /** 동별 증감 레이어 켜짐(레이어 시트에서). */
  showDongs: boolean;
  showElevation: boolean;
  showPopulation: boolean;
  populationDock: HTMLElement | null;
  showSchools: boolean;
  showHospitals: boolean;
  showTraditionalMarkets: boolean;
  showCulture: boolean;
  /** 순위 패널 켜짐(레이어 패널에서). */
  showRanks: boolean;
  rankOpen?: boolean;
  onRankOpenChange?: (open: boolean) => void;
  layerOpen?: boolean;
  mobileRankOpen?: boolean;
  onMobileRankOpenChange?: (open: boolean) => void;
  mobileLayerOpen?: boolean;
  onMobileLayerOpenChange?: (open: boolean) => void;
  activeLayerCount?: number;
  menuSlots?: Partial<Record<LayerKey, HTMLDivElement | null>>;
  /** 한시·단기(축제·행사 등) 기록을 지도·집계에 포함할지 여부. */
  includeTemporary: boolean;
  /** 순위 패널 탭: 업종은 늘, 동·역·상권은 그 레이어가 켜졌을 때. */
  rankTabs: RankTab[];
  rankTab: RankTab;
  onRankTab: (tab: RankTab) => void;
  /** 역·상권 탭 본문. 그 레이어의 주인이 포털로 목록을 넣습니다. */
  rankBodyRef: (el: HTMLDivElement | null) => void;
  /** 동별 증감 탭이 보일 때의 정보 독 본문. 범례와 상세를 여기에 그립니다. */
  dongDock: HTMLElement | null;
  theme: Theme;
  onRegionChange: (id: string) => void;
  onViewChange: (view: PlaybackView) => void;
  onHoverLocation: (group: LocationGroup | null, x: number, y: number) => void;
  map: LibreMap | null;
  zoom: number;
  category: string;
  categories: readonly DisplayCategory[];
  categoryError: string;
  onCategoryChange: (value: string) => void;
  onRetryCategories: () => void;
  onSelectLocation: (
    ids: number[],
    position?: [number, number],
    point?: { x: number; y: number },
  ) => void;
  onClearSelection: () => void;
};
function rgba([r, g, b, alpha]: [number, number, number, number]) {
  return `rgba(${r}, ${g}, ${b}, ${alpha / 255})`;
}

function progressLabel(value: LoadProgress, name: string): { text: string; percent?: number } {
  if (value.stage === "preparing")
    return { text: `${name} 재생 자료 준비 중 · 처음에는 몇 분 걸릴 수 있습니다` };
  if (value.stage === "decoding") return { text: `${name} 기록을 지도에 놓는 중` };
  const mb = (bytes: number) => (bytes / 1048576).toFixed(1);
  return {
    text: `${name} 재생 자료 내려받는 중 · ${mb(value.bytes)} / ${mb(value.total)} MB`,
    percent: value.total ? Math.round((value.bytes / value.total) * 100) : 100,
  };
}
export default function NationalPlayback({
  initialUrl,
  activeFillLayer = null,
  activeLayer,
  showFill,
  layerStyles = DEFAULT_LAYER_STYLES,
  onDongSequentialChange,
  onLoadingChange,
  regionSelectMode = false,
  onRegionSelectModeChange,
  onExitRegionSelectMode,
  gpsTarget,
  showMarkets,
  muteFill,
  showDongs,
  showElevation,
  showPopulation: populationEnabled,
  populationDock,
  showSchools,
  showHospitals,
  showTraditionalMarkets,
  showCulture,
  showRanks,
  rankOpen,
  onRankOpenChange,
  layerOpen,
  mobileRankOpen,
  onMobileRankOpenChange,
  mobileLayerOpen,
  onMobileLayerOpenChange,
  activeLayerCount = 0,
  menuSlots,
  includeTemporary,
  rankTabs,
  rankTab,
  onRankTab,
  rankBodyRef,
  dongDock,
  theme,
  map,
  onRegionChange,
  onViewChange,
  zoom,
  category,
  categories,
  categoryError,
  onCategoryChange,
  onRetryCategories,
  onSelectLocation,
  onClearSelection,
  onHoverLocation,
}: Props) {
  const {
    regions,
    regionId,
    selectedRegion,
    selectRegion,
    boundaries,
    boundaryError,
    sigunguData,
    sigunguError,
    data,
    upgrading,
    ensureFullHistory,
    error,
    progress,
    min,
    max,
    currentMonth,
    requestedMonth,
    setMonth,
    retry,
    retryBoundaries,
    retrySigungu,
  } = usePlaybackData(
    initialUrl
      ? {
          regionId: initialUrl.regionId,
          monthIndex: initialUrl.monthIndex,
          unit: initialUrl.unit,
        }
      : undefined,
  );
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [unit, setUnit] = useState(initialUrl?.unit ?? 1);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [dongMetric, setDongMetric] = useState<DongMetric>(initialUrl?.dongMetric ?? "net");
  const { area, reportDongCode, changeArea: selectArea, changeDong: selectDong, consumeSearchFit } =
    usePlaybackScope(regionId, sigunguData, initialUrl);
  useEffect(() => {
    onDongSequentialChange?.(dongMetric !== "net");
  }, [dongMetric, onDongSequentialChange]);
  const [populationMetric, setPopulationMetric] = useState<PopulationMetric>("population");
  // 지도 카드(MapCard): 동·읍면동·격자를 가리키면 미리보기, 누르면 고정.
  const [card, setCard] = useState<PlaceCard | null>(null);
  // 지역 시트에서 포인터나 포커스가 있는 시군구·행정동. 지도에서 배경색+보더로 강조합니다.
  const [previewArea, setPreviewArea] = useState<string | null>(null);
  const [previewDong, setPreviewDong] = useState<string | null>(null);
  const [regionSheet, setRegionSheet] = useState<{ open: boolean; drilledCode: string | null }>({
    open: false,
    drilledCode: null,
  });
  const prevSheetOpenRef = useRef(false);
  const handleRegionSheetChange = useCallback(
    (open: boolean, drilledCode: string | null) => {
      if (prevSheetOpenRef.current !== open) {
        prevSheetOpenRef.current = open;
        onRegionSelectModeChange?.(open);
      }
      setRegionSheet((prev) =>
        prev.open === open && prev.drilledCode === drilledCode ? prev : { open, drilledCode },
      );
    },
    [onRegionSelectModeChange],
  );
  const [hoveredAreaCode, setHoveredAreaCode] = useState<string | null>(null);
  const [hoveredDongCode, setHoveredDongCode] = useState<string | null>(null);
  const effectiveRegionSelectMode = regionSelectMode || regionSheet.open;
  const activeHoveredAreaCode = effectiveRegionSelectMode ? hoveredAreaCode : null;
  const activeHoveredDongCode = effectiveRegionSelectMode ? hoveredDongCode : null;
  useEffect(() => {
    if (effectiveRegionSelectMode) onClearSelection();
  }, [effectiveRegionSelectMode, onClearSelection]);
  const camera = useRef<CameraState | null>(null);
  const { overlay } = usePlaybackOverlays(map);
  const regionFeature = boundaries?.features.find((feature) => feature.properties.id === regionId);
  const name = selectedRegion?.name ?? "서울";
  const showLocationCounts = zoom >= 15;
  // A painted background needs contrast even when another legend tab is selected.
  const boostPoints = showFill || showMarkets;
  const basePointOpacity = pointOpacityAtZoom(zoom, boostPoints, !!activeLayer);
  const pointOpacity = effectiveRegionSelectMode
    ? Math.min(basePointOpacity, selectModePointOpacity(zoom))
    : basePointOpacity;
  const selectableBoundaries = useMemo(
    () =>
      boundaries && {
        ...boundaries,
        features: boundaries.features.filter((feature) => feature.properties.id !== regionId),
      },
    [boundaries, regionId],
  );
  const changeRegion = useCallback(
    (id: string, search?: { areaCode: string | null; dongCode: string | null }) => {
      if (id === regionId || !regions.some((region) => region.id === id)) return;
      const target = search && { regionId: id, areaCode: search.areaCode };
      if (search?.dongCode) selectDong(search.dongCode, target);
      else selectArea(search?.areaCode ?? null, target);
      setPlaying(false);
      setHoveredRegionId(null);
      onClearSelection();
      setPreviewArea(null);
      setPreviewDong(null);
      selectRegion(id);
      onRegionChange(id);
    },
    [regionId, regions, selectRegion, onClearSelection, onRegionChange, selectArea, selectDong],
  );
  const extensions = useMemo(
    () => [new DataFilterExtension({ filterSize: 1, categorySize: 2 })],
    [],
  );
  useEffect(() => {
    if (!map || !boundaries) return;
    // 선택 표시와 클릭 판정을 bbox가 아닌 같은 폴리곤으로 합니다.
    const layers = ["boundary_province", "boundary_province_halo"].filter((id) => map.getLayer(id));
    const previous = layers.map((id) => map.getLayoutProperty(id, "visibility"));
    layers.forEach((id) => map.setLayoutProperty(id, "visibility", "none"));
    return () => {
      layers.forEach((id, index) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", previous[index] ?? "visible");
      });
      map.getCanvas().style.cursor = "";
    };
  }, [map, boundaries]);
  const displayedMonth = data ? currentMonth : null;
  const from = unit === 0 ? min : Math.max(min, currentMonth - unit + 1);
  const codes = useMemo(
    () => resolveManifestCodes(data?.manifest.categories ?? [], category),
    [data, category],
  );
  const subCategoryFallbackNote = useMemo(() => {
    if (!category || !data) return undefined;
    const group = displayCategoryById(category);
    if (!group) return undefined;
    const leafSet = new Set(group.leafIds);
    const exactMatch = data.manifest.categories.some((c) => leafSet.has(c.id));
    return exactMatch
      ? undefined
      : "세부 업태는 원장 지표(영업 점포·회전율·생존율)에 반영됩니다. 재생 점과 순증은 대분류 기준입니다.";
  }, [category, data]);
  const areaFeature =
    (area?.regionId === regionId &&
      sigunguData?.features.find((feature) => feature.properties.code === area.code)) ||
    null;
  const [populationTab, setPopulationTab] = useState<"dong" | "grid">("dong");
  const showPopulation = populationEnabled && populationTab === "dong";
  const areaCode = areaFeature?.properties.code ?? null;
  useEffect(() => {
    onViewChange({ regionId, areaCode, month: displayedMonth });
  }, [regionId, areaCode, displayedMonth, onViewChange]);
  const hasSubScope = Boolean(areaCode || reportDongCode);
  const subScopeHistoryPending = Boolean(hasSubScope && data?.tier === "recent");
  const needsFullHistory = Boolean(
    data && data.tier === "recent" && (from < data.loadedMinMonth || playing || hasSubScope),
  );
  useEffect(() => {
    if (needsFullHistory) ensureFullHistory();
  }, [needsFullHistory, ensureFullHistory]);
  const areaChoices = useMemo(() => (sigunguData ? areaOptions(sigunguData) : []), [sigunguData]);
  const panelActive = Boolean(
    (showRanks && (rankOpen || mobileRankOpen)) || reportDongCode,
  );
  // 동별 Worker가 시군구 필터용 점 배정도 하므로, 둘 중 하나만 필요해도 돌립니다.
  const dongCardCode =
    card?.kind === "dong" && card.regionId === regionId && showDongs ? card.code : null;
  const detailTargetDong = reportDongCode ?? dongCardCode;
  const dong = useDongStatistics(
    showDongs || !!areaCode || panelActive,
    data,
    from,
    currentMonth,
    codes,
    detailTargetDong,
    includeTemporary,
  );
  const permitMetrics = usePermitMetrics(
    showDongs || panelActive,
    regionId,
    dong.boundaries,
  );
  const scopeLabel = useMemo(() => {
    if (!category) return "전체 업종";
    return displayCategoryById(category)?.name ?? category;
  }, [category]);
  const populationMonth = formatMonth(currentMonth).replace(".", "-");
  const requestedPopulationMonth =
    displayedMonth !== null ? formatMonth(displayedMonth).replace(".", "-") : null;
  const population = usePopulation(
    showPopulation || showDongs || panelActive,
    regionId,
    requestedPopulationMonth,
    showPopulation,
  );
  const reportBoundaries = dong.boundaries ?? population.boundaries;
  const reportDongFeature = useMemo(
    () =>
      reportDongCode && reportBoundaries
        ? (reportBoundaries.features.find((f) => f.properties.code === reportDongCode) ?? null)
        : null,
    [reportDongCode, reportBoundaries],
  );
  const semasStores = useSemasStores(panelActive, regionId, reportBoundaries);
  const populationMonthIndex = population.data?.months.indexOf(populationMonth) ?? -1;
  const populationFeatures = useMemo(() => {
    if (!population.boundaries || !population.data || !population.ready) return null;
    const dataset = population.data;
    const date = new Date(`${populationMonth}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 1);
    const previousIndex = dataset.months.indexOf(date.toISOString().slice(0, 7));
    return {
      ...population.boundaries,
      features: population.boundaries.features
        .filter(
          (feature) => !areaFeature || dongInArea(feature.properties.code, areaFeature.properties),
        )
        .map((feature) => {
          const rows = dataset.rows[feature.properties.code];
          const row = rows?.[populationMonthIndex] ?? null;
          // The previous observation must be the immediately preceding calendar month.
          const previous = rows?.[previousIndex] ?? null;
          return {
            ...feature,
            properties: {
              ...feature.properties,
              row,
              previous,
              value: populationValue(row, previous, populationMetric),
            },
          };
        }),
    };
  }, [
    population.boundaries,
    population.data,
    population.ready,
    areaFeature,
    populationMonthIndex,
    populationMonth,
    populationMetric,
  ]);
  const populationScale = useMemo(
    () =>
      Math.max(
        1,
        ...(populationFeatures?.features.map((f) => Math.abs(f.properties.value ?? 0)) ?? []),
      ),
    [populationFeatures],
  );
  const populationSelection =
    card?.kind === "population" && card.regionId === regionId
      ? populationFeatures?.features.find((f) => f.properties.code === card.code)?.properties
      : null;
  const { areaMask, areaFlags, monthlyCounts, areaPending, historyPending } = useAreaCounts(
    data,
    areaFeature,
    dong,
    includeTemporary,
    from,
    reportDongCode,
  );
  const periodReady = monthlyCounts !== null;
  const areaName = areaFeature
    ? reportDongFeature
      ? `${name} ${areaFeature.properties.label} ${reportDongFeature.properties.name}`
      : `${name} ${areaFeature.properties.label}`
    : reportDongFeature
      ? `${name} ${reportDongFeature.properties.name}`
      : name;
  const changeArea = useCallback(
    (code: string | null) => {
      selectArea(code);
      setPlaying(false);
      setPreviewArea(null);
      setPreviewDong(null);
      onClearSelection();
    },
    [selectArea, onClearSelection],
  );
  const changeDong = useCallback(
    (code: string | null, target?: { regionId: string; areaCode: string | null }) => {
      selectDong(code, target);
      setPlaying(false);
      setPreviewDong(null);
      setCard(null);
      onClearSelection();
      if (!code) {
        if (!target && areaFeature && map) {
          const [west, south, east, north] = areaBounds(areaFeature.geometry);
          map.fitBounds(
            [
              [west, south],
              [east, north],
            ],
            { padding: 60, duration: 600, maxZoom: 14 },
          );
        }
        return;
      }
      if (target) return;
      const feature = reportBoundaries?.features.find((f) => f.properties.code === code);
      if (feature && map) {
        const [west, south, east, north] = ringBounds(
          polygonsOf(feature.geometry).map(([shell]) => shell),
        );
        map.fitBounds(
          [
            [west, south],
            [east, north],
          ],
          { padding: 140, maxZoom: 14, duration: 500 },
        );
      }
    },
    [selectDong, areaFeature, reportBoundaries, map, onClearSelection],
  );
  useEffect(() => {
    if (!map || !selectedRegion) return;
    let gps;
    if (gpsTarget && gpsTarget.seq !== camera.current?.gpsSeq) {
      // Region metadata and polygon boundaries load independently.
      if (!boundaries && !boundaryError) return;
      const features = boundaries?.features ?? [];
      const locate = createPolygonLocator(features.map((f) => f.geometry));
      const id = features[locate(gpsTarget.lng, gpsTarget.lat)]?.properties.id;
      gps = { seq: gpsTarget.seq, regionId: regions.find((r) => r.id === id)?.id ?? null };
    }
    const { state, fit } = planCamera(camera.current, { regionId, areaCode }, gps);
    camera.current = state;
    if (gps?.regionId) {
      // oxlint-disable-next-line react/set-state-in-effect
      if (state.regionId !== regionId) changeRegion(state.regionId);
      else if (area) changeArea(null);
    }
    if (consumeSearchFit(areaCode, !!gps?.regionId)) return;
    if (!fit) return;
    if (fit === "area" && reportDongCode) return;
    const bbox = areaFeature ? areaBounds(areaFeature.geometry) : selectedRegion.bbox;
    if (fit === "region") map.resize();
    map.fitBounds(
      [
        [bbox[0], bbox[1]],
        [bbox[2], bbox[3]],
      ],
      { padding: fit === "region" ? 45 : 60, duration: 600, maxZoom: areaFeature ? 14 : 11 },
    );
  }, [
    map,
    selectedRegion,
    regions,
    gpsTarget,
    boundaries,
    boundaryError,
    regionId,
    area,
    areaCode,
    areaFeature,
    reportDongCode,
    consumeSearchFit,
    changeRegion,
    changeArea,
  ]);
  const ledgerPopulation = useMemo(() => {
    const dataset = population.data;
    if (!dataset || !dataset.months.length) {
      return { month: null as string | null, byDong: new Map<string, number | null>() };
    }
    const targetMonth = permitMetrics.data?.sourceAsOf.slice(0, 7);
    let idx = targetMonth ? dataset.months.indexOf(targetMonth) : -1;
    if (idx < 0) idx = dataset.months.length - 1;
    const byDong = new Map<string, number | null>();
    for (const [code, rows] of Object.entries(dataset.rows)) {
      byDong.set(code, rows?.[idx]?.population ?? null);
    }
    return { month: dataset.months[idx]!.replace("-", "."), byDong };
  }, [population.data, permitMetrics.data]);
  const ledgerLeafCodes = useMemo(
    () => (permitMetrics.data ? matchingLeafCodes(permitMetrics.data.leaves, category) : []),
    [permitMetrics.data, category],
  );
  const dongFeatures = useMemo(
    () =>
      dong.boundaries && dong.result
        ? {
            ...dong.boundaries,
            features: dong.boundaries.features
              .map((feature, index) => {
                const code = feature.properties.code;
                const ledger: DongLedgerSummary | null = permitMetrics.data
                  ? aggregatePermitMetrics(permitMetrics.data.dongs[code], ledgerLeafCodes)
                  : null;
                const pop = ledgerPopulation.byDong.get(code) ?? null;
                const metricValue =
                  dongMetric === "net" ? null : dongLedgerMapValue(dongMetric, ledger, pop);
                return {
                  ...feature,
                  properties: {
                    ...feature.properties,
                    ...dong.result!.counts[index],
                    ledger,
                    population: pop,
                    metricValue,
                  },
                };
              })
              .filter((_, index) => !areaMask || areaMask[index]),
          }
        : null,
    [
      dong.boundaries,
      dong.result,
      areaMask,
      permitMetrics.data,
      ledgerLeafCodes,
      ledgerPopulation,
      dongMetric,
    ],
  );
  const basePalette = MAP_PALETTE[theme];
  const palette = useMemo<MapPalette>(() => {
    const biz = resolveBizColors(basePalette, layerStyles.biz);
    return {
      ...basePalette,
      open: biz.open,
      close: biz.close,
      closeInk: biz.closeInk,
      dong: resolveDongRamp(basePalette, layerStyles.dong),
      stat: resolveStatRamp(
        basePalette,
        showDongs ? layerStyles.dong.statPalette : layerStyles.population.palette,
      ),
    };
  }, [basePalette, showDongs, layerStyles.biz, layerStyles.dong, layerStyles.population.palette]);
  const dongScale = useMemo(
    () =>
      dong.result
        ? Math.max(
            1,
            ...dong.result.counts
              .filter((_, index) => !areaMask || areaMask[index])
              .map((c) => Math.abs(c.open - c.close)),
          )
        : 1,
    [dong.result, areaMask],
  );
  const dongLedgerScaleValue = useMemo(
    () =>
      dongMetric === "net" || !dongFeatures
        ? 1
        : dongLedgerScale(
            dongMetric,
            dongFeatures.features.map((f) => f.properties.metricValue),
          ),
    [dongMetric, dongFeatures],
  );
  const dongSelection =
    card?.kind === "dong" && card.regionId === regionId
      ? dongFeatures?.features.find((f) => f.properties.code === card.code)?.properties
      : null;
  useEffect(() => {
    if (!map) return;
    const fillAlpha = Math.round(
      (showPopulation ? layerStyles.population.opacity : layerStyles.dong.opacity) * 255,
    );
    const withAlpha = (
      color: [number, number, number, number],
    ): [number, number, number, number] =>
      color[3] <= 40 ? color : [color[0], color[1], color[2], fillAlpha];
    const features = showPopulation
      ? populationFeatures?.features.map(({ geometry, properties }) => ({
          type: "Feature" as const,
          geometry,
          properties: {
            color: rgba(
              withAlpha(
                populationColor(properties.value, populationScale, populationMetric, palette),
              ),
            ),
          },
        }))
      : showDongs
        ? dongFeatures?.features.map(({ geometry, properties }) => ({
            type: "Feature" as const,
            geometry,
            properties: {
              color: rgba(
                withAlpha(
                  dongMetric === "net"
                    ? dongColor(properties, dongScale, palette)
                    : dongLedgerColor(properties.metricValue, dongLedgerScaleValue, palette),
                ),
              ),
            },
          }))
        : null;
    map.getSource<GeoJSONSource>(DONG_BACKGROUND)?.setData({
      type: "FeatureCollection",
      features: features ?? [],
    });
    map.setPaintProperty(DONG_BORDER, "line-color", rgba([...palette.dongStroke, 110]));
  }, [
    map,
    showDongs,
    dongFeatures,
    dongMetric,
    dongScale,
    dongLedgerScaleValue,
    showPopulation,
    populationFeatures,
    populationScale,
    populationMetric,
    palette,
    layerStyles.dong.opacity,
    layerStyles.population.opacity,
  ]);
  useEffect(() => {
    if (!map) return;
    const hoveredRegion = selectableBoundaries?.features.find(
      (feature) => feature.properties.id === hoveredRegionId,
    );
    const preview = sigunguData?.features.find(
      (feature) => feature.properties.code === previewArea,
    );
    const highlights: FeatureCollection<Polygon | MultiPolygon> = {
      type: "FeatureCollection",
      features: [],
    };
    if (hoveredRegion)
      highlights.features.push({
        ...hoveredRegion,
        properties: { color: rgba([...palette.accent, 40]) },
      });
    if (areaFeature)
      highlights.features.push({
        ...areaFeature,
        properties: { color: rgba([...palette.accent, 14]) },
      });
    if (preview)
      highlights.features.push({
        ...preview,
        properties: { color: rgba([...palette.accent, 30]) },
      });
    map.getSource<GeoJSONSource>(AREA_HIGHLIGHTS)?.setData(highlights);
  }, [map, selectableBoundaries, hoveredRegionId, sigunguData, previewArea, areaFeature, palette]);
  const points = useVisibleLocations({
    map,
    showLocationCounts,
    data: periodReady ? data : null,
    areaFlags,
    includeTemporary,
    biz: layerStyles.biz,
    from,
    currentMonth,
    codes,
  });
  const { locations, visibleKinds } = points;
  const selectedGeometry = areaFeature?.geometry ?? regionFeature?.geometry;
  const sgis = useSgisGrid(
    populationEnabled && populationTab === "grid",
    map,
    monthYear(currentMonth),
    regionId,
    areaCode,
    palette,
    DONG_BACKGROUND,
    muteFill,
    layerStyles.population.opacity,
  );
  const { active: sgisActive, year: sgisYear, meters: sgisMeters, metric: sgisMetric } = sgis;
  useEffect(() => {
    if (map?.getLayer(DONG_BACKGROUND)) {
      map.setPaintProperty(DONG_BACKGROUND, "fill-opacity", muteFill ? 0.52 : 1);
      map.setPaintProperty(DONG_BORDER, "line-opacity", muteFill ? 0.48 : 1);
    }
  }, [map, muteFill]);
  const regionsOnMap = useMemo(
    () =>
      regionLayers({
        map,
        theme,
        palette,
        regionSelectMode: effectiveRegionSelectMode,
        regionSheet,
        selectableBoundaries,
        regionFeature,
        sigunguData,
        areaFeature,
        activeHoveredAreaCode,
        previewArea,
        dongBoundaries: reportBoundaries,
        selectedDongFeature: reportDongFeature,
        activeHoveredDongCode,
        previewDong,
        changeRegion,
        changeArea,
        changeDong,
      }),
    [
      map,
      theme,
      palette,
      effectiveRegionSelectMode,
      regionSheet,
      selectableBoundaries,
      regionFeature,
      sigunguData,
      areaFeature,
      activeHoveredAreaCode,
      previewArea,
      reportBoundaries,
      reportDongFeature,
      activeHoveredDongCode,
      previewDong,
      changeRegion,
      changeArea,
      changeDong,
    ],
  );
  // 호버는 색만 바꾸므로 라벨 목록의 의존성에 넣지 않습니다.
  const labels = useMemo(
    () =>
      effectiveRegionSelectMode
        ? regionLabels({
            regions: selectableBoundaries,
            areas: selectableAreasOf({
              regionSelectMode: true,
              regionSheet,
              sigunguData,
              areaFeature,
            }),
            dongs: selectableDongsOf({
              regionSelectMode: true,
              areaFeature,
              dongBoundaries: reportBoundaries,
            }),
            selectedArea: areaCode,
          })
        : null,
    [
      effectiveRegionSelectMode,
      selectableBoundaries,
      regionSheet,
      sigunguData,
      areaFeature,
      reportBoundaries,
      areaCode,
    ],
  );
  useRegionLabels({
    map,
    labels,
    active: [
      areaCode,
      reportDongCode,
      activeHoveredAreaCode,
      activeHoveredDongCode,
      hoveredRegionId,
      previewArea,
      previewDong,
    ],
    palette,
  });
  const places = useMemo(
    () =>
      placeLayers({
        map,
        regionId,
        regionSelectMode: effectiveRegionSelectMode,
        dong: showDongs ? dongFeatures : null,
        population: showPopulation ? populationFeatures : null,
        onSelect: (place) => {
          setPlaying(false);
          setCard(place);
        },
      }),
    [
      map,
      regionId,
      effectiveRegionSelectMode,
      showDongs,
      dongFeatures,
      showPopulation,
      populationFeatures,
    ],
  );
  const events = useMemo(
    () =>
      businessLayers({
        map,
        points,
        regionId,
        regionSelectMode: effectiveRegionSelectMode,
        extensions,
        showElevation,
        showMarkets,
        boostPoints,
        pointOpacity,
        showLocationCounts,
        biz: layerStyles.biz,
        palette,
        onSelect: (ids, position, point) => {
          setPlaying(false);
          onSelectLocation(ids, position, point);
        },
      }),
    [
      map,
      points,
      regionId,
      effectiveRegionSelectMode,
      extensions,
      showElevation,
      showMarkets,
      boostPoints,
      pointOpacity,
      showLocationCounts,
      layerStyles.biz,
      palette,
      onSelectLocation,
    ],
  );

  useEffect(() => {
    if (!overlay.current) return;
    overlay.current.setProps({
      ...playbackPicking({
        map,
        regionId,
        regionSelectMode: effectiveRegionSelectMode,
        areaCode,
        dongCode: reportDongCode,
        data,
        locations,
        sgisActive,
        sgisMetric,
        sgisMeters,
        sgisYear,
        onHoverLocation,
        setPlaying,
        setCard,
        setHoveredAreaCode,
        setHoveredDongCode,
        setHoveredRegionId,
      }),
      layers: [
        regionsOnMap.regionLayer,
        ...places,
        regionsOnMap.regionOutline,
        ...events,
        regionsOnMap.sigunguSelectLayer,
        regionsOnMap.previewOutlineLayer,
        regionsOnMap.areaOutline,
        regionsOnMap.dongSelectLayer,
        regionsOnMap.dongPreviewOutlineLayer,
        regionsOnMap.dongOutline,
      ],
    });
  }, [
    map,
    regionsOnMap,
    places,
    events,
    effectiveRegionSelectMode,
    regionId,
    data,
    locations,
    sgisActive,
    sgisMetric,
    sgisMeters,
    sgisYear,
    areaCode,
    reportDongCode,
    overlay,
    onHoverLocation,
  ]);
  useEffect(() => {
    onClearSelection();
  }, [
    currentMonth,
    unit,
    category,
    includeTemporary,
    regionId,
    areaCode,
    reportDongCode,
    visibleKinds,
    onClearSelection,
  ]);
  // A pinned map card stays where it was pressed; moving the map closes it.
  useEffect(() => {
    if (!map) return;
    const close = () => setCard((current) => (current?.pinned ? null : current));
    map.on("movestart", close);
    return () => {
      map.off("movestart", close);
    };
  }, [map]);
  useEffect(() => {
    if (!playing || !periodReady) return;
    const timer = window.setTimeout(() => {
      const next = Math.min(max, currentMonth + (unit || 1));
      setMonth(next);
      if (next === max) setPlaying(false);
    }, 700 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, periodReady, max, currentMonth, unit, speed, setMonth]);
  // 현재 기간의 표시 그룹 id별 개업 건수. 업종 시트에 씁니다.
  const categoryCounts = useMemo(() => {
    if (!data || !monthlyCounts) return null;
    const m = data.manifest,
      n = m.categories.length,
      counts = new Map<string, number>();
    for (const c of m.categories) {
      const open = sumRange(monthlyCounts, n, from - min, currentMonth - min, c.code).open;
      const groupId = displayCategoryForLeaf(c.id)?.id ?? c.id;
      counts.set(groupId, (counts.get(groupId) ?? 0) + open);
    }
    return counts;
  }, [data, monthlyCounts, from, currentMonth, min]);
  const series = useMemo(
    () =>
      data && monthlyCounts && !subScopeHistoryPending
        ? activitySeries({ ...data.manifest, maxMonth: max, monthlyCounts }, codes, 3)
        : null,
    [data, max, monthlyCounts, codes, subScopeHistoryPending],
  );
  // 순위 패널용 업태 재분류 그룹. 기타 일반·휴게음식점은 순위에서 제외하되 전체 합계(opens/closes)에는 포함합니다.
  const leafRows = useMemo(() => {
    if (!data || !monthlyCounts) return [];
    const m = data.manifest,
      n = m.categories.length;
    return m.categories.map((c) => ({
      ...c,
      ...sumRange(monthlyCounts, n, from - min, currentMonth - min, c.code),
    }));
  }, [data, monthlyCounts, from, currentMonth, min]);
  const allRows = useMemo(() => {
    if (!leafRows.length) return [];
    const grouped = new Map<
      string,
      { id: string; code: number; name: string; open: number; close: number }
    >();
    for (const row of leafRows) {
      const group = displayCategoryForLeaf(row.id);
      if (group?.excludeFromRank) continue;
      const groupId = group?.id ?? row.id;
      const groupName = group?.name ?? row.name;
      const existing = grouped.get(groupId);
      if (existing) {
        existing.open += row.open;
        existing.close += row.close;
      } else {
        grouped.set(groupId, {
          id: groupId,
          code: grouped.size,
          name: groupName,
          open: row.open,
          close: row.close,
        });
      }
    }
    return [...grouped.values()].sort((a, b) => b.open - a.open);
  }, [leafRows]);
  const rows = useMemo(() => leafRows.filter((row) => codes.includes(row.code)), [leafRows, codes]);
  const opens = rows.reduce((sum, row) => sum + row.open, 0),
    closes = rows.reduce((sum, row) => sum + row.close, 0);
  const period =
    from === currentMonth
      ? formatMonth(currentMonth)
      : `${formatMonth(from)} – ${formatMonth(currentMonth)}`;
  const pinnedDong = card?.pinned ? dongCardCode : null;
  const dongRows = useMemo<DongRow[]>(
    () =>
      dongFeatures
        ? dongFeatures.features
            .map(({ properties: p }) => ({
              code: p.code,
              name: p.name,
              fullName: p.fullName,
              open: p.open,
              close: p.close,
              ledger: p.ledger,
              population: p.population,
              metricValue: p.metricValue,
            }))
            .sort((a, b) => {
              if (dongMetric === "net") {
                return b.open - b.close - (a.open - a.close) || b.open - a.open;
              }
              const av = a.metricValue;
              const bv = b.metricValue;
              if (av === null && bv === null)
                return (b.ledger?.active ?? 0) - (a.ledger?.active ?? 0);
              if (av === null) return 1;
              if (bv === null) return -1;
              return bv - av || (b.ledger?.active ?? 0) - (a.ledger?.active ?? 0);
            })
        : [],
    [dongFeatures, dongMetric],
  );
  // 현재 선택된 지역 범위(시도 전체 또는 시군구·구) 안에서의 현재 지표 순위. 왼쪽 순위 패널과 일치합니다.
  const scopeRank = useMemo(() => {
    const eligible =
      dongMetric === "net" ? dongRows : dongRows.filter((row) => row.metricValue !== null);
    const ranks = new Map<string, { at: number; of: number }>();
    eligible.forEach((row, index) => ranks.set(row.code, { at: index + 1, of: eligible.length }));
    return ranks;
  }, [dongRows, dongMetric]);
  const rankScopeName = areaFeature ? areaFeature.properties.name : name;
  const dongMatched = useMemo(
    () =>
      dongMetric === "net"
        ? dongRows.filter((r) => r.open + r.close > 0).length
        : dongRows.filter((r) => r.metricValue !== null).length,
    [dongRows, dongMetric],
  );
  const dongClasses = useMemo(() => {
    const classes = [0, 0, 0, 0, 0, 0, 0];
    let empty = 0;
    for (const row of dongRows) {
      const index = dongClass(row, dongScale);
      if (index < 0) empty++;
      else classes[index]++;
    }
    return { classes, empty };
  }, [dongRows, dongScale]);
  const pickDong = useCallback(
    (row: DongRow) => {
      const feature = dongFeatures?.features.find((f) => f.properties.code === row.code);
      if (!feature || !map) return;
      const [west, south, east, north] = ringBounds(
        polygonsOf(feature.geometry).map(([shell]) => shell),
      );
      setPlaying(false);
      setCard(null);
      map.once("moveend", () => {
        const center = map.project([(west + east) / 2, (south + north) / 2]);
        setCard({
          kind: "dong",
          code: row.code,
          regionId,
          point: { x: center.x, y: center.y },
          pinned: true,
        });
      });
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 160, maxZoom: 14, duration: 500 },
      );
    },
    [dongFeatures, map, regionId],
  );
  const changeCategory = useCallback(
    (value: string) => {
      setPlaying(false);
      onCategoryChange(value);
    },
    [onCategoryChange],
  );
  const rankContent = useMemo(() => {
    if (!periodReady && (rankTab === "biz" || rankTab === "dong")) {
      const failure = historyPending ? error : dong.error;
      return failure ? <p role="alert">{failure}</p> : <RankSkeleton />;
    }
    if (rankTab === "biz")
      return (
        <BizRank
          regionName={areaName}
          note={areaCode ? "행정동 경계 밖(미배정) 기록은 시군구 집계에서 빠집니다." : undefined}
          period={period}
          opens={opens}
          closes={closes}
          rows={allRows}
          category={category}
          onCategoryChange={changeCategory}
          cumulative={unit === 0}
          unit={unit}
          onExpandUnit={() => setUnit(12)}
        />
      );
    if (rankTab === "dong")
      return (
        <DongRank
          rows={dongRows}
          metric={dongMetric}
          includeTemporary={includeTemporary}
          period={period}
          asOf={permitMetrics.data?.sourceAsOf ?? null}
          scopeLabel={scopeLabel}
          selected={pinnedDong}
          onPick={pickDong}
          ready={dongMetric === "net" ? !!dong.result : !!dong.result && !!permitMetrics.data}
          barColor={rgb(palette.stat[3])}
        />
      );
    return undefined;
  }, [
    rankTab,
    periodReady,
    historyPending,
    error,
    dong.error,
    areaName,
    areaCode,
    period,
    opens,
    closes,
    allRows,
    category,
    changeCategory,
    unit,
    dongRows,
    dongMetric,
    includeTemporary,
    permitMetrics.data,
    scopeLabel,
    pinnedDong,
    pickDong,
    dong.result,
    palette,
  ]);
  const topRankedDong =
    dongMetric === "net" ? dongRows[0] : dongRows.find((r) => r.metricValue !== null);
  const rankTop =
    rankTab === "biz" && allRows[0]
      ? { name: allRows[0].name, value: formatCount(allRows[0].open) }
      : rankTab === "dong" && topRankedDong
        ? {
            name: topRankedDong.name,
            value:
              dongMetric === "net"
                ? formatDelta(topRankedDong.open - topRankedDong.close)
                : formatLedgerMetric(dongMetric, topRankedDong.metricValue!),
          }
        : null;
  const activeScopeFeature = useMemo<DongFeature | null>(() => {
    if (reportDongFeature) return reportDongFeature;
    if (areaFeature) {
      return {
        type: "Feature",
        geometry: areaFeature.geometry,
        properties: {
          code: areaFeature.properties.code,
          name: areaFeature.properties.name,
          fullName: areaFeature.properties.label,
          boundaryVersion: "area",
        },
      };
    }
    if (regionFeature) {
      return {
        type: "Feature",
        geometry: regionFeature.geometry,
        properties: {
          code: regionId,
          name,
          fullName: name,
          boundaryVersion: "region",
        },
      };
    }
    return null;
  }, [reportDongFeature, areaFeature, regionFeature, regionId, name]);
  const activeScopeTargetCodes = useMemo(() => {
    if (reportDongCode) return [reportDongCode];
    if (!reportBoundaries) return [];
    if (areaFeature) {
      return reportBoundaries.features
        .filter((f) => dongInArea(f.properties.code, areaFeature.properties))
        .map((f) => f.properties.code);
    }
    return reportBoundaries.features.map((f) => f.properties.code);
  }, [reportDongCode, reportBoundaries, areaFeature]);
  const reportInput = useMemo(() => {
    if (!reportBoundaries || !permitMetrics.data) return null;
    return {
      regionId,
      regionName: name,
      areaCode,
      dongCode: reportDongCode,
      boundaries: reportBoundaries,
      sigunguData,
      metrics: permitMetrics.data,
      population: population.data,
      categoryId: category,
    };
  }, [
    regionId,
    name,
    areaCode,
    reportDongCode,
    reportBoundaries,
    sigunguData,
    permitMetrics.data,
    population.data,
    category,
  ]);
  const dongReport = useMemo(() => reportInput && buildScopeReport(reportInput), [reportInput]);
  const dongSemas = useMemo(() => {
    if (!reportBoundaries || !semasStores.data) return null;
    return buildScopeSemasSummary({
      regionName: name,
      areaCode,
      dongCode: reportDongCode,
      boundaries: reportBoundaries,
      sigunguData,
      semas: semasStores.data,
      population: population.data,
    });
  }, [
    name,
    areaCode,
    reportDongCode,
    reportBoundaries,
    sigunguData,
    semasStores.data,
    population.data,
  ]);
  const scopeDetail = useMemo(() => {
    if (!data || !monthlyCounts) return null;
    const start = Math.max(min, currentMonth - 11);
    if (start < data.loadedMinMonth) return null;
    if (reportDongCode) return dong.detail;
    const catCount = data.manifest.categories.length;
    const months: [number, number][] = [];
    for (let m = start; m <= currentMonth; m++) {
      let o = 0;
      let cl = 0;
      for (const c of codes) {
        const s = sumRange(monthlyCounts, catCount, m - min, m - min, c);
        o += s.open;
        cl += s.close;
      }
      months.push([o, cl]);
    }
    return { months };
  }, [reportDongCode, dong.detail, data, monthlyCounts, min, currentMonth, codes]);
  const annualFlow = useMemo(
    () =>
      data && monthlyCounts && !subScopeHistoryPending
        ? buildAnnualFlowSeries(
            monthlyCounts,
            min,
            max,
            data.manifest.categories.length,
            codes,
          )
        : null,
    [data, monthlyCounts, min, max, codes, subScopeHistoryPending],
  );
  const economy = useDongEconomyContext(
    panelActive ? activeScopeFeature : null,
    dongReport?.population ?? null,
    activeScopeTargetCodes,
    !!reportDongCode || !!areaCode,
  );
  const infra = useDongInfraSummary(
    panelActive && (!!reportDongCode || !!areaCode) ? activeScopeFeature : null,
    regionId,
  );
  const openDongReport = useCallback(
    (code: string) => {
      changeDong(code);
      onRankOpenChange?.(true);
      onMobileRankOpenChange?.(true);
    },
    [changeDong, onRankOpenChange, onMobileRankOpenChange],
  );
  const focusActiveScope = useCallback(() => {
    if (!map) return;
    if (reportDongFeature) {
      const [west, south, east, north] = ringBounds(
        polygonsOf(reportDongFeature.geometry).map(([shell]) => shell),
      );
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 140, maxZoom: 14, duration: 500 },
      );
      return;
    }
    if (areaFeature) {
      const [west, south, east, north] = areaBounds(areaFeature.geometry);
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 60, maxZoom: 14, duration: 500 },
      );
      return;
    }
    if (selectedRegion) {
      const [west, south, east, north] = selectedRegion.bbox;
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 45, maxZoom: 11, duration: 500 },
      );
    }
  }, [map, reportDongFeature, areaFeature, selectedRegion]);
  const requestedArea = area?.regionId === regionId ? area.code : null;
  const stepUpScope = useCallback(() => {
    if (reportDongCode) {
      changeDong(null);
      return;
    }
    if (areaFeature) {
      changeArea(
        areaFeature.properties.kind === "gu" && areaFeature.properties.parent
          ? areaFeature.properties.parent
          : null,
      );
      return;
    }
    if (requestedArea) {
      changeArea(null);
    }
  }, [reportDongCode, areaFeature, requestedArea, changeDong, changeArea]);
  const mobileReport = useIsMobile();
  const reportOpen = Boolean(mobileReport ? mobileRankOpen : rankOpen);
  const navigation = useReportNavigation(
    () => import.meta.env.DEV && typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("reportUI") === "j2",
    JSON.stringify([regionId, requestedArea, reportDongCode, category]),
    reportOpen,
    Boolean(dongReport?.childAreas.length || dongReport?.childDongs.length ||
      rankTabs.includes("station") || rankTabs.includes("market")),
  );
  const previewPending = navigation.preview && (!data || !sigunguData || !reportBoundaries ||
    (requestedArea && !areaFeature) || (reportDongCode && !reportDongFeature));
  const visibleReport = previewPending ? null : dongReport;
  const {
    visible: invalidLink,
    show: showInvalidLink,
    dismiss: dismissInvalidLink,
  } = useInvalidLinkNotice(regionId, requestedArea, reportDongCode);
  const restored = useMemo(
    () => restoreScope(requestedArea, reportDongCode, sigunguData, reportBoundaries),
    [requestedArea, reportDongCode, sigunguData, reportBoundaries],
  );
  useEffect(() => {
    const invalid = restored.invalidDong || (!reportDongCode && requestedArea && !restored.areaCode);
    if (!invalid && !(sigunguData && reportDongFeature && restored.areaCode !== areaCode)) return;
    // Cancel stale camera corrections if a new selection supersedes boundary restoration.
    const frame = requestAnimationFrame(() => {
      if (invalid) {
        if (restored.areaCode) changeDong(null);
        else changeArea(null);
        showInvalidLink(restored.areaCode);
      } else if (reportDongCode) changeDong(reportDongCode);
    });
    return () => cancelAnimationFrame(frame);
  }, [restored, requestedArea, sigunguData, areaCode, reportDongCode, reportDongFeature, changeDong, changeArea, showInvalidLink]);
  const urlMonth = displayedMonth ?? requestedMonth;
  // Sync shareable URL query parameters whenever key exploration state changes.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const search = buildUrlSearch({
      regionId,
      areaCode: restored.areaCode,
      category,
      monthIndex: urlMonth,
      unit,
      dongMetric,
      fillLayer: activeFillLayer,
      includeTemporary,
      reportDongCode,
    });
    syncUrl(`${window.location.pathname}${previewSearch(search, navigation.preview)}${window.location.hash}`);
  }, [
    navigation.preview,
    regionId,
    restored.areaCode,
    category,
    urlMonth,
    unit,
    dongMetric,
    activeFillLayer,
    includeTemporary,
    reportDongCode,
  ]);
  useEffect(() => releaseUrl, []);
  const statColors = palette.stat.map(rgb);
  const placeCard =
    card?.kind === "dong" && dongSelection && showDongs ? (
      <DongCard
        row={dongSelection}
        metric={dongMetric}
        asOf={permitMetrics.data?.sourceAsOf ?? null}
        scopeLabel={scopeLabel}
        ledgerScale={dongLedgerScaleValue}
        statColors={statColors}
        currentMonth={currentMonth}
        period={period}
        rank={scopeRank.get(dongSelection.code) ?? null}
        rankScope={rankScopeName}
        detail={dongSelection.code === detailTargetDong ? dong.detail : null}
        point={card.point}
        pinned={card.pinned}
        onOpenReport={() => openDongReport(dongSelection.code)}
        onClose={() => setCard(null)}
      />
    ) : card?.kind === "population" && populationSelection && showPopulation ? (
      <PopulationCard
        name={populationSelection.name}
        fullName={populationSelection.fullName}
        month={populationMonth.replace("-", ".")}
        row={populationSelection.row}
        previous={populationSelection.previous}
        metric={populationMetric}
        scale={populationScale}
        colors={statColors}
        point={card.point}
        pinned={card.pinned}
        onOpenReport={() => openDongReport(populationSelection.code)}
        onClose={() => setCard(null)}
      />
    ) : card?.kind === "grid" && sgisActive ? (
      <MapCard
        icon={Grid3x3}
        layer={`${SGIS_METRICS[card.metric].label} 격자 · ${card.year === null ? "—" : `${card.year}년`}`}
        title={`${card.label} 격자`}
        point={card.point}
      >
        <div className={cardStyles.row}>
          <div className="dn-big">
            <b className="dn-num">{formatSgisValue(card.value, card.metric)}</b>
            {card.metric !== "jobRatio" && <small>{SGIS_METRICS[card.metric].label}</small>}
          </div>
          {card.metric === "jobRatio" && (
            <span className="dn-tag is-flat">{jobRatioLabel(card.value)}</span>
          )}
        </div>
        {card.metric !== "population" && (
          <>
            <hr />
            <dl className="dn-kv dn-num">
              {card.metric !== "workers" && card.workers !== undefined && (
                <>
                  <dt>종사자 수</dt>
                  <dd>
                    {card.workers === null || card.workers === 0 ? (
                      <span className="na">없음·비공개</span>
                    ) : (
                      `${formatCount(card.workers)}명`
                    )}
                  </dd>
                </>
              )}
              {card.metric === "jobRatio" && (
                <>
                  <dt>거주인구</dt>
                  <dd>
                    {card.population === null ||
                    card.population === undefined ||
                    card.population === 0 ? (
                      <span className="na">없음·비공개</span>
                    ) : (
                      `${formatCount(card.population)}명`
                    )}
                  </dd>
                </>
              )}
              {card.metric !== "businesses" && card.businesses !== undefined && (
                <>
                  <dt>사업체 수</dt>
                  <dd>
                    {card.businesses === null || card.businesses === 0 ? (
                      <span className="na">없음·비공개</span>
                    ) : (
                      `${formatCount(card.businesses)}개`
                    )}
                  </dd>
                </>
              )}
              {card.workers != null &&
                card.workers > 0 &&
                card.businesses != null &&
                card.businesses > 0 && (
                  <>
                    <dt>사업체당 종사자</dt>
                    <dd>{(card.workers / card.businesses).toFixed(1)}명</dd>
                  </>
                )}
            </dl>
          </>
        )}
        <p className={cardStyles.note}>국가데이터처 SGIS 격자 통계</p>
      </MapCard>
    ) : null;
  const cancelSearchArrival = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelSearchArrival.current?.(), [map]);
  const selectPlaceFromSearch = useCallback(
    (place: PlaceSearchItem) => {
      cancelSearchArrival.current?.();
      map?.stop();
      setPlaying(false);
      setCard(null);
      setPreviewArea(null);
      setPreviewDong(null);
      onClearSelection();

      const [west, south, east, north] = place.bbox;
      const isSameRegion = place.regionId === regionId;

      if (!isSameRegion) {
        changeRegion(place.regionId, place);
      } else if (place.kind === "region") {
        changeArea(null);
      } else if (place.kind === "area") {
        changeArea(place.areaCode);
      } else if (place.dongCode) {
        changeDong(place.dongCode, { regionId, areaCode: place.areaCode });
      }

      if (!map) return;

      if (place.kind === "dong" && place.dongCode && showDongs) {
        const targetDongCode = place.dongCode;
        const targetRegionId = place.regionId;
        const target = map.cameraForBounds([[west, south], [east, north]], { padding: 150, maxZoom: 14 });
        if (target?.center) cancelSearchArrival.current = onSearchArrival(map, target.center, () => {
          const center = map.project([(west + east) / 2, (south + north) / 2]);
          setCard({
            kind: "dong",
            code: targetDongCode,
            regionId: targetRegionId,
            point: { x: center.x, y: center.y },
            pinned: true,
          });
        });
      }

      const needsDirectFit =
        !isSameRegion ||
        place.kind === "dong" ||
        (place.kind === "region" && !areaCode) ||
        (place.kind === "area" && place.areaCode === areaCode);

      if (needsDirectFit) {
        const padding = place.kind === "region" ? 45 : place.kind === "area" ? 60 : 150;
        const maxZoom = place.kind === "region" ? 11 : 14;
        if (!isSameRegion && place.kind === "region") map.resize();
        map.fitBounds(
          [
            [west, south],
            [east, north],
          ],
          { padding, maxZoom, duration: 500 },
        );
      }
    },
    [
      map,
      regionId,
      areaCode,
      showDongs,
      changeRegion,
      onClearSelection,
      changeArea,
      changeDong,
    ],
  );
  const searchScopeLabel = reportDongFeature
    ? reportDongFeature.properties.name
    : areaFeature
      ? areaFeature.properties.label
      : name;
  const searchScopeBbox = useMemo<[number, number, number, number] | null>(() => {
    if (reportDongFeature) {
      return ringBounds(polygonsOf(reportDongFeature.geometry).map(([shell]) => shell));
    }
    if (areaFeature) {
      return areaBounds(areaFeature.geometry);
    }
    return selectedRegion ? selectedRegion.bbox : null;
  }, [reportDongFeature, areaFeature, selectedRegion]);
  const getMapCenter = useCallback((): [number, number] | null => {
    if (!map) return null;
    const c = map.getCenter();
    return [c.lng, c.lat];
  }, [map]);
  // Phase 2 (v2): searchCameraTarget으로 타 시도 전환 이중 이동 억제 + moveend 이후 pinLocation으로 movestart 팝업 닫힘 방지
  const selectBusinessFromSearch = useCallback(
    (business: Business) => {
      cancelSearchArrival.current?.();
      map?.stop();
      setPlaying(false);
      setCard(null);
      setPreviewArea(null);
      setPreviewDong(null);
      onClearSelection();
      if (business.longitude == null || business.latitude == null) return;
      const lng = business.longitude;
      const lat = business.latitude;
      if (boundaries?.features.length) {
        const locate = createPolygonLocator(boundaries.features.map((f) => f.geometry));
        const targetId = boundaries.features[locate(lng, lat)]?.properties.id;
        if (targetId && targetId !== regionId) {
          changeRegion(targetId, { areaCode: null, dongCode: null });
        }
      }
      if (!map) {
        onSelectLocation([business.id], [lng, lat]);
        return;
      }
      const center = map.getCenter();
      const targetZoom = Math.max(map.getZoom(), 17);
      const alreadyAtTarget =
        Math.abs(center.lng - lng) < 1e-5 &&
        Math.abs(center.lat - lat) < 1e-5 &&
        Math.abs(map.getZoom() - targetZoom) < 0.05;
      if (alreadyAtTarget) {
        const pt = map.project([lng, lat]);
        onSelectLocation([business.id], [lng, lat], { x: pt.x, y: pt.y });
        return;
      }
      cancelSearchArrival.current = onSearchArrival(map, [lng, lat], () => {
        const pt = map.project([lng, lat]);
        onSelectLocation([business.id], [lng, lat], { x: pt.x, y: pt.y });
      });
      map.flyTo({ center: [lng, lat], zoom: targetZoom, duration: 600 });
    },
    [boundaries, regionId, changeRegion, onClearSelection, map, onSelectLocation],
  );
  const step = (direction: number) => {
    setPlaying(false);
    setMonth(Math.max(min, Math.min(max, currentMonth + direction * (unit || 1))));
  };
  const anyLoading =
    (!data && !error) ||
    upgrading ||
    (showDongs && !historyPending && !dong.result && !dong.error) ||
    (showPopulation && !population.ready && !population.error);
  useEffect(() => {
    onLoadingChange?.(anyLoading);
    return () => onLoadingChange?.(false);
  }, [anyLoading, onLoadingChange]);
  return (
    <>
      <SchoolOverlay
        muted={activeLayer !== null && activeLayer !== "schools"}
        enabled={showSchools}
        menuSlot={menuSlots?.schools}
        map={map}
        theme={theme}
        boundary={selectedGeometry}
        areaName={areaName}
        poiStyle={layerStyles.schools}
      />
      <HospitalOverlay
        muted={activeLayer !== null && activeLayer !== "hospitals"}
        enabled={showHospitals}
        menuSlot={menuSlots?.hospitals}
        map={map}
        theme={theme}
        boundary={selectedGeometry}
        areaName={areaName}
        poiStyle={layerStyles.hospitals}
      />
      <TraditionalMarketOverlay
        muted={activeLayer !== null && activeLayer !== "markets"}
        enabled={showTraditionalMarkets}
        menuSlot={menuSlots?.markets}
        map={map}
        theme={theme}
        boundary={selectedGeometry}
        areaName={areaName}
        poiStyle={layerStyles.markets}
      />
      {showCulture && (
        <CultureOverlay
          muted={activeLayer !== null && activeLayer !== "culture"}
          menuSlot={menuSlots?.culture}
          map={map}
          theme={theme}
          boundary={selectedGeometry}
          areaName={areaName}
          poiStyle={layerStyles.culture}
        />
      )}
      {menuSlots?.population &&
        createPortal(
          <>
            <div className="dn-lp-ctl">
              <span>단위</span>
              <div ref={slidingIndicator} className="dn-seg" role="tablist" aria-label="인구 지도 단위">
                {(["dong", "grid"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    id={`population-tab-${tab}`}
                    aria-controls="population-mode-panel"
                    aria-selected={populationTab === tab}
                    tabIndex={populationTab === tab ? 0 : -1}
                    onClick={() => {
                      setCard(null);
                      setPopulationTab(tab);
                    }}
                  >
                    {tab === "dong" ? "행정동" : "격자"}
                  </button>
                ))}
              </div>
            </div>
            {populationTab === "dong" ? (
              <PopulationPanel
                mode="controls"
                palette={palette}
                metric={populationMetric}
                onMetric={setPopulationMetric}
                range=""
                loaded={population.ready}
                error={population.error}
                retry={population.retry}
                matched={0}
                total={0}
                scale={populationScale}
              />
            ) : (
              <SgisGridPanel {...sgis} mode="controls" palette={palette} />
            )}
          </>,
          menuSlots.population,
        )}
      {populationDock &&
        createPortal(
          <div className={statParts.stack}>
            <StatHead
              title={
                populationTab === "dong"
                  ? "인구 (행정동)"
                  : `${SGIS_METRICS[sgisMetric].label} (격자)`
              }
              when={
                populationTab === "dong" ? (
                  <When label="" value={populationMonth.replace("-", ".")} linked />
                ) : (
                  <When label="" value={sgisYear === null ? "—" : `${sgisYear}년`} linked />
                )
              }
              details={
                populationTab === "dong" ? (
                  <PopulationDetails
                    range={
                      population.data
                        ? `${population.data.months[0]} ~ ${population.data.months.at(-1)}`
                        : ""
                    }
                  />
                ) : (
                  <SgisGridDetails metric={sgisMetric} />
                )
              }
            />
            <div
              role="tabpanel"
              id="population-mode-panel"
              aria-labelledby={`population-tab-${populationTab}`}
            >
              {populationTab === "dong" ? (
                <PopulationPanel
                  mode="legend"
                  palette={palette}
                  metric={populationMetric}
                  onMetric={setPopulationMetric}
                  range={
                    population.data
                      ? `${population.data.months[0]} ~ ${population.data.months.at(-1)}`
                      : ""
                  }
                  loaded={population.ready}
                  error={population.error}
                  retry={population.retry}
                  matched={
                    populationFeatures?.features.filter((f) => f.properties.value !== null)
                      .length ?? 0
                  }
                  total={populationFeatures?.features.length ?? 0}
                  scale={populationScale}
                />
              ) : (
                <SgisGridPanel {...sgis} mode="legend" palette={palette} />
              )}
            </div>
          </div>,
          populationDock,
        )}
      <div className={styles.topbar}>
        <FilterCapsule
          regions={regions}
          regionId={regionId}
          regionName={name}
          onRegionChange={changeRegion}
          areas={areaChoices}
          area={areaFeature?.properties ?? null}
          onAreaChange={changeArea}
          onAreaPreview={setPreviewArea}
          onRegionSheetChange={handleRegionSheetChange}
          regionSelectMode={regionSelectMode}
          categories={categories}
          category={category}
          onCategoryChange={(value) => {
            setPlaying(false);
            onCategoryChange(value);
          }}
          categoryCounts={categoryCounts}
          categoryError={categoryError}
          onRetryCategories={onRetryCategories}
          dongBoundaries={reportBoundaries}
          dongCode={reportDongCode}
          dongName={reportDongFeature?.properties.name ?? null}
          onDongChange={changeDong}
          onDongPreview={setPreviewDong}
          onSelectPlace={selectPlaceFromSearch}
          searchScopeLabel={searchScopeLabel}
          searchScopeBbox={searchScopeBbox}
          searchBoundary={
            reportDongCode
              ? reportDongFeature && { id: reportDongCode, geometry: reportDongFeature.geometry }
              : area?.regionId === regionId
                ? areaFeature && { id: area.code, geometry: areaFeature.geometry }
                : regionFeature && { id: regionId, geometry: regionFeature.geometry }
          }
          getMapCenter={getMapCenter}
          onSelectBusiness={selectBusinessFromSearch}
        />
        <MobileQuickActions
          activeCount={activeLayerCount}
          layerOpen={Boolean(mobileLayerOpen)}
          onOpenLayers={() => {
            onMobileRankOpenChange?.(false);
            onMobileLayerOpenChange?.(true);
          }}
          showRank={Boolean(data && showRanks)}
          rankOpen={Boolean(mobileRankOpen)}
          rankTopName={rankTop?.name}
          rankLabel={visibleReport ? `${visibleReport.name} 리포트` : "리포트"}
          onOpenRank={() => {
            onMobileLayerOpenChange?.(false);
            onMobileRankOpenChange?.(true);
          }}
        />
      </div>
      {(data || (navigation.preview && reportOpen)) && (showRanks || reportDongCode) && (
        <RankPanel
          tabs={rankTabs}
          tab={rankTab}
          onTab={onRankTab}
          top={rankTop}
          scopeLabel={`${areaName} · ${period}`}
          open={Boolean(rankOpen)}
          onOpenChange={(open) => onRankOpenChange?.(open)}
          mobileOpen={mobileRankOpen}
          onMobileOpenChange={onMobileRankOpenChange}
          bodyRef={rankBodyRef}
          detailTrigger={
            visibleReport
              ? { title: visibleReport.name, value: `${formatCount(visibleReport.summary.active)}곳` }
              : { title: areaName }
          }
          detailHeader={{
            title: visibleReport ? visibleReport.name : "지역 리포트",
            onBack: navigation.ranking ? navigation.returnToReport :
              requestedArea || reportDongCode ? stepUpScope : undefined,
            backLabel: navigation.ranking ? "리포트로 돌아가기" : visibleReport?.parentLabel
              ? `${visibleReport.parentLabel}로 돌아가기`
              : undefined,
            historyDepth: reportDepth(requestedArea, reportDongCode, areaFeature?.properties.kind === "gu", navigation.ranking),
            overlayHeader: navigation.preview && !navigation.ranking && Boolean(visibleReport),
            actions: (
              <ReportHeaderActions
                onFocus={() => {
                  focusActiveScope();
                  onMobileRankOpenChange?.(false);
                }}
              />
            ),
          }}
          detail={
            <DongReportDrawer
              navigation={navigation}
              onPickRegion={(id) => {
                cancelSearchArrival.current?.();
                setCard(null);
                changeRegion(id);
              }}
              previewInput={import.meta.env.DEV ? reportInput : null}
              previewRegions={import.meta.env.DEV ? boundaries : null}
              previewMap={import.meta.env.DEV ? map : null}
              previewFeature={import.meta.env.DEV ? activeScopeFeature : null}
              previewFlow={
                import.meta.env.DEV && reportInput && data
                  ? buildPreviewFlow({
                      input: reportInput,
                      datasetRegionId: data.manifest.regionId,
                      tier: data.tier,
                      currentMonth,
                      includeTemporary,
                      detail: scopeDetail,
                      annualFlow,
                      areaPending,
                      historyPending,
                      upgrading,
                      dongError: dong.error,
                      datasetError: error,
                      requestHistory: ensureFullHistory,
                    })
                  : null
              }
              report={visibleReport}
              loading={!visibleReport && !permitMetrics.error}
              error={permitMetrics.error || (previewPending && (sigunguError || dong.error || error)) || undefined}
              detail={scopeDetail}
              annualFlow={annualFlow}
              currentMonth={currentMonth}
              period={period}
              selectedCategory={category}
              onSelectCategory={changeCategory}
              onFocusDong={focusActiveScope}
              onBack={stepUpScope}
              onCloseSheet={() => {
                onRankOpenChange?.(false);
                onMobileRankOpenChange?.(false);
              }}
              onPickArea={(code) => {
                cancelSearchArrival.current?.();
                setCard(null);
                changeArea(code);
              }}
              onPickDong={(code) => {
                cancelSearchArrival.current?.();
                changeDong(code);
              }}
              hasStationRank={rankTabs.includes("station")}
              hasMarketRank={rankTabs.includes("market")}
              onExternalRankTab={onRankTab}
              rankBodyRef={rankBodyRef}
              semas={dongSemas}
              semasLoading={semasStores.loading}
              semasError={semasStores.error}
              onRetrySemas={semasStores.retry}
              economy={economy.context}
              economyLoading={economy.loading}
              infra={infra.summary}
              infraLoading={infra.loading}
            />
          }
        >
          {rankContent}
        </RankPanel>
      )}
      {data && areaPending && !historyPending ? (
        <PlaybackBarLoading
          rankOpen={rankOpen}
          layerOpen={layerOpen}
          text={dong.error ? "시군구로 나누지 못했습니다" : `${areaName} 기록을 시군구로 나누는 중`}
        />
      ) : data && periodReady ? (
        <PlaybackBar
          rankOpen={rankOpen}
          layerOpen={layerOpen}
          min={min}
          max={max}
          current={currentMonth}
          from={from}
          unit={unit}
          onUnitChange={(value) => {
            setPlaying(false);
            setUnit(value);
          }}
          speed={speed}
          onSpeedChange={setSpeed}
          playing={playing}
          onTogglePlay={() => {
            if (currentMonth >= max) setMonth(min);
            setPlaying((value) => !value);
          }}
          onStep={step}
          onSeek={(value) => {
            setPlaying(false);
            setMonth(Math.max(min, Math.min(max, value)));
          }}
          opens={opens}
          closes={closes}
          series={series}
        />
      ) : (
        <PlaybackBarLoading
          rankOpen={rankOpen}
          layerOpen={layerOpen}
          {...(error
            ? { text: "재생 자료를 불러오지 못했습니다" }
            : !regions.length
              ? { text: "재생 지역 목록을 불러오는 중" }
              : progressLabel(progress, name))}
        />
      )}
      {menuSlots?.dong &&
        createPortal(
          <DongMetricMenu metric={dongMetric} onMetric={setDongMetric} />,
          menuSlots.dong,
        )}
      {dongDock &&
        createPortal(
          <DongLegend
            metric={dongMetric}
            period={period}
            asOf={permitMetrics.data?.sourceAsOf ?? null}
            populationMonth={ledgerPopulation.month}
            scopeLabel={scopeLabel}
            classes={dongClasses.classes}
            empty={dongClasses.empty}
            total={dongFeatures?.features.length ?? 0}
            matched={dongMatched}
            ledgerScale={dongLedgerScaleValue}
            ledgerLoaded={!!permitMetrics.data}
            ledgerError={permitMetrics.error}
            onRetryLedger={permitMetrics.retry}
            populationLoaded={!!population.data}
            populationError={population.error}
            onRetryPopulation={population.retry}
            hover={
              dongSelection
                ? dongMetric === "net"
                  ? dongClass(dongSelection, dongScale)
                  : dongLedgerClass(dongSelection.metricValue, dongLedgerScaleValue)
                : null
            }
            hoverReadout={
              dongSelection
                ? `${dongSelection.name} ${
                    dongMetric === "net"
                      ? formatDelta(dongSelection.open - dongSelection.close)
                      : dongSelection.metricValue !== null
                        ? formatLedgerMetric(dongMetric, dongSelection.metricValue)
                        : "—"
                  }`
                : null
            }
            result={dong.result}
            loading={
              historyPending
                ? "전체 기간 재생 자료를 불러오는 중…"
                : data
                  ? "행정동 경계와 동별 집계를 준비하는 중…"
                  : "지역 재생 자료 준비 후 동별로 집계합니다."
            }
            error={historyPending ? error : dong.error}
            retry={historyPending ? retry : dong.retry}
            palette={palette}
            subCategoryFallbackNote={subCategoryFallbackNote}
          />,
          dongDock,
        )}
      {placeCard}
      {regionSelectMode && (
        <MapNote
          secondaryLabel={
            reportDongFeature && areaFeature
              ? `${areaFeature.properties.name} 전체`
              : areaFeature
                ? areaFeature.properties.kind === "gu" && areaFeature.properties.parent
                  ? `${sigunguData?.features.find((f) => f.properties.code === areaFeature.properties.parent)?.properties.name ?? "상위 시"} 전체`
                  : `${name} 전체`
                : undefined
          }
          onSecondaryAction={
            reportDongFeature
              ? () => changeDong(null)
              : areaFeature
                ? () =>
                    changeArea(
                      areaFeature.properties.kind === "gu" ? areaFeature.properties.parent : null,
                    )
                : undefined
          }
          actionLabel="완료"
          onAction={onExitRegionSelectMode}
        >
          <span className="dn-mapnote-full">
            <b>
              {reportDongFeature && areaFeature
                ? `${areaFeature.properties.label} ${reportDongFeature.properties.name}`
                : areaFeature
                  ? areaFeature.properties.label
                  : `${name} 전체`}
            </b>{" "}
            ·{" "}
            {areaFeature?.properties.kind === "si"
              ? "하위 구 또는 다른 시군을 눌러 선택"
              : areaFeature
                ? "지도에서 행정동 또는 다른 시군구를 눌러 선택"
                : "지도에서 시군구 또는 다른 시도를 눌러 선택"}
          </span>
          <span className="dn-mapnote-short">
            {areaFeature?.properties.kind === "si"
              ? "구·시군을 눌러 선택"
              : areaFeature
                ? "행정동·시군구를 눌러 선택"
                : "지도를 눌러 지역 선택"}
          </span>
        </MapNote>
      )}
      {invalidLink && !regionSelectMode && (
        <MapNote actionLabel="닫기" onAction={dismissInvalidLink}>
          선택한 지역을 찾을 수 없어 상위 지역을 표시합니다.
        </MapNote>
      )}
      {!invalidLink && !regionSelectMode && periodReady && !error && opens === 0 && closes === 0 && (
        <MapNote
          actionLabel={category ? "전체 업종 보기" : unit !== 12 ? "12개월로 보기" : undefined}
          onAction={
            category ? () => changeCategory("") : unit !== 12 ? () => setUnit(12) : undefined
          }
        >
          {category
            ? `이 기간엔 ‘${displayCategoryById(category)?.name ?? category}’ 기록이 없습니다`
            : "이 기간엔 개업·폐업 기록이 없습니다"}
        </MapNote>
      )}
      {(error || boundaryError || sigunguError || (areaCode && dong.error)) && (
        <div className={styles["toasts"]}>
          {sigunguError && <Toast onRetry={retrySigungu}>{sigunguError}</Toast>}
          {areaCode && dong.error && <Toast onRetry={dong.retry}>{dong.error}</Toast>}
          {error && (
            <Toast retryLabel="다시 조회" onRetry={retry}>
              {error}
            </Toast>
          )}
          {boundaryError && (
            <Toast onRetry={retryBoundaries}>
              {boundaryError} 지역은 왼쪽 위 목록에서 고를 수 있습니다.
            </Toast>
          )}
        </div>
      )}
    </>
  );
}
