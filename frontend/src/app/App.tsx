import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import * as maplibregl from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import styles from "./App.module.css";
import popupStyles from "../features/business/MapPopup.module.css";
import { popupLeft, POPUP_WIDTH } from "../ui/popupPosition";
import cardStyles from "../ui/MapCard.module.css";
import fallbackStyles from "./PlaybackFallback.module.css";
import "../styles/maplibre.css";
import type { LocationGroup } from "../features/business/locationGroups";
import LocationRecords from "../features/business/LocationRecords";
import BusinessStatus from "../features/business/BusinessStatus";
import { formatAddress, formatDate } from "../lib/format";
import {
  businessCategoryDisplay,
  businessLifecycle,
  businessLifecycleLabel,
  fetchBusiness,
  located,
} from "../data/business";
import type { Business } from "../data/business";
import type { MapPalette } from "../lib/theme";
import { ArrowUpRight, ChevronLeft, X } from "lucide-react";
import PlaybackBoundary from "./PlaybackBoundary";
import SubwayOverlay from "../features/subway/SubwayOverlay";
import ElevationOverlay, { ELEVATION_SOURCE } from "../features/elevation/ElevationOverlay";
import LandZonesOverlay from "../features/land-zones/LandZonesOverlay";
import LandPriceOverlay from "../features/land-price/LandPriceOverlay";
import CommercialRentOverlay from "../features/commercial-rent/CommercialRentOverlay";
import MapRail from "../ui/MapRail";
import LayerPanel, { countActiveMapLayers, type LayerSection } from "../ui/LayerPanel";
import InfoDock from "../ui/InfoDock";
import { stackMapPanel } from "../ui/mapPanelStack";
import { holdMobileSlot, onMobileSlotHeld } from "../ui/mobileSlot";
import { useIsMobile } from "../ui/useIsMobile";
import { DEFAULT_LAYERS, FILL_KEYS, LEGEND_KEYS, toggleLayerState } from "../ui/layers";
import type { DockKey, LayerKey, LayerState } from "../ui/layers";
import type { RankTab } from "../ui/RankPanel";
import { DISPLAY_CATEGORIES } from "../data/displayCategories";
import { MAP_PALETTE, mutedBasemapPaint } from "../lib/theme";
import type { Theme } from "../lib/theme";
import { useDelayedLoading } from "../lib/useDelayedLoading";
import { LoadLine } from "../ui/States";
import {
  cloneDefaultStyles,
  loadLayerStyles,
  saveLayerStyles,
  type LayerStyles,
} from "../ui/layerStyles";

const NationalPlayback = lazy(() => import("../features/playback/NationalPlayback"));
maplibregl.setWorkerUrl(mapWorkerUrl);

/** 선택한 업소 표시 레이어에 테마 색을 칠합니다. */
function applySelectedPaint(map: maplibregl.Map, palette: MapPalette) {
  map.setPaintProperty("selected-business-halo", "circle-color", palette.accentHex);
  map.setPaintProperty("selected-business-halo", "circle-stroke-color", palette.accentHex);
  map.setPaintProperty("selected-business-core", "circle-color", palette.accentHex);
  map.setPaintProperty("selected-business-core", "circle-stroke-color", palette.mapLandHex);
}

export default function App() {
  // 다크 우선: 저장된 값이 "light"일 때만 라이트 모드로 시작합니다.
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem("permit-map-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const initialTheme = useRef(theme);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [zoom, setZoom] = useState(10);
  const [playbackRegionVersion, setPlaybackRegionVersion] = useState(0);
  const [playbackRegionId, setPlaybackRegionId] = useState("seoul");
  const [areaCode, setAreaCode] = useState<string | null>(null);
  const [playbackMonth, setPlaybackMonth] = useState<number | null>(null);
  const [, setRegionBounds] = useState<[number, number, number, number] | null>(null);
  const mobile = useIsMobile();
  // 레이어 패널, 레이어 스타일, 하위 컨트롤 슬롯, 틀 없는 범례.
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [layerStyles, setLayerStyles] = useState<LayerStyles>(loadLayerStyles);
  const [dongSequential, setDongSequential] = useState(false);
  const [mapLoading, setMapLoading] = useState(false);
  const [regionSelectMode, setRegionSelectMode] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [gpsTarget, setGpsTarget] = useState<{ lng: number; lat: number; seq: number } | null>(
    null,
  );
  const showLoadLine = useDelayedLoading(mapLoading);

  const locateMe = useCallback(() => {
    if (!mapInstance) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsError("이 브라우저에서는 위치 기능을 지원하지 않습니다.");
      return;
    }
    setGpsError("");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const { longitude: lng, latitude: lat } = coords;
        setLocating(false);
        setGpsTarget({ lng, lat, seq: Date.now() });
        const pointData = {
          type: "FeatureCollection" as const,
          features: [
            {
              type: "Feature" as const,
              properties: {},
              geometry: { type: "Point" as const, coordinates: [lng, lat] },
            },
          ],
        };
        const existing = mapInstance.getSource("user-location") as
          | maplibregl.GeoJSONSource
          | undefined;
        if (existing) {
          existing.setData(pointData);
        } else {
          const palette = MAP_PALETTE[theme];
          mapInstance.addSource("user-location", { type: "geojson", data: pointData });
          mapInstance.addLayer({
            id: "user-location-halo",
            type: "circle",
            source: "user-location",
            paint: {
              "circle-radius": 16,
              "circle-color": palette.accentHex,
              "circle-opacity": 0.22,
            },
          });
          mapInstance.addLayer({
            id: "user-location-dot",
            type: "circle",
            source: "user-location",
            paint: {
              "circle-radius": 6,
              "circle-color": palette.accentHex,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#ffffff",
            },
          });
        }
        mapInstance.flyTo({
          center: [lng, lat],
          zoom: Math.max(mapInstance.getZoom(), 14),
          duration: 700,
        });
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("위치 권한이 거부되었습니다. 브라우저 설정에서 허용해 주세요.");
        } else if (err.code === err.TIMEOUT) {
          setGpsError("현재 위치를 가져오는 데 시간이 초과되었습니다.");
        } else {
          setGpsError("현재 위치를 확인할 수 없습니다.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [mapInstance, theme]);

  useEffect(() => {
    if (!regionSelectMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRegionSelectMode(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [regionSelectMode]);
  const handleLayerStylesChange = useCallback((next: LayerStyles) => {
    setLayerStyles(next);
    saveLayerStyles(next);
  }, []);
  const showElevation = layers.elevation;
  const [layerOpen, setLayerOpen] = useState(
    () => typeof window !== "undefined" && window.innerWidth > 760,
  );
  const [mobileLayerOpen, setMobileLayerOpen] = useState(false);
  const [layerScroll, setLayerScroll] = useState<{ section: LayerSection; seq: number } | null>(
    null,
  );
  const [menuSlots, setMenuSlots] = useState<Partial<Record<LayerKey, HTMLDivElement | null>>>({});
  const handleSubSlot = useCallback((key: LayerKey, el: HTMLDivElement | null) => {
    setMenuSlots((prev) => (prev[key] === el ? prev : { ...prev, [key]: el }));
  }, []);
  const [dockTab, setDockTab] = useState<DockKey | null>(null);
  const [dockBody, setDockBody] = useState<HTMLDivElement | null>(null);
  const dockTabs = LEGEND_KEYS.filter((key) => layers[key]);
  const activeDockTab = dockTab && dockTabs.includes(dockTab) ? dockTab : (dockTabs.at(-1) ?? null);
  const muteFill = activeDockTab === "commercialRent";
  const dockOpen = activeDockTab !== null;
  // 순위 패널: 데스크톱 열림 상태(범례·재생 바 비켜섬) + 모바일 시트 열림 상태.
  const [rankOpen, setRankOpen] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 1160,
  );
  const [mobileRankOpen, setMobileRankOpen] = useState(false);
  const handleLayerOpenChange = useCallback((next: boolean) => {
    setLayerOpen(next);
    if (next && typeof window !== "undefined" && window.innerWidth < 1160) {
      setRankOpen(false);
    }
  }, []);
  const handleRankOpenChange = useCallback((next: boolean) => {
    setRankOpen(next);
    if (next && typeof window !== "undefined" && window.innerWidth < 1160) {
      setLayerOpen(false);
    }
  }, []);
  const layerOpenRef = useRef(layerOpen);
  useEffect(() => {
    layerOpenRef.current = layerOpen;
  }, [layerOpen]);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1159px)");
    const onChange = () => {
      if (query.matches && layerOpenRef.current) {
        setRankOpen(false);
      }
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  useEffect(() => onMobileSlotHeld(() => setMobileLayerOpen(false)), []);
  useEffect(() => {
    const root = document.documentElement;
    if (!mobile && layerOpen) root.dataset.layerOpen = "true";
    else delete root.dataset.layerOpen;
    if (!mobile && layers.rank && rankOpen) root.dataset.rankOpen = "true";
    else delete root.dataset.rankOpen;
    return () => {
      delete root.dataset.layerOpen;
      delete root.dataset.rankOpen;
    };
  }, [mobile, layerOpen, layers.rank, rankOpen]);
  // 순위 패널: 업종은 늘, 동·역·상권은 그 레이어가 켜졌을 때.
  const [rankTab, setRankTab] = useState<RankTab>("biz");
  const [rankBody, setRankBody] = useState<HTMLDivElement | null>(null);
  const [stationRank, setStationRank] = useState(false);
  const rankTabs: RankTab[] = [
    "biz",
    ...(layers.dong ? (["dong"] as const) : []),
    ...(layers.subway && stationRank ? (["station"] as const) : []),
    ...(layers.commercialRent ? (["market"] as const) : []),
  ];
  const activeRankTab = rankTabs.includes(rankTab) ? rankTab : "biz";
  const rankPortal = (tab: RankTab) => (layers.rank && activeRankTab === tab ? rankBody : null);
  const toggleLayer = (key: LayerKey) => {
    const on = !layers[key];
    setLayers((current) => toggleLayerState(current, key));
    if (on && LEGEND_KEYS.includes(key as DockKey)) {
      setDockTab(key as DockKey);
    }
  };
  const selectFillLayer = (key: LayerKey | null) => {
    setLayers((current) => {
      if (key === null) {
        const next = { ...current };
        for (const fill of FILL_KEYS) next[fill] = false;
        return next;
      }
      if (current[key]) return current;
      return toggleLayerState(current, key);
    });
    if (key && LEGEND_KEYS.includes(key as DockKey)) {
      setDockTab(key as DockKey);
    }
  };
  const resetLayers = () => {
    setLayers(DEFAULT_LAYERS);
    handleLayerStylesChange(cloneDefaultStyles());
  };
  const activeLayerCount = countActiveMapLayers(layers);
  const desktopLayerOpen = !mobile && layerOpen;
  const openLayerMenu = useCallback(
    (key: DockKey) => {
      if (mobile) {
        setMobileRankOpen(false);
        setMobileLayerOpen(true);
      } else {
        handleLayerOpenChange(true);
      }
      setLayerScroll({
        section: FILL_KEYS.includes(key) ? "fill" : "overlay",
        seq: Date.now(),
      });
    },
    [mobile, handleLayerOpenChange],
  );
  const onPlaybackRegionChange = useCallback((id: string) => {
    setAreaCode(null);
    setPlaybackRegionId(id);
    setPlaybackRegionVersion((v) => v + 1);
  }, []);
  const pinned = useRef(false);
  const selectionPopup = useRef<HTMLDivElement | null>(null);
  const [listTop, setListTop] = useState<number | null>(null);
  const [isPinned, setIsPinned] = useState(false);
  const hoveredGroup = useRef<LocationGroup | null>(null);
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number } | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const [selected, setSelected] = useState<Business | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<[number, number] | null>(null);
  const [locationIds, setLocationIds] = useState<number[]>([]);
  const businessPopupOpen = !!selected || locationIds.length > 1;
  // Phones: a pinned business popup takes the slot above the playback bar from the legend.
  const holdsSlot = isPinned && businessPopupOpen;
  useEffect(() => (holdsSlot ? holdMobileSlot() : undefined), [holdsSlot]);
  useLayoutEffect(() => {
    if (businessPopupOpen) return stackMapPanel(selectionPopup.current);
  }, [businessPopupOpen]);
  const clearSelection = useCallback(() => {
    pinned.current = false;
    setIsPinned(false);
    hoveredGroup.current = null;
    setHoverPoint(null);
    setListTop(null);
    detailRequest.current?.abort();
    setSelected(null);
    setLocationIds([]);
    setSelectedPosition(null);
  }, []);

  useEffect(() => {
    if (!mapInstance) return;
    const closePinnedSelection = () => {
      if (pinned.current) clearSelection();
    };
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (selectionPopup.current && event.composedPath().includes(selectionPopup.current)) return;
      closePinnedSelection();
    };
    mapInstance.on("movestart", closePinnedSelection);
    // Close the old popup before the map handles a click on another point.
    document.addEventListener("click", closeOnOutsideClick, true);
    return () => {
      mapInstance.off("movestart", closePinnedSelection);
      document.removeEventListener("click", closeOnOutsideClick, true);
    };
  }, [mapInstance, clearSelection]);
  const [mapError, setMapError] = useState("");
  const [category, setCategory] = useState("");

  useEffect(() => {
    if (!container.current) return;
    let instance: maplibregl.Map;
    let disposed = false;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        center: [126.98, 37.56],
        maxBounds: [
          [123, 31],
          [133, 40],
        ],
        zoom: 10,
        minZoom: 6,
        attributionControl: {
          compact: true,
          customAttribution:
            '자료: <a href="https://www.localdata.go.kr/" target="_blank" rel="noreferrer">행정안전부 LOCALDATA</a> · 경계: <a href="https://sgis.kostat.go.kr/" target="_blank" rel="noreferrer">SGIS</a> / <a href="https://github.com/vuski/admdongkor" target="_blank" rel="noreferrer">vuski</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)',
        },
        style: "/styles/quiet-" + initialTheme.current + ".json",
      });
      map.current = instance;
      const collapseAttrib = () => {
        const attrib = container.current?.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
        if (attrib) {
          attrib.classList.remove("maplibregl-compact-show");
          if (attrib instanceof HTMLDetailsElement) attrib.open = false;
        }
      };
      collapseAttrib();
      instance.on("load", () => {
        if (!disposed) {
          collapseAttrib();
          setMapInstance(instance);
        }
      });
      instance.on("zoom", () => {
        if (!disposed) setZoom(instance.getZoom());
      });
      instance.on("error", (event) => {
        if ("sourceId" in event && event.sourceId === ELEVATION_SOURCE) return;
        if (!disposed) setMapError("지도 일부를 불러오지 못했습니다. 페이지를 새로고침해주세요.");
      });
    } catch {
      map.current?.remove();
      map.current = null;
      // 외부 WebGL 리소스 초기화 실패를 화면에 알립니다.
      // oxlint-disable-next-line react/set-state-in-effect
      setMapError("지도를 시작하지 못했습니다. 브라우저의 WebGL 지원을 확인해주세요.");
      return;
    }
    return () => {
      disposed = true;
      detailRequest.current?.abort();
      instance.remove();
      map.current = null;
    };
  }, []);

  // Show MapLibre attribution on hover (and keyboard focus) instead of requiring a click.
  useEffect(() => {
    if (!mapInstance) return;
    const attrib = container.current?.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    if (!attrib) return;
    const show = () => {
      attrib.classList.add("maplibregl-compact-show");
      if (attrib instanceof HTMLDetailsElement) attrib.open = true;
    };
    const hide = () => {
      attrib.classList.remove("maplibregl-compact-show");
      if (attrib instanceof HTMLDetailsElement) attrib.open = false;
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!attrib.contains(e.relatedTarget as Node | null)) hide();
    };
    attrib.addEventListener("mouseenter", show);
    attrib.addEventListener("mouseleave", hide);
    attrib.addEventListener("focusin", show);
    attrib.addEventListener("focusout", onFocusOut);
    return () => {
      attrib.removeEventListener("mouseenter", show);
      attrib.removeEventListener("mouseleave", hide);
      attrib.removeEventListener("focusin", show);
      attrib.removeEventListener("focusout", onFocusOut);
    };
  }, [mapInstance]);

  useEffect(() => {
    if (!mapInstance) return;
    const data: FeatureCollection<Point> = {
      type: "FeatureCollection",
      features:
        selected && located(selected)
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "Point",
                  coordinates: selectedPosition ?? [selected.longitude!, selected.latitude!],
                },
              },
            ]
          : [],
    };
    const source = mapInstance.getSource("selected-business") as
      maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(data);
    else {
      mapInstance.addSource("selected-business", { type: "geojson", data });
      mapInstance.addLayer({
        id: "selected-business-halo",
        type: "circle",
        source: "selected-business",
        paint: { "circle-radius": 13, "circle-opacity": 0.16, "circle-stroke-width": 1.5 },
      });
      mapInstance.addLayer({
        id: "selected-business-core",
        type: "circle",
        source: "selected-business",
        paint: { "circle-radius": 5, "circle-stroke-width": 2 },
      });
      applySelectedPaint(mapInstance, MAP_PALETTE[initialTheme.current]);
    }
  }, [mapInstance, selected, selectedPosition]);

  useEffect(() => {
    try {
      localStorage.setItem("permit-map-theme", theme);
    } catch {
      /* 저장소가 꺼져 있을 수 있습니다. */
    }
    document.documentElement.dataset.theme = theme;
    if (!mapInstance) return;
    const controller = new AbortController();
    async function applyTheme() {
      try {
        const response = await fetch("/styles/quiet-" + theme + ".json", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Theme unavailable");
        const style: maplibregl.StyleSpecification = await response.json();
        if (controller.signal.aborted) return;
        for (const layer of style.layers) {
          if (!mapInstance!.getLayer(layer.id)) continue;
          const paint: Record<string, Parameters<maplibregl.Map["setPaintProperty"]>[2]> = {
            ...layer.paint,
          };
          for (const [property, value] of Object.entries(mutedBasemapPaint(layer, theme) ?? {})) {
            paint[property] = showElevation ? value : paint[property];
          }
          for (const [property, value] of Object.entries(paint))
            mapInstance!.setPaintProperty(
              layer.id,
              property as Parameters<maplibregl.Map["setPaintProperty"]>[1],
              value,
            );
        }
        applySelectedPaint(mapInstance!, MAP_PALETTE[theme]);
      } catch {
        if (!controller.signal.aborted)
          setMapError("지도 테마를 불러오지 못했습니다. 다시 전환해 주세요.");
      }
    }
    void applyTheme();
    return () => controller.abort();
  }, [theme, showElevation, mapInstance]);

  const selectId = useCallback(async (id: number) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    try {
      const business = await fetchBusiness(id, controller.signal);
      if (!controller.signal.aborted) {
        setSelected(business);
        setMapError("");
      }
    } catch {
      if (!controller.signal.aborted)
        setMapError("상세 정보를 불러오지 못했습니다. 점을 다시 선택해 주세요.");
    }
  }, []);

  const hoverLocation = useCallback(
    (group: LocationGroup | null, x: number, y: number) => {
      if (pinned.current) return;
      if (!group) {
        clearSelection();
        return;
      }
      setHoverPoint({ x, y });
      if (hoveredGroup.current === group) return;
      hoveredGroup.current = group;
      detailRequest.current?.abort();
      setSelected(null);
      setLocationIds(group.ids.length > 1 ? group.ids : []);
      setSelectedPosition(group.position);
      if (group.ids.length === 1) void selectId(group.ids[0]);
    },
    [clearSelection, selectId],
  );
  const pinLocation = useCallback(
    (ids: number[], position?: [number, number], point?: { x: number; y: number }) => {
      pinned.current = true;
      setListTop(null);
      setIsPinned(true);
      hoveredGroup.current = null;
      setHoverPoint(point ?? null);
      setLocationIds(ids);
      setSelectedPosition(position ?? null);
      // Keep the visible record mounted when pinning the same point.
      if (ids.length === 1 && selected?.id === ids[0]) return;
      detailRequest.current?.abort();
      setSelected(null);
      if (ids.length === 1) void selectId(ids[0]);
    },
    [selected, selectId],
  );
  const mapWidth = mapInstance?.getContainer().clientWidth ?? 400;
  const popupWidth = Math.min(POPUP_WIDTH, Math.max(0, mapWidth - 16));
  const popupHeight = mapInstance?.getContainer().clientHeight ?? 600;
  // Keep the header in place when an upward-opening list changes to a shorter detail.
  const above = hoverPoint && hoverPoint.y > popupHeight / 2;
  const detailTop = above && selected && locationIds.length > 1 ? listTop : null;

  const activeStatPalette =
    layers.dong && dongSequential
      ? layerStyles.dong.statPalette
      : layers.population
        ? layerStyles.population.palette
        : layers.landPrice
          ? layerStyles.landPrice.palette
          : null;
  const paletteScopeClass = [
    layerStyles.biz.palette === "safe" ? "biz-safe" : "",
    layers.dong && !dongSequential && layerStyles.dong.palette === "safe" ? "pal-safe" : "",
    layers.dong && !dongSequential && layerStyles.dong.palette === "mintRose"
      ? "pal-mintrose"
      : "",
    layers.dong && !dongSequential && layerStyles.dong.palette === "indigoAmber"
      ? "pal-indigoamber"
      : "",
    activeStatPalette && activeStatPalette !== "blue" ? `pal-${activeStatPalette}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <main className={styles.app} data-theme={theme} data-playback="true">
      <section className={styles["map-panel"]} aria-label="전국 인허가 지도">
        <LoadLine active={showLoadLine} />
        <LayerPanel
          layers={layers}
          layerStyles={layerStyles}
          onLayerStylesChange={handleLayerStylesChange}
          dongSequential={dongSequential}
          onToggle={toggleLayer}
          onSelectFill={selectFillLayer}
          onReset={resetLayers}
          open={layerOpen}
          onOpenChange={handleLayerOpenChange}
          mobileOpen={mobileLayerOpen}
          onMobileOpenChange={setMobileLayerOpen}
          scrollToSection={layerScroll}
          onSubSlot={handleSubSlot}
        />
        <div className={paletteScopeClass || undefined} style={{ display: "contents" }}>
        <div
          ref={container}
          className={`${styles.map}${showLoadLine ? " dn-map-stale" : ""}`}
          onPointerLeave={() => hoverLocation(null, 0, 0)}
        />
        <div className="dn-mapfade" aria-hidden="true" />
        <h1 className="visually-hidden">동네의 기록</h1>
        <MapRail
          map={mapInstance}
          theme={theme}
          onToggleTheme={() => setTheme(theme === "light" ? "dark" : "light")}
          layerOpen={desktopLayerOpen}
          regionSelectMode={regionSelectMode}
          onToggleRegionSelectMode={() => setRegionSelectMode((v) => !v)}
          onLocateMe={locateMe}
          locating={locating}
        />
        {gpsError && (
          <div className={styles["map-error"]} role="alert">
            <span>{gpsError}</span>
            <button type="button" onClick={() => setGpsError("")}>
              닫기
            </button>
          </div>
        )}
        {layerStyles.showLegend && activeDockTab !== null && (
          <InfoDock
            tabs={dockTabs}
            active={activeDockTab}
            onTab={setDockTab}
            onOpenLayerMenu={openLayerMenu}
            rankOpen={layers.rank && rankOpen}
            bodyRef={setDockBody}
          />
        )}
        {showElevation && (
          <ElevationOverlay
            muted={muteFill}
            map={mapInstance}
            dock={dockOpen && activeDockTab === "elevation" ? dockBody : null}
            theme={theme}
            opacity={layerStyles.elevation.opacity}
          />
        )}
        {layers.landZones && (
          <LandZonesOverlay
            theme={theme}
            muted={muteFill}
            key={`${playbackRegionId}/${areaCode ?? "overview"}`}
            pointActive={hoverPoint !== null}
            map={mapInstance}
            regionId={playbackRegionId}
            areaCode={areaCode}
            dock={dockOpen && activeDockTab === "landZones" ? dockBody : null}
            opacity={layerStyles.landZones.opacity}
          />
        )}
        {layers.landPrice && (
          <LandPriceOverlay
            muted={muteFill}
            pointActive={hoverPoint !== null}
            theme={theme}
            key={`${playbackRegionId}/${areaCode ?? "overview"}`}
            map={mapInstance}
            regionId={playbackRegionId}
            areaCode={areaCode}
            dock={dockOpen && activeDockTab === "landPrice" ? dockBody : null}
            layerStyle={layerStyles.landPrice}
          />
        )}
        {layers.commercialRent && (
          <CommercialRentOverlay
            muted={activeDockTab !== "commercialRent"}
            pointActive={hoverPoint !== null}
            playbackMonth={playbackMonth}
            map={mapInstance}
            dock={dockOpen && activeDockTab === "commercialRent" ? dockBody : null}
            menuSlot={menuSlots.commercialRent}
            theme={theme}
            rankBody={rankPortal("market")}
          />
        )}
        <SubwayOverlay
          enabled={layers.subway}
          showLabel={layerStyles.subway.showLabel}
          onToggleLabel={() =>
            handleLayerStylesChange({
              ...layerStyles,
              subway: { showLabel: !layerStyles.subway.showLabel },
            })
          }
          dock={dockOpen && activeDockTab === "subway" ? dockBody : null}
          menuSlot={menuSlots.subway}
          theme={theme}
          map={mapInstance}
          playbackRegionId={playbackRegionId}
          playbackRegionVersion={playbackRegionVersion}
          playbackMonth={playbackMonth}
          rankBody={rankPortal("station")}
          onStationRankChange={setStationRank}
        />
        <PlaybackBoundary>
          <Suspense
            fallback={
              <section className={`${fallbackStyles.playback} dn-docked`} role="status">
                지역과 시간 재생을 준비하는 중…
              </section>
            }
          >
            <NationalPlayback
              activeLayer={activeDockTab === "subway" ? null : activeDockTab}
              showFill={FILL_KEYS.some((key) => layers[key])}
              layerStyles={layerStyles}
              onDongSequentialChange={setDongSequential}
              onLoadingChange={setMapLoading}
              regionSelectMode={regionSelectMode}
              onExitRegionSelectMode={() => setRegionSelectMode(false)}
              gpsTarget={gpsTarget}
              showMarkets={layers.commercialRent}
              muteFill={muteFill}
              showDongs={layers.dong}
              showElevation={showElevation}
              showPopulation={layers.population}
              populationDock={dockOpen && activeDockTab === "population" ? dockBody : null}
              showSchools={layers.schools}
              showHospitals={layers.hospitals}
              showTraditionalMarkets={layers.markets}
              showCulture={layers.culture}
              showRanks={layers.rank}
              rankOpen={layers.rank && rankOpen}
              onRankOpenChange={handleRankOpenChange}
              layerOpen={desktopLayerOpen}
              mobileRankOpen={mobileRankOpen}
              onMobileRankOpenChange={setMobileRankOpen}
              mobileLayerOpen={mobileLayerOpen}
              onMobileLayerOpenChange={setMobileLayerOpen}
              activeLayerCount={activeLayerCount}
              menuSlots={menuSlots}
              includeTemporary={layers.temporary}
              rankTabs={rankTabs}
              rankTab={activeRankTab}
              onRankTab={setRankTab}
              rankBodyRef={setRankBody}
              dongDock={dockOpen && activeDockTab === "dong" ? dockBody : null}
              theme={theme}
              onRegionBoundsChange={setRegionBounds}
              map={mapInstance}
              onRegionChange={onPlaybackRegionChange}
              onAreaCodeChange={setAreaCode}
              onMonthChange={setPlaybackMonth}
              zoom={zoom}
              category={category}
              categories={DISPLAY_CATEGORIES}
              categoryError=""
              onCategoryChange={(value) => {
                clearSelection();
                setCategory(value);
              }}
              onRetryCategories={() => {}}
              onClearSelection={clearSelection}
              onSelectLocation={pinLocation}
              onHoverLocation={hoverLocation}
            />
          </Suspense>
        </PlaybackBoundary>
        {mapError && (
          <p className={`${styles["map-error"]} dn-raised`} role="alert">
            {mapError}
            <button onClick={() => window.location.reload()}>새로고침</button>
          </p>
        )}
        <div
          ref={selectionPopup}
          className={`${popupStyles["selection-popup"]}${hoverPoint ? ` ${popupStyles["is-positioned"]}` : ""}${isPinned ? "" : ` ${popupStyles["is-hover"]}`}`}
          style={
            hoverPoint
              ? {
                  left: popupLeft(hoverPoint.x, popupWidth, mapWidth),
                  top: detailTop ?? (above ? Math.max(8, hoverPoint.y - 14) : hoverPoint.y + 14),
                  width: popupWidth,
                  maxHeight: Math.max(
                    0,
                    Math.min(
                      420,
                      detailTop !== null
                        ? popupHeight - detailTop - 8
                        : above
                          ? hoverPoint.y - 22
                          : popupHeight - hoverPoint.y - 22,
                    ),
                  ),
                  transform: above && detailTop === null ? "translateY(-100%)" : undefined,
                }
              : undefined
          }
        >
          {locationIds.length > 1 && (
            <LocationRecords
              key={locationIds.join(",")}
              ids={locationIds}
              preview={!isPinned}
              hidden={!!selected}
              onSelect={(id) => {
                if (above && selectionPopup.current) {
                  setListTop(Math.max(8, hoverPoint.y - 14 - selectionPopup.current.offsetHeight));
                }
                void selectId(id);
              }}
              onClose={clearSelection}
            />
          )}
          {selected && (
            <article
              className={`${popupStyles.detail} ${cardStyles.surface} dn-raised`}
              inert={!isPinned}
              role={isPinned ? undefined : "tooltip"}
              aria-label="인허가 상세"
            >
              <div className={popupStyles["detail-header"]}>
                {locationIds.length > 1 && (
                  <button
                    className={popupStyles["location-back"]}
                    onClick={() => {
                      detailRequest.current?.abort();
                      setSelected(null);
                    }}
                  >
                    <ChevronLeft aria-hidden="true" />
                    같은 위치의 기록 {locationIds.length}건
                  </button>
                )}
                <button
                  className={`dn-iconbtn ${cardStyles.close}`}
                  aria-label="상세 닫기"
                  onClick={clearSelection}
                >
                  <X aria-hidden="true" />
                </button>
                {(() => {
                  const cat = businessCategoryDisplay(selected);
                  const life = businessLifecycle(selected);
                  const lifeLabel = businessLifecycleLabel(life);
                  return (
                    <div className={popupStyles["detail-top"]}>
                      <BusinessStatus closedAt={selected.closedAt} />
                      <span className={popupStyles.eyebrow} title={cat.origin ?? undefined}>
                        {cat.primary}
                      </span>
                      {lifeLabel && <span className="dn-tag is-flat">{lifeLabel}</span>}
                    </div>
                  );
                })()}
              </div>
              <h2>{selected.name}</h2>
              <p className={cardStyles.address}>
                {formatAddress(selected.roadAddress || selected.lotAddress || "주소 정보 없음")}
              </p>
              <dl className="dn-num">
                {(() => {
                  const cat = businessCategoryDisplay(selected);
                  return cat.origin ? (
                    <div>
                      <dt>원천 신고</dt>
                      <dd>{cat.origin}</dd>
                    </div>
                  ) : null;
                })()}
                <div>
                  <dt>인허가일</dt>
                  <dd className={selected.permittedAt ? undefined : popupStyles["is-missing"]}>
                    {formatDate(selected.permittedAt) ?? "기록 없음"}
                  </dd>
                </div>
                <div>
                  <dt>폐업일</dt>
                  <dd className={selected.closedAt ? undefined : popupStyles["is-missing"]}>
                    {formatDate(selected.closedAt) ?? "기록 없음"}
                  </dd>
                </div>
              </dl>
              {businessCategoryDisplay(selected).brandReclassified && (
                <p className={popupStyles["detail-note"]}>
                  상호 브랜드 기준으로 편의점으로 분류했으며, 원천 신고 업태를 함께 표기합니다.
                </p>
              )}
              {(() => {
                const life = businessLifecycle(selected);
                if (life === "TEMPORARY")
                  return (
                    <p className={popupStyles["detail-note"]}>
                      45일 이하 단기 폐업 또는 한시적 영업 표기 기록입니다. 동별 회전율·생존율
                      집계에서는 제외됩니다.
                    </p>
                  );
                if (life === "SAME_DAY_CANCEL")
                  return (
                    <p className={popupStyles["detail-note"]}>
                      인허가일과 같은 날 폐업(서류 정정·취소 추정) 기록으로 동별 집계에서
                      제외됩니다.
                    </p>
                  );
                return null;
              })()}
              {!located(selected) && (
                <p className={popupStyles["detail-note"]}>
                  좌표가 없어 지도 위치를 표시할 수 없습니다.
                </p>
              )}
              {selected.sourceUrl && (
                <a href={selected.sourceUrl} target="_blank" rel="noreferrer">
                  원천 데이터 보기
                  <ArrowUpRight aria-hidden="true" />
                </a>
              )}
            </article>
          )}
        </div>
        </div>
      </section>
    </main>
  );
}
