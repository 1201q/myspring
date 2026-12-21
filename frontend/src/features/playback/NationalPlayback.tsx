import type { DockKey, LayerKey } from "../../ui/layers";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { GeoJsonLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";
import type { Color } from "@deck.gl/core";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { DataFilterExtension, PathStyleExtension } from "@deck.gl/extensions";
import type { PathStyleExtensionProps } from "@deck.gl/extensions";
import type { GeoJSONSource, Map as LibreMap } from "maplibre-gl";
import {
  filterMonthlyCounts,
  lastAvailableMonth,
  loadRegionDataset,
  loadRegions,
} from "../../data/nationalPlaybackData";
import type { Dataset, LoadProgress, Region } from "../../data/nationalPlaybackData";
import { loadRegionBoundaries } from "../../data/regionBoundaries";
import type { RegionBoundaries, RegionProperties } from "../../data/regionBoundaries";
import { groupLocations, locationKey } from "../business/locationGroups";
import type { LocationGroup } from "../business/locationGroups";
import { useDongStatistics } from "../dong/useDongStatistics";
import { dongClass, dongColor } from "../dong/dongStatistics";
import { DongCard, DongLegend, DongRank } from "../dong/DongParts";
import type { DongRow } from "../dong/DongParts";
import type { DongProperties } from "../dong/dongStatistics";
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
import BizRank from "./BizRank";
import MapCard from "../../ui/MapCard";
import type { CardPoint } from "../../ui/MapCard";
import cardStyles from "../../ui/MapCard.module.css";
import PopulationCard from "../population/PopulationCard";
import { Grid3x3 } from "lucide-react";
import { createPolygonLocator, polygonsOf, ringBounds } from "../../lib/geo";
import { rgb } from "../../lib/theme";
import type { MapPalette } from "../../lib/theme";
import {
  BIZ_SIZE_SCALE,
  DEFAULT_LAYER_STYLES,
  resolveBizColors,
  resolveDongRamp,
  resolveStatRamp,
  type LayerStyles,
} from "../../ui/layerStyles";
import styles from "./NationalPlayback.module.css";
import FilterCapsule, { type DongFeature } from "../../ui/FilterCapsule";
import {
  displayCategoryById,
  displayCategoryForLeaf,
  resolveManifestCodes,
} from "../../data/displayCategories";
import type { DisplayCategory } from "../../data/displayCategories";
import {
  areaBounds,
  areaDongMask,
  areaMonthlyCounts,
  dongInArea,
  areaOptions,
  areaPointFlags,
  loadSigungu,
  nextAreaOnMapClick,
  selectableAreaFeatures,
} from "../../data/sigungu";
import type { SigunguBoundaries, SigunguProperties } from "../../data/sigungu";
import PlaybackBar, { PlaybackBarLoading } from "./PlaybackBar";
import { activitySeries, formatMonth, monthYear } from "./playbackSeries";
import Toast from "../../ui/Toast";
import { MapNote } from "../../ui/States";
import { sumRange } from "../../lib/monthlyCounts";
import { formatCount, formatDelta } from "../../lib/format";
import { createPortal } from "react-dom";
import { hasRidershipAt } from "../subway/ridershipLayers";
import SchoolOverlay from "../schools/SchoolOverlay";
import HospitalOverlay from "../hospitals/HospitalOverlay";
import TraditionalMarketOverlay from "../markets/TraditionalMarketOverlay";
import CultureOverlay from "../culture/CultureOverlay";
import { areaFillAnchor, hasMarketAt } from "../areaLayers";
import { hasCultureFacilityAt } from "../culture/cultureLayers";
import { hasHospitalAt } from "../hospitals/hospitalLayers";
import { hasTraditionalMarketAt } from "../markets/marketLayers";
import { hasSchoolAt } from "../schools/schoolLayers";

import { PopulationDetails, default as PopulationPanel } from "../population/PopulationPanel";
import { populationColor, populationValue } from "../population/population";
import type { PopulationMetric } from "../population/population";
import statParts from "../../ui/StatParts.module.css";
import { StatHead, When } from "../../ui/StatParts";
import SgisGridPanel, { SgisGridDetails } from "../sgis/SgisGridPanel";
import { gridBoundary } from "../sgis/gridBoundary";
import {
  formatSgisValue,
  jobRatioLabel,
  SGIS_GRID_SCALES,
  SGIS_METRICS,
  sgisGridLayer,
  useSgisGrid,
} from "../sgis/sgisGrid";
import type { SgisMetric } from "../sgis/sgisGrid";

type Props = {
  activeLayer: DockKey | null;
  showFill: boolean;
  layerStyles?: LayerStyles;
  onDongSequentialChange?: (sequential: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  regionSelectMode?: boolean;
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
  /** 현재 지역 범위. 레일의 '지역 전체 보기' 버튼에 씁니다. */
  onRegionBoundsChange: (bbox: [number, number, number, number]) => void;
  theme: Theme;
  onRegionChange: (id: string) => void;
  onAreaCodeChange: (code: string | null) => void;
  onMonthChange: (month: number | null) => void;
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
type PlaceCard =
  | {
      kind: "dong" | "population";
      code: string;
      regionId: string;
      point: CardPoint;
      pinned: boolean;
    }
  | {
      kind: "grid";
      metric: SgisMetric;
      value: number;
      population?: number | null;
      workers?: number | null;
      businesses?: number | null;
      label: string;
      year: number | null;
      point: CardPoint;
      pinned: false;
    };
// deck 툴팁은 지도 안의 DOM 노드라 CSS 토큰을 바로 쓸 수 있습니다.
const AREA_HIGHLIGHTS = "playback-area-highlights";
const DONG_BACKGROUND = "playback-dong-background";
const DONG_BORDER = "playback-dong-border";

function rgba([r, g, b, alpha]: [number, number, number, number]) {
  return `rgba(${r}, ${g}, ${b}, ${alpha / 255})`;
}

function installGridOverlay(map: LibreMap) {
  // deck.gl 9.4 reads transform.height when MapLibre supplies clip planes.
  // MapLibre 6 no longer exposes transform, so derive height from the map canvas.
  const deckMap = map as LibreMap & { transform?: { readonly height: number } };
  const addedTransform = deckMap.transform === undefined;
  if (addedTransform) {
    deckMap.transform = {
      get height() {
        return map.getCanvas().clientHeight;
      },
    };
  }
  const control = new MapboxOverlay({ interleaved: true, layers: [] });
  map.addControl(control);
  return {
    control,
    remove: () => {
      map.removeControl(control);
      if (addedTransform) delete deckMap.transform;
    },
  };
}

const tooltipStyle = {
  fontSize: "12px",
  fontFamily: "var(--font-sans)",
  fontWeight: "600",
  lineHeight: "17px",
  whiteSpace: "pre-line",
  backgroundColor: "var(--surface-raised)",
  color: "var(--ink)",
  border: "1px solid var(--line)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-pop)",
};
const initialProgress: LoadProgress = {
  stage: "preparing",
  bytes: 0,
  total: 0,
};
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
  activeLayer,
  showFill,
  layerStyles = DEFAULT_LAYER_STYLES,
  onDongSequentialChange,
  onLoadingChange,
  regionSelectMode = false,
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
  onRegionBoundsChange,
  map,
  onRegionChange,
  onAreaCodeChange,
  onMonthChange,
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
  const [regions, setRegions] = useState<Region[]>([]);
  const [regionId, setRegionId] = useState("seoul");
  const [boundaries, setBoundaries] = useState<RegionBoundaries | null>(null);
  const [boundaryError, setBoundaryError] = useState("");
  const [boundaryAttempt, setBoundaryAttempt] = useState(0);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  // 다녀간 지역을 모두 들고 있지 않고, 현재 지역의 숫자 배열만 둡니다.
  const [loaded, setLoaded] = useState<Dataset | null>(null);
  const data = loaded?.manifest.regionId === regionId ? loaded : null;
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<LoadProgress>(initialProgress);
  const [month, setMonth] = useState<number | null>(null);
  const [unit, setUnit] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [dongMetric, setDongMetric] = useState<DongMetric>("net");
  useEffect(() => {
    onDongSequentialChange?.(dongMetric !== "net");
  }, [dongMetric, onDongSequentialChange]);
  const [populationMetric, setPopulationMetric] = useState<PopulationMetric>("population");
  // 지도 카드(MapCard): 동·읍면동·격자를 가리키면 미리보기, 누르면 고정.
  const [card, setCard] = useState<PlaceCard | null>(null);
  // 재생 지역 안에서 고른 시군구. 지역 id로 묶여 있어 지역을 바꾸면 풀립니다.
  const [area, setArea] = useState<{ code: string; regionId: string } | null>(null);
  // 지역 시트에서 포인터나 포커스가 있는 시군구. 지도에서 배경색+보더로 강조합니다.
  const [previewArea, setPreviewArea] = useState<string | null>(null);
  const [regionSheet, setRegionSheet] = useState<{ open: boolean; drilledCode: string | null }>({
    open: false,
    drilledCode: null,
  });
  const handleRegionSheetChange = useCallback((open: boolean, drilledCode: string | null) => {
    setRegionSheet((prev) =>
      prev.open === open && prev.drilledCode === drilledCode ? prev : { open, drilledCode },
    );
  }, []);
  const [hoveredAreaCode, setHoveredAreaCode] = useState<string | null>(null);
  const activeHoveredAreaCode = regionSelectMode ? hoveredAreaCode : null;
  useEffect(() => {
    if (regionSelectMode) onClearSelection();
  }, [regionSelectMode, onClearSelection]);
  const [sigungu, setSigungu] = useState<{ regionId: string; data: SigunguBoundaries } | null>(
    null,
  );
  const [sigunguError, setSigunguError] = useState("");
  const [sigunguAttempt, setSigunguAttempt] = useState(0);
  const areaFit = useRef<string | null>(null);
  const skipNextFitRef = useRef(false);
  const lastGpsSeqRef = useRef(0);
  const overlay = useRef<MapboxOverlay | null>(null);
  const gridOverlay = useRef<MapboxOverlay | null>(null);
  const locationClick = useRef(onSelectLocation);
  const hover = useRef(onHoverLocation);
  useEffect(() => {
    hover.current = onHoverLocation;
  }, [onHoverLocation]);
  useEffect(() => {
    locationClick.current = onSelectLocation;
  }, [onSelectLocation]);
  const selectedRegion = regions.find((r) => r.id === regionId);
  const regionFeature = boundaries?.features.find((feature) => feature.properties.id === regionId);
  const name = selectedRegion?.name ?? "서울";
  const showLocationCounts = zoom >= 15;
  // A painted background needs contrast even when another legend tab is selected.
  const boostPoints = showFill || showMarkets;
  const overlayOpacity = zoom < 11 ? 0.19 : zoom < 13 ? 0.34 : zoom < 15 ? 0.58 : 0.82;
  const boostedOpacity = zoom < 11 ? 0.6 : 0.9;
  const pointOpacity = boostPoints ? boostedOpacity : activeLayer ? overlayOpacity : 1;
  const selectableBoundaries = useMemo(
    () =>
      boundaries && {
        ...boundaries,
        features: boundaries.features.filter((feature) => feature.properties.id !== regionId),
      },
    [boundaries, regionId],
  );
  const changeRegion = useCallback(
    (id: string) => {
      if (id === regionId || !regions.some((region) => region.id === id)) return;
      setPlaying(false);
      setError("");
      setProgress(initialProgress);
      setLoaded(null);
      setHoveredRegionId(null);
      onClearSelection();
      setRegionId(id);
      onRegionChange(id);
    },
    [regionId, regions, onClearSelection, onRegionChange],
  );
  const extensions = useMemo(
    () => [new DataFilterExtension({ filterSize: 1, categorySize: 2 })],
    [],
  );
  useEffect(() => {
    if (!map) return;
    let viewportWidth = 0;
    let viewportHeight = 0;
    const control = new MapboxOverlay({
      interleaved: false,
      pickingRadius: 3,
      layers: [],
      onResize: ({ width, height }) => {
        viewportWidth = width;
        viewportHeight = height;
      },
      onAfterRender: ({ gl }) => {
        const canvas = gl.canvas;
        if (!(canvas instanceof HTMLCanvasElement)) return;
        const container = map.getContainer();
        // Hide frames rendered with Deck's initial viewport before it matches the map's layout.
        // Compare CSS sizes only: the two canvases manage their backing buffers independently.
        const ready =
          viewportWidth > 0 &&
          viewportHeight > 0 &&
          Math.abs(viewportWidth - container.clientWidth) <= 1 &&
          Math.abs(viewportHeight - container.clientHeight) <= 1;
        canvas.style.visibility = ready ? "visible" : "hidden";
      },
    });
    map.addControl(control);
    overlay.current = control;
    return () => {
      map.removeControl(control);
      overlay.current = null;
    };
  }, [map]);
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
    if (!map || !selectedRegion) return;
    const [west, south, east, north] = selectedRegion.bbox;
    onRegionBoundsChange(selectedRegion.bbox);
    if (skipNextFitRef.current) {
      skipNextFitRef.current = false;
      return;
    }
    // 좁은 화면에서는 크기 변경과 지역 클릭이 같은 프레임에 일어날 수 있습니다.
    map.resize();
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 45, duration: 600, maxZoom: 11 },
    );
  }, [map, selectedRegion, onRegionBoundsChange]);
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
  useEffect(() => {
    if (!selectedRegion || data) return;
    const controller = new AbortController();
    loadRegionDataset(regionId, controller.signal, (value) => {
      if (!controller.signal.aborted) setProgress(value);
    })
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
  }, [selectedRegion, regionId, attempt, data]);
  const max = data ? lastAvailableMonth(data.manifest) : 0,
    min = data?.manifest.minMonth ?? 0;
  const currentMonth = Math.max(min, Math.min(max, month ?? min));
  const displayedMonth = data ? currentMonth : null;
  useEffect(() => onMonthChange(displayedMonth), [displayedMonth, onMonthChange]);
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
  const sigunguData = sigungu?.regionId === regionId ? sigungu.data : null;
  const areaFeature =
    (area?.regionId === regionId &&
      sigunguData?.features.find((feature) => feature.properties.code === area.code)) ||
    null;
  const [populationTab, setPopulationTab] = useState<"dong" | "grid">("dong");
  const showPopulation = populationEnabled && populationTab === "dong";
  const sgisDistrict = useMemo(
    () =>
      areaFeature
        ? { code: areaFeature.properties.code, bounds: areaBounds(areaFeature.geometry) }
        : null,
    [areaFeature],
  );
  const sgis = useSgisGrid(
    populationEnabled && populationTab === "grid",
    map,
    monthYear(currentMonth),
    sgisDistrict,
  );
  const { grid: sgisGrid, year: sgisYear, meters: sgisMeters, metric: sgisMetric } = sgis;
  const areaCode = areaFeature?.properties.code ?? null;
  useEffect(() => onAreaCodeChange(areaCode), [areaCode, onAreaCodeChange]);
  const areaChoices = useMemo(() => (sigunguData ? areaOptions(sigunguData) : []), [sigunguData]);
  // 동별 Worker가 시군구 필터용 점 배정도 하므로, 둘 중 하나만 필요해도 돌립니다.
  const dongCardCode =
    card?.kind === "dong" && card.regionId === regionId && showDongs ? card.code : null;
  const dong = useDongStatistics(
    showDongs || !!areaCode,
    data,
    from,
    currentMonth,
    codes,
    dongCardCode,
    includeTemporary,
  );
  const permitMetrics = usePermitMetrics(showDongs, regionId, dong.boundaries);
  const scopeLabel = useMemo(() => {
    if (!category) return "전체 업종";
    return displayCategoryById(category)?.name ?? category;
  }, [category]);
  const population = usePopulation(showPopulation || showDongs, regionId);
  const populationMonth = formatMonth(currentMonth).replace(".", "-");
  const populationMonthIndex = population.data?.months.indexOf(populationMonth) ?? -1;
  const populationFeatures = useMemo(() => {
    if (!population.boundaries || !population.data) return null;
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
  const areaMask = useMemo(
    () =>
      areaFeature && dong.boundaries
        ? areaDongMask(
            dong.boundaries.features.map((feature) => feature.properties.code),
            areaFeature.properties,
          )
        : null,
    [areaFeature, dong.boundaries],
  );
  const areaFlags = useMemo(
    () =>
      areaMask && dong.assignments
        ? dong.assignments.map((owners) => areaPointFlags(owners, areaMask))
        : null,
    [areaMask, dong.assignments],
  );
  const areaCounts = useMemo(
    () =>
      data && areaMask && dong.assignments
        ? areaMonthlyCounts(
            [data.open, data.close],
            dong.assignments,
            areaMask,
            data.manifest.minMonth,
            data.manifest.maxMonth,
            data.manifest.categories.length,
            !includeTemporary,
          )
        : null,
    [data, areaMask, dong.assignments, includeTemporary],
  );
  const normalMonthlyCounts = useMemo(
    () =>
      data
        ? filterMonthlyCounts(
            [data.open, data.close],
            data.manifest.minMonth,
            data.manifest.maxMonth,
            data.manifest.categories.length,
            true,
          )
        : null,
    [data],
  );
  const areaPending = !!areaCode && !areaCounts;
  // manifest의 monthlyCounts와 같은 배치. 시군구·한시 제외 설정을 반영합니다.
  const monthlyCounts = areaCode
    ? areaCounts
    : ((includeTemporary ? data?.manifest.monthlyCounts : normalMonthlyCounts) ?? null);
  const areaName = areaFeature ? `${name} ${areaFeature.properties.label}` : name;
  const changeArea = useCallback(
    (code: string | null) => {
      setPlaying(false);
      setPreviewArea(null);
      onClearSelection();
      setArea(code ? { code, regionId } : null);
    },
    [regionId, onClearSelection],
  );
  // GPS 위치로 이동 시 해당 좌표가 속한 시도로 자동 전환(현재 카메라 위치 유지).
  useEffect(() => {
    if (!gpsTarget || !boundaries || gpsTarget.seq === lastGpsSeqRef.current) return;
    lastGpsSeqRef.current = gpsTarget.seq;
    const locate = createPolygonLocator(boundaries.features.map((f) => f.geometry));
    const idx = locate(gpsTarget.lng, gpsTarget.lat);
    if (idx < 0) return;
    const targetRegionId = boundaries.features[idx].properties.id;
    if (targetRegionId !== regionId) {
      skipNextFitRef.current = true;
      // oxlint-disable-next-line react/set-state-in-effect
      changeRegion(targetRegionId);
    } else if (area) {
      skipNextFitRef.current = true;
      changeArea(null);
    }
  }, [gpsTarget, boundaries, regionId, area, changeRegion, changeArea]);
  useEffect(() => {
    if (!map || !selectedRegion) return;
    const key = areaFeature?.properties.code ?? null;
    if (areaFit.current === key) return;
    const previous = areaFit.current;
    areaFit.current = key;
    // 지역 단위 맞춤은 지역 effect가 합니다. 여기서는 시군구를 벗어날 때만 다시 맞춥니다.
    if (!areaFeature && previous === null) return;
    const bbox = areaFeature ? areaBounds(areaFeature.geometry) : selectedRegion.bbox;
    onRegionBoundsChange(bbox);
    if (skipNextFitRef.current) {
      skipNextFitRef.current = false;
      return;
    }
    map.fitBounds(
      [
        [bbox[0], bbox[1]],
        [bbox[2], bbox[3]],
      ],
      { padding: 60, duration: 600, maxZoom: areaFeature ? 14 : 11 },
    );
  }, [map, selectedRegion, areaFeature, onRegionBoundsChange]);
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
                  dongMetric === "net"
                    ? null
                    : dongLedgerMapValue(dongMetric, ledger, pop);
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
  }, [
    basePalette,
    showDongs,
    layerStyles.biz,
    layerStyles.dong,
    layerStyles.population.palette,
  ]);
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
    const before = areaFillAnchor(map.getStyle().layers);
    for (const id of [AREA_HIGHLIGHTS, DONG_BACKGROUND]) {
      map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer(
        { id, source: id, type: "fill", paint: { "fill-color": ["to-color", ["get", "color"]] } },
        before,
      );
    }
    map.addLayer(
      { id: DONG_BORDER, source: DONG_BACKGROUND, type: "line", paint: { "line-width": 0.7 } },
      before,
    );
    const grid = installGridOverlay(map);
    gridOverlay.current = grid.control;
    return () => {
      gridOverlay.current = null;
      grid.remove();
      for (const id of [DONG_BORDER, DONG_BACKGROUND, AREA_HIGHLIGHTS]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      for (const id of [DONG_BACKGROUND, AREA_HIGHLIGHTS]) {
        if (map.getSource(id)) map.removeSource(id);
      }
    };
  }, [map]);
  useEffect(() => {
    if (!map) return;
    const fillAlpha = Math.round(
      (showPopulation ? layerStyles.population.opacity : layerStyles.dong.opacity) * 255,
    );
    const withAlpha = (color: [number, number, number, number]): [number, number, number, number] =>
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
  const visibleFlags = useMemo(() => {
    if (!data) return null;
    if (!areaFlags && includeTemporary) return null;
    return [data.open, data.close].map((points, kind) => {
      const areaF = areaFlags?.[kind];
      const temp = !includeTemporary ? points.temp : undefined;
      const flags = new Float32Array(points.length);
      for (let i = 0; i < points.length; i++) {
        flags[i] = (!areaF || areaF[i]) && !temp?.[i] ? 1 : 0;
      }
      return flags;
    });
  }, [data, areaFlags, includeTemporary]);
  const locations = useMemo(
    () =>
      data
        ? groupLocations([data.open, data.close], from, currentMonth, codes, visibleFlags)
        : new Map<string, LocationGroup>(),
    [data, from, currentMonth, codes, visibleFlags],
  );
  const overlappingLocations = useMemo(
    () => [...locations.values()].filter((group) => group.ids.length > 1),
    [locations],
  );
  const binaryData = useMemo(
    () =>
      data &&
      [data.open, data.close].map((points, kind) => {
        // 점별 필터 카테고리: [업종 코드, 표시 가능 여부(시군구 + 한시 제외 반영)].
        const flags = visibleFlags?.[kind];
        const category = new Float32Array(points.length * 2);
        for (let i = 0; i < points.length; i++) {
          category[i * 2] = points.cat[i];
          category[i * 2 + 1] = flags ? flags[i] : 1;
        }
        return {
          length: points.length,
          attributes: {
            getPosition: { value: points.pos, size: 2 },
            getFilterValue: { value: points.month, size: 1 },
            getFilterCategory: { value: category, size: 2 },
          },
        };
      }),
    [data, visibleFlags],
  );
  const selectedGeometry = areaFeature?.geometry ?? regionFeature?.geometry;
  const gridGeometry = populationEnabled && populationTab === "grid" ? selectedGeometry : undefined;
  const cellInRegion = useMemo(
    () => (gridGeometry ? gridBoundary(gridGeometry) : null),
    [gridGeometry],
  );
  const visibleSgisGrid = useMemo(
    () =>
      sgisGrid && cellInRegion
        ? {
            ...sgisGrid,
            features: sgisGrid.features.filter(({ geometry }) =>
              cellInRegion(geometry.coordinates[0]),
            ),
          }
        : null,
    [sgisGrid, cellInRegion],
  );
  useEffect(() => {
    if (map?.getLayer(DONG_BACKGROUND)) {
      map.setPaintProperty(DONG_BACKGROUND, "fill-opacity", muteFill ? 0.52 : 1);
      map.setPaintProperty(DONG_BORDER, "line-opacity", muteFill ? 0.48 : 1);
    }
  }, [map, muteFill]);
  useEffect(() => {
    gridOverlay.current?.setProps({
      layers: visibleSgisGrid
        ? [
            sgisGridLayer(
              visibleSgisGrid,
              sgisMetric,
              sgisMeters,
              palette,
              DONG_BACKGROUND,
              muteFill,
              layerStyles.population.opacity,
            ),
          ]
        : [],
    });
  }, [map, visibleSgisGrid, sgisMetric, sgisMeters, palette, muteFill, layerStyles.population.opacity]);
  useEffect(() => {
    if (!overlay.current) return;
    const darkBiz = resolveBizColors(MAP_PALETTE.dark, layerStyles.biz);
    const bizScale = BIZ_SIZE_SCALE[layerStyles.biz.size];
    const openColor: Color = showElevation
      ? [...darkBiz.open, 255]
      : [...palette.open, boostPoints ? 255 : 190];
    const closeColor: Color = showElevation
      ? [255, 192, 131, 255]
      : showMarkets
        ? [...palette.closeInk, 255]
        : [...palette.close, 220];
    const openOutline: Color = [...MAP_PALETTE.dark.mapLand, 240];
    const hasPointOverlayAt = (x: number, y: number) =>
      hasCultureFacilityAt(map, x, y) ||
      hasHospitalAt(map, x, y) ||
      hasTraditionalMarketAt(map, x, y) ||
      hasSchoolAt(map, x, y);
    const regionLayer = selectableBoundaries
      ? new GeoJsonLayer<RegionProperties>({
          id: "playback-region-selection",
          data: selectableBoundaries,
          pickable: true,
          filled: true,
          stroked: false,
          getFillColor: [0, 0, 0, 0],
          onClick: (info) => {
            if (!regionSelectMode && hasMarketAt(map, info.x, info.y)) return false;
            if (info.object && (regionSelectMode || !hasPointOverlayAt(info.x, info.y))) {
              changeRegion(info.object.properties.id);
              return true;
            }
            return false;
          },
        })
      : null;
    // 상위 시도 점선 보더는 세부 시군구 선택 시에도 항상 유지합니다.
    const regionOutline = regionFeature
      ? new GeoJsonLayer<RegionProperties, PathStyleExtensionProps>({
          id: "region-outline",
          data: regionFeature,
          pickable: false,
          filled: false,
          stroked: true,
          getLineColor: theme === "dark" ? [163, 163, 163, 110] : [107, 107, 107, 110],
          getLineWidth: 1.5,
          lineWidthUnits: "pixels",
          getDashArray: [2, 2],
          dashUnits: "pixels",
          extensions: [new PathStyleExtension({ dash: true })],
          updateTriggers: { getLineColor: [theme] },
        })
      : null;
    const showAreaGrid = regionSelectMode || regionSheet.open;
    const sheetDrillTarget =
      regionSheet.open && regionSheet.drilledCode && sigunguData
        ? (sigunguData.features.find((f) => f.properties.code === regionSheet.drilledCode)
            ?.properties ?? null)
        : null;
    const selectableAreas =
      showAreaGrid && sigunguData
        ? selectableAreaFeatures(
            sigunguData,
            regionSheet.open ? sheetDrillTarget : (areaFeature?.properties ?? null),
          )
        : null;
    const highlightedAreaCode = activeHoveredAreaCode ?? previewArea;
    const previewInSelectable =
      !previewArea ||
      !!selectableAreas?.features.some((f) => f.properties.code === previewArea);
    const previewFallbackFeature =
      previewArea && !previewInSelectable
        ? sigunguData?.features.find((f) => f.properties.code === previewArea)
        : null;
    const previewOutlineLayer = previewFallbackFeature
      ? new GeoJsonLayer<SigunguProperties>({
          id: "sigungu-preview-outline",
          data: previewFallbackFeature,
          pickable: false,
          filled: true,
          stroked: true,
          getFillColor: [...palette.accent, 42],
          getLineColor: [...palette.accent, 230],
          getLineWidth: 2.2,
          lineWidthUnits: "pixels",
          updateTriggers: { getFillColor: [palette], getLineColor: [palette] },
        })
      : null;
    const sigunguSelectLayer = selectableAreas
      ? new GeoJsonLayer<SigunguProperties>({
          id: "sigungu-map-select",
          data: selectableAreas,
          pickable: regionSelectMode,
          filled: true,
          stroked: true,
          getFillColor: (f) =>
            f.properties.code === highlightedAreaCode ? [...palette.accent, 42] : [0, 0, 0, 0],
          getLineColor: (f) =>
            f.properties.code === highlightedAreaCode
              ? [...palette.accent, 230]
              : theme === "dark"
                ? [242, 244, 246, 75]
                : [17, 24, 39, 65],
          getLineWidth: (f) => (f.properties.code === highlightedAreaCode ? 2.2 : 1),
          lineWidthUnits: "pixels",
          updateTriggers: {
            getFillColor: [highlightedAreaCode, palette],
            getLineColor: [highlightedAreaCode, palette, theme],
            getLineWidth: [highlightedAreaCode],
          },
          onClick: (info) => {
            if (!regionSelectMode || !info.object) return false;
            setPlaying(false);
            const nextCode = nextAreaOnMapClick(
              info.object.properties,
              areaFeature?.properties ?? null,
            );
            changeArea(nextCode);
            return true;
          },
        })
      : null;
    const areaOutline = areaFeature
      ? new GeoJsonLayer<SigunguProperties>({
          id: "sigungu-selected",
          data: areaFeature,
          pickable: false,
          filled: false,
          stroked: true,
          getLineColor: [...palette.accent, 255],
          getLineWidth: 2,
          lineWidthUnits: "pixels",
          updateTriggers: { getLineColor: [palette] },
        })
      : null;
    const dongLayer =
      showDongs && dongFeatures
        ? new GeoJsonLayer<DongProperties & { open: number; close: number }>({
            id: "dong-net-change",
            data: dongFeatures,
            pickable: !regionSelectMode,
            filled: true,
            stroked: false,
            getFillColor: [0, 0, 0, 0],
            onClick: (info) => {
              if (
                !info.object ||
                hasPointOverlayAt(info.x, info.y) ||
                hasMarketAt(map, info.x, info.y)
              )
                return false;
              setPlaying(false);
              setCard({
                kind: "dong",
                code: info.object.properties.code,
                regionId,
                point: { x: info.x, y: info.y },
                pinned: true,
              });
              return true;
            },
          })
        : null;
    const populationLayer =
      showPopulation && populationFeatures
        ? new GeoJsonLayer({
            id: "resident-population",
            data: populationFeatures,
            pickable: !regionSelectMode,
            filled: true,
            stroked: false,
            getFillColor: [0, 0, 0, 0],
            onClick: (info) => {
              if (
                !info.object ||
                hasPointOverlayAt(info.x, info.y) ||
                hasMarketAt(map, info.x, info.y) ||
                (map && hasRidershipAt(map, info.x, info.y))
              )
                return false;
              setPlaying(false);
              setCard({
                kind: "population",
                code: info.object.properties.code,
                regionId,
                point: { x: info.x, y: info.y },
                pinned: true,
              });
              return true;
            },
          })
        : null;
    overlay.current.setProps({
      onHover: (info) => {
        if (regionSelectMode) {
          hover.current(null, info.x, info.y);
          setCard(null);
          if (info.picked && info.layer?.id === "sigungu-map-select" && info.object) {
            setHoveredAreaCode((info.object.properties as SigunguProperties).code);
            setHoveredRegionId(null);
          } else {
            setHoveredAreaCode(null);
            const id = info.object?.properties?.id;
            setHoveredRegionId(typeof id === "string" && id !== regionId ? id : null);
          }
          if (map) map.getCanvas().style.cursor = info.picked ? "pointer" : "";
          return;
        }
        const overOverlayPoint = hasPointOverlayAt(info.x, info.y);
        let group: LocationGroup | undefined;
        if (info.picked && info.layer?.id === "same-location-counts") {
          group = info.object as LocationGroup;
        } else if (info.picked && data && info.index >= 0) {
          const kind =
            info.layer?.id === `region-events-${regionId}-0`
              ? 0
              : info.layer?.id === `region-events-${regionId}-1`
                ? 1
                : null;
          if (kind !== null) {
            const points = kind === 0 ? data.open : data.close;
            group = locations.get(
              locationKey(points.pos[info.index * 2], points.pos[info.index * 2 + 1]),
            );
          }
        }
        if (group && (overOverlayPoint || (map && hasRidershipAt(map, info.x, info.y))))
          group = undefined;
        if (group) setPlaying(false);
        hover.current(group ?? null, info.x, info.y);
        // Map card preview: a dong, a 읍·면·동, or a census grid cell under the pointer.
        let place: PlaceCard | null = null;
        if (
          !group &&
          !overOverlayPoint &&
          !(map && hasRidershipAt(map, info.x, info.y)) &&
          !hasMarketAt(map, info.x, info.y)
        ) {
          const layerId = info.layer?.id;
          const point = { x: info.x, y: info.y };
          if (
            info.picked &&
            info.object &&
            (layerId === "dong-net-change" || layerId === "resident-population")
          ) {
            place = {
              kind: layerId === "dong-net-change" ? "dong" : "population",
              code: info.object.properties.code,
              regionId,
              point,
              pinned: false,
            };
          } else if (!info.picked && sgisGrid) {
            const cell = gridOverlay.current?.pickObject({
              x: info.x,
              y: info.y,
              layerIds: ["sgis-grid"],
            })?.object;
            if (cell)
              place = {
                kind: "grid",
                metric: sgisMetric,
                value: cell.properties.value,
                population: cell.properties.population,
                workers: cell.properties.workers,
                businesses: cell.properties.businesses,
                label: SGIS_GRID_SCALES[sgisMeters].label,
                year: sgisYear,
                point,
                pinned: false,
              };
          }
        }
        setCard((current) => (current?.pinned ? current : place));
        const id = info.object?.properties?.id;
        setHoveredRegionId(typeof id === "string" && id !== regionId ? id : null);
        if (map) map.getCanvas().style.cursor = info.picked || overOverlayPoint ? "pointer" : "";
      },
      getTooltip: (info) => {
        if (regionSelectMode && info.layer?.id === "sigungu-map-select" && info.object) {
          const props = info.object.properties as SigunguProperties;
          const isSelected = areaFeature?.properties.code === props.code;
          const hint = isSelected
            ? "다시 클릭하면 상위 지역"
            : props.kind === "si"
              ? "클릭하여 선택 · 이후 구 단위 선택"
              : "클릭하여 지역 선택";
          return {
            text: `${props.label} · ${hint}`,
            style: { ...tooltipStyle, padding: "8px 10px" },
          };
        }
        if (!regionSelectMode && hasPointOverlayAt(info.x, info.y)) return null;
        const overStation = () => !!map && hasRidershipAt(map, info.x, info.y);
        const feature = info.object as
          Feature<Polygon | MultiPolygon, RegionProperties> | undefined;
        if (
          !feature?.properties?.id ||
          feature.properties.id === regionId ||
          (!regionSelectMode && (overStation() || hasMarketAt(map, info.x, info.y)))
        )
          return null;
        return {
          text: feature.properties.name + " · 클릭하여 재생 지역 변경",
          style: {
            ...tooltipStyle,
            padding: "8px 10px",
          },
        };
      },
      layers: [
        regionLayer,
        populationLayer,
        dongLayer,
        regionOutline,
        ...(data && binaryData
          ? [data.open, data.close].map(
              (points, kind) =>
                new ScatterplotLayer({
                  id: `region-events-${regionId}-${kind}`,
                  data: binaryData[kind],
                  visible: kind === 0 ? layerStyles.biz.showOpen : layerStyles.biz.showClose,
                  extensions,
                  filterRange: [from - 0.5, currentMonth + 0.5],
                  filterCategories: [codes, [1]],
                  pickable: !regionSelectMode,
                  filled: true,
                  stroked: kind === 1 || boostPoints,
                  opacity: pointOpacity,
                  autoHighlight: pointOpacity < 1,
                  highlightColor: [...palette.accent, 230],
                  getRadius: 16 * bizScale,
                  radiusMinPixels:
                    (boostPoints
                      ? kind === 0
                        ? 2
                        : 1.6
                      : pointOpacity < 1
                        ? 1.25
                        : 1.5) * bizScale,
                  radiusMaxPixels: 6 * bizScale,
                  getFillColor: kind === 0 ? openColor : [0, 0, 0, 0],
                  getLineColor: kind === 0 ? openOutline : closeColor,
                  updateTriggers: {
                    getFillColor: [palette, showElevation, boostPoints, layerStyles.biz],
                    getLineColor: [palette, showElevation, showMarkets, layerStyles.biz],
                  },
                  lineWidthUnits: "pixels",
                  getLineWidth: showElevation
                    ? kind === 0
                      ? 0.8
                      : 1.6
                    : boostPoints && kind === 0
                      ? 0.65
                      : 1.3,
                  onClick: (info) => {
                    if (info.index >= 0 && !hasPointOverlayAt(info.x, info.y)) {
                      setPlaying(false);
                      const group = locations.get(
                        locationKey(points.pos[info.index * 2], points.pos[info.index * 2 + 1]),
                      );
                      locationClick.current(
                        group?.ids ?? [points.ids[info.index]],
                        group?.position,
                        {
                          x: info.x,
                          y: info.y,
                        },
                      );
                      return true;
                    }
                    return false;
                  },
                }),
            )
          : []),
        new TextLayer<LocationGroup>({
          id: "same-location-counts",
          data: overlappingLocations,
          visible:
            !regionSelectMode &&
            showLocationCounts &&
            (layerStyles.biz.showOpen || layerStyles.biz.showClose),
          pickable: !regionSelectMode,
          getPosition: (group) => group.position,
          getText: (group) => String(group.ids.length),
          getSize: 13,
          getColor: [...palette.onSelected, 255],
          background: true,
          getBackgroundColor: [...palette.selected, 240],
          updateTriggers: { getColor: [palette], getBackgroundColor: [palette] },
          backgroundPadding: [6, 4],
          fontFamily: "Pretendard Variable, Pretendard, sans-serif",
          fontWeight: "bold",
          onClick: (info) => {
            if (!info.object || hasPointOverlayAt(info.x, info.y)) return false;
            setPlaying(false);
            locationClick.current(info.object.ids, info.object.position, {
              x: info.x,
              y: info.y,
            });
            return true;
          },
        }),
        sigunguSelectLayer,
        previewOutlineLayer,
        areaOutline,
      ],
    });
  }, [
    data,
    binaryData,
    extensions,
    from,
    currentMonth,
    codes,
    map,
    regionId,
    selectableBoundaries,
    changeRegion,
    locations,
    overlappingLocations,
    showLocationCounts,
    pointOpacity,
    boostPoints,
    showMarkets,
    dongFeatures,
    palette,
    theme,
    showDongs,
    showElevation,
    areaFeature,
    regionFeature,
    showPopulation,
    populationFeatures,
    populationMetric,
    populationMonth,
    sgisGrid,
    sgisMetric,
    sgisYear,
    sgisMeters,
    layerStyles.biz,
    regionSelectMode,
    regionSheet,
    previewArea,
    sigunguData,
    activeHoveredAreaCode,
    changeArea,
  ]);
  useEffect(() => {
    onClearSelection();
  }, [currentMonth, unit, category, includeTemporary, regionId, areaCode, onClearSelection]);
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
    if (!playing || !data) return;
    const timer = window.setTimeout(() => {
      const next = Math.min(max, currentMonth + (unit || 1));
      setMonth(next);
      if (next === max) setPlaying(false);
    }, 700 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, data, max, currentMonth, unit, speed]);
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
      data && monthlyCounts
        ? activitySeries({ ...data.manifest, maxMonth: max, monthlyCounts }, codes, 3)
        : null,
    [data, max, monthlyCounts, codes],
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
              if (av === null && bv === null) return (b.ledger?.active ?? 0) - (a.ledger?.active ?? 0);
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
        detail={dong.detail}
        point={card.point}
        pinned={card.pinned}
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
        onClose={() => setCard(null)}
      />
    ) : card?.kind === "grid" && sgisGrid ? (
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
  const selectDongFromSearch = useCallback(
    (feature: DongFeature) => {
      if (!map) return;
      const [west, south, east, north] = ringBounds(
        polygonsOf(feature.geometry).map(([shell]) => shell),
      );
      setPlaying(false);
      setCard(null);
      if (showDongs) {
        map.once("moveend", () => {
          const center = map.project([(west + east) / 2, (south + north) / 2]);
          setCard({
            kind: "dong",
            code: feature.properties.code,
            regionId,
            point: { x: center.x, y: center.y },
            pinned: true,
          });
        });
      }
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 160, maxZoom: 14, duration: 500 },
      );
    },
    [map, regionId, showDongs],
  );
  const step = (direction: number) => {
    setPlaying(false);
    setMonth(Math.max(min, Math.min(max, currentMonth + direction * (unit || 1))));
  };
  const anyLoading =
    (!data && !error) ||
    (showDongs && !dong.result && !dong.error) ||
    (showPopulation && !population.data && !population.error);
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
              <div className="dn-seg" role="tablist" aria-label="인구 지도 단위">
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
                loaded={!!population.data}
                error={population.error}
                retry={population.retry}
                matched={0}
                total={0}
                scale={populationScale}
              />
            ) : (
              <SgisGridPanel
                {...sgis}
                mode="controls"
                palette={palette}
                onZoom={() => map?.easeTo({ zoom: sgis.minZoom, duration: 400 })}
                currentZoom={sgis.zoom}
              />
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
                  <When
                    label=""
                    value={sgisYear === null ? "—" : `${sgisYear}년`}
                    linked
                  />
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
                  loaded={!!population.data}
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
                <SgisGridPanel
                  {...sgis}
                  mode="legend"
                  palette={palette}
                  onZoom={() => map?.easeTo({ zoom: sgis.minZoom, duration: 400 })}
                  currentZoom={sgis.zoom}
                />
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
          categories={categories}
          category={category}
          onCategoryChange={(value) => {
            setPlaying(false);
            onCategoryChange(value);
          }}
          categoryCounts={categoryCounts}
          categoryError={categoryError}
          onRetryCategories={onRetryCategories}
          dongBoundaries={dong.boundaries}
          onSelectDong={selectDongFromSearch}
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
          onOpenRank={() => {
            onMobileLayerOpenChange?.(false);
            onMobileRankOpenChange?.(true);
          }}
        />
      </div>
      {data && showRanks && (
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
        >
          {rankContent}
        </RankPanel>
      )}
      {data && areaPending ? (
        <PlaybackBarLoading
          rankOpen={rankOpen}
          layerOpen={layerOpen}
          text={dong.error ? "시군구로 나누지 못했습니다" : `${areaName} 기록을 시군구로 나누는 중`}
        />
      ) : data ? (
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
      {dongDock &&
        createPortal(
          <DongLegend
            metric={dongMetric}
            onMetric={setDongMetric}
            menuSlot={menuSlots?.dong}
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
              data
                ? "행정동 경계와 동별 집계를 준비하는 중…"
                : "지역 재생 자료 준비 후 동별로 집계합니다."
            }
            error={dong.error}
            retry={dong.retry}
            palette={palette}
            subCategoryFallbackNote={subCategoryFallbackNote}
          />,
          dongDock,
        )}
      {placeCard}
      {regionSelectMode && (
        <MapNote
          secondaryLabel={
            areaFeature
              ? areaFeature.properties.kind === "gu" && areaFeature.properties.parent
                ? `${sigunguData?.features.find((f) => f.properties.code === areaFeature.properties.parent)?.properties.name ?? "상위 시"} 전체`
                : `${name} 전체`
              : undefined
          }
          onSecondaryAction={
            areaFeature
              ? () =>
                  changeArea(
                    areaFeature.properties.kind === "gu" ? areaFeature.properties.parent : null,
                  )
              : undefined
          }
          actionLabel="완료"
          onAction={onExitRegionSelectMode}
        >
          <b>{areaFeature ? areaFeature.properties.label : `${name} 전체`}</b> ·{" "}
          {areaFeature?.properties.kind === "si"
            ? "하위 구 또는 다른 시군을 눌러 선택"
            : "지도에서 시군구 또는 다른 시도를 눌러 선택"}
        </MapNote>
      )}
      {!regionSelectMode && data && !error && opens === 0 && closes === 0 && (
        <MapNote
          actionLabel={category ? "전체 업종 보기" : unit !== 12 ? "12개월로 보기" : undefined}
          onAction={category ? () => changeCategory("") : unit !== 12 ? () => setUnit(12) : undefined}
        >
          {category
            ? `이 기간엔 ‘${displayCategoryById(category)?.name ?? category}’ 기록이 없습니다`
            : "이 기간엔 개업·폐업 기록이 없습니다"}
        </MapNote>
      )}
      {(error || boundaryError || sigunguError || (areaCode && dong.error)) && (
        <div className={styles["toasts"]}>
          {sigunguError && (
            <Toast onRetry={() => setSigunguAttempt((value) => value + 1)}>{sigunguError}</Toast>
          )}
          {areaCode && dong.error && <Toast onRetry={dong.retry}>{dong.error}</Toast>}
          {error && (
            <Toast
              retryLabel="다시 조회"
              onRetry={() => {
                setError("");
                setProgress(initialProgress);
                setAttempt((value) => value + 1);
              }}
            >
              {error}
            </Toast>
          )}
          {boundaryError && (
            <Toast onRetry={() => setBoundaryAttempt((value) => value + 1)}>
              {boundaryError} 지역은 왼쪽 위 목록에서 고를 수 있습니다.
            </Toast>
          )}
        </div>
      )}
    </>
  );
}
