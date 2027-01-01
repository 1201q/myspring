import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { playbackView } from "./playbackView";
import "maplibre-gl/dist/maplibre-gl.css";
import styles from "./App.module.css";
import BusinessPopup from "./BusinessPopup";
import fallbackStyles from "./PlaybackFallback.module.css";
import "../styles/maplibre.css";
import PlaybackBoundary from "./PlaybackBoundary";
import OptionalOverlay from "./OptionalOverlay";
import SubwayOverlay from "../features/subway/SubwayOverlay";
import MapRail from "../ui/MapRail";
import LayerPanel from "../ui/LayerPanel";
import InfoDock from "../ui/InfoDock";
import { FILL_KEYS } from "../ui/layers";
import { DISPLAY_CATEGORIES } from "../data/displayCategories";
import { useDelayedLoading } from "../lib/useDelayedLoading";
import { LoadLine } from "../ui/States";
import Toast from "../ui/Toast";
import { useBusinessSelection } from "./useBusinessSelection";
import { useMapInstance } from "./useMapInstance";
import { useTheme, useMapTheme } from "./useMapTheme";
import { useGeolocation } from "./useGeolocation";
import { usePanelLayout } from "./usePanelLayout";
import { useLayerSettings } from "./useLayerSettings";
import { parseUrlState } from "../lib/urlState";

const loadElevation = () => import("../features/elevation/ElevationOverlay");
const loadLandZones = () => import("../features/land-zones/LandZonesOverlay");
const loadLandPrice = () => import("../features/land-price/LandPriceOverlay");
const loadCommercialRent = () => import("../features/commercial-rent/CommercialRentOverlay");
const loadApartments = () => import("../features/apartments/ApartmentOverlay");
const NationalPlayback = lazy(() => import("../features/playback/NationalPlayback"));
const noop = () => {};

export default function App() {
  const initialUrl = useMemo(() => parseUrlState(window.location.search), []);
  const { theme, toggleTheme } = useTheme();
  const {
    layers,
    layerStyles,
    handleLayerStylesChange,
    dongSequential,
    setDongSequential,
    toggleLayer,
    selectFillLayer,
    resetLayers,
    activeLayerCount,
    paletteScopeClass,
    dockTabs,
    activeDockTab,
    setDockTab,
    setDockBody,
    dockPortal,
    muteFill,
  } = useLayerSettings({
    fillLayer: initialUrl.fillLayer,
    includeTemporary: initialUrl.includeTemporary,
  });
  const { container, mapInstance, mapError, setMapError, zoom } = useMapInstance(
    theme,
    layerStyles.mapRotate,
  );
  const { locating, locateMe, gpsTarget, gpsError, dismissGpsError } = useGeolocation(
    mapInstance,
    theme,
  );
  const panels = usePanelLayout(layers);
  const { hoverLocation, pinLocation, clearSelection, pointActive, popup } = useBusinessSelection(
    mapInstance,
    theme,
    setMapError,
  );
  const showElevation = layers.elevation;
  useMapTheme(mapInstance, theme, showElevation, setMapError);

  const [view, updateView] = useReducer(playbackView, {
    version: 0, regionId: initialUrl.regionId, areaCode: initialUrl.areaCode, month: initialUrl.monthIndex,
  });
  const { version: playbackRegionVersion, regionId: playbackRegionId, areaCode, month: playbackMonth } = view;
  const [category, setCategory] = useState(initialUrl.category);
  const activeFillLayer = FILL_KEYS.find((key) => layers[key]) ?? null;
  const [mapLoading, setMapLoading] = useState(false);
  const [regionSelectMode, setRegionSelectMode] = useState(false);
  const [overlayErrors, setOverlayErrors] = useState<HTMLElement | null>(null);
  const showLoadLine = useDelayedLoading(mapLoading);
  const toggleRegionSelectMode = useCallback(() => setRegionSelectMode((v) => !v), []);
  const exitRegionSelectMode = useCallback(() => setRegionSelectMode(false), []);
  const handleCategoryChange = useCallback(
    (value: string) => {
      clearSelection();
      setCategory(value);
    },
    [clearSelection],
  );
  const toggleSubwayLabel = useCallback(() => {
    handleLayerStylesChange({
      ...layerStyles,
      subway: { showLabel: !layerStyles.subway.showLabel },
    });
  }, [handleLayerStylesChange, layerStyles]);
  useEffect(() => {
    if (!regionSelectMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRegionSelectMode(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [regionSelectMode]);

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
          open={panels.layerOpen}
          onOpenChange={panels.handleLayerOpenChange}
          mobileOpen={panels.mobileLayerOpen}
          onMobileOpenChange={panels.setMobileLayerOpen}
          scrollToSection={panels.layerScroll}
          onSubSlot={panels.handleSubSlot}
        />
        <div className={paletteScopeClass || undefined} style={{ display: "contents" }}>
          <div
            ref={container}
            className={`${styles.map}${showLoadLine ? " dn-map-stale" : ""}`}
            onPointerLeave={() => hoverLocation(null, 0, 0)}
          />
          <div className="dn-mapfade" aria-hidden="true" />
          <h1 className="visually-hidden">On동네</h1>
          <MapRail
            map={mapInstance}
            theme={theme}
            onToggleTheme={toggleTheme}
            layerOpen={panels.desktopLayerOpen}
            regionSelectMode={regionSelectMode}
            onToggleRegionSelectMode={toggleRegionSelectMode}
            onLocateMe={locateMe}
            locating={locating}
          />
          {gpsError && (
            <div className={styles["map-error"]}>
              <Toast retryLabel="닫기" onRetry={dismissGpsError}>
                {gpsError}
              </Toast>
            </div>
          )}
          {layerStyles.showLegend && activeDockTab !== null && (
            <InfoDock
              tabs={dockTabs}
              active={activeDockTab}
              onTab={setDockTab}
              onOpenLayerMenu={panels.openLayerMenu}
              rankOpen={panels.rankOpen}
              bodyRef={setDockBody}
            />
          )}
          {showElevation && (
            <OptionalOverlay label="고도" load={loadElevation} errorHost={overlayErrors}>
              {(Overlay) => (
                <Overlay
                  muted={muteFill}
                  map={mapInstance}
                  dock={dockPortal("elevation")}
                  theme={theme}
                  opacity={layerStyles.elevation.opacity}
                />
              )}
            </OptionalOverlay>
          )}
          {layers.landZones && (
            <OptionalOverlay label="용도지역" load={loadLandZones} errorHost={overlayErrors}>
              {(Overlay) => (
                <Overlay
                  theme={theme}
                  muted={muteFill}
                  key={`${playbackRegionId}/${areaCode ?? "overview"}`}
                  pointActive={pointActive}
                  map={mapInstance}
                  regionId={playbackRegionId}
                  areaCode={areaCode}
                  dock={dockPortal("landZones")}
                  opacity={layerStyles.landZones.opacity}
                />
              )}
            </OptionalOverlay>
          )}
          {layers.landPrice && (
            <OptionalOverlay label="공시지가" load={loadLandPrice} errorHost={overlayErrors}>
              {(Overlay) => (
                <Overlay
                  muted={muteFill}
                  pointActive={pointActive}
                  theme={theme}
                  key={`${playbackRegionId}/${areaCode ?? "overview"}`}
                  map={mapInstance}
                  regionId={playbackRegionId}
                  areaCode={areaCode}
                  dock={dockPortal("landPrice")}
                  layerStyle={layerStyles.landPrice}
                />
              )}
            </OptionalOverlay>
          )}
          {layers.commercialRent && (
            <OptionalOverlay label="상가 임대료·공실률" load={loadCommercialRent} errorHost={overlayErrors}>
              {(Overlay) => (
                <Overlay
                  muted={activeDockTab !== "commercialRent"}
                  pointActive={pointActive}
                  playbackMonth={playbackMonth}
                  map={mapInstance}
                  dock={dockPortal("commercialRent")}
                  menuSlot={panels.menuSlots.commercialRent}
                  theme={theme}
                  rankBody={panels.rankPortal("market")}
                />
              )}
            </OptionalOverlay>
          )}
          {layers.apartments && (
            <OptionalOverlay label="아파트 단지" load={loadApartments} errorHost={overlayErrors}>
              {(Overlay) => (
                <Overlay
                  muted={activeDockTab !== "apartments"}
                  pointActive={pointActive}
                  playbackMonth={playbackMonth}
                  playbackRegionId={playbackRegionId}
                  map={mapInstance}
                  dock={dockPortal("apartments")}
                  menuSlot={panels.menuSlots.apartments}
                  theme={theme}
                />
              )}
            </OptionalOverlay>
          )}
          <SubwayOverlay
            enabled={layers.subway}
            showLabel={layerStyles.subway.showLabel}
            onToggleLabel={toggleSubwayLabel}
            dock={dockPortal("subway")}
            menuSlot={panels.menuSlots.subway}
            theme={theme}
            map={mapInstance}
            playbackRegionId={playbackRegionId}
            playbackRegionVersion={playbackRegionVersion}
            playbackMonth={playbackMonth}
            rankBody={panels.rankPortal("station")}
            onStationRankChange={panels.setStationRank}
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
                initialUrl={initialUrl}
                activeFillLayer={activeFillLayer}
                activeLayer={activeDockTab === "subway" ? null : activeDockTab}
                showFill={FILL_KEYS.some((key) => layers[key])}
                layerStyles={layerStyles}
                onDongSequentialChange={setDongSequential}
                onLoadingChange={setMapLoading}
                regionSelectMode={regionSelectMode}
                onRegionSelectModeChange={setRegionSelectMode}
                onExitRegionSelectMode={exitRegionSelectMode}
                gpsTarget={gpsTarget}
                showMarkets={layers.commercialRent}
                muteFill={muteFill}
                showDongs={layers.dong}
                showElevation={showElevation}
                showPopulation={layers.population}
                populationDock={dockPortal("population")}
                showSchools={layers.schools}
                showHospitals={layers.hospitals}
                showTraditionalMarkets={layers.markets}
                showCulture={layers.culture}
                showRanks={layers.rank}
                rankOpen={panels.rankOpen}
                onRankOpenChange={panels.handleRankOpenChange}
                layerOpen={panels.desktopLayerOpen}
                mobileRankOpen={panels.mobileRankOpen}
                onMobileRankOpenChange={panels.setMobileRankOpen}
                mobileLayerOpen={panels.mobileLayerOpen}
                onMobileLayerOpenChange={panels.setMobileLayerOpen}
                activeLayerCount={activeLayerCount}
                menuSlots={panels.menuSlots}
                includeTemporary={layers.temporary}
                rankTabs={panels.rankTabs}
                rankTab={panels.activeRankTab}
                onRankTab={panels.setRankTab}
                rankBodyRef={panels.setRankBody}
                dongDock={dockPortal("dong")}
                theme={theme}
                map={mapInstance}
                onRegionChange={updateView}
                onViewChange={updateView}
                zoom={zoom}
                category={category}
                categories={DISPLAY_CATEGORIES}
                categoryError=""
                onCategoryChange={handleCategoryChange}
                onRetryCategories={noop}
                onClearSelection={clearSelection}
                onSelectLocation={pinLocation}
                onHoverLocation={hoverLocation}
              />
            </Suspense>
          </PlaybackBoundary>
          <div className={`${styles["map-error"]} ${styles["overlay-errors"]}`} ref={setOverlayErrors} />
          {mapError && (
            <div className={styles["map-error"]}>
              <Toast retryLabel="새로고침" onRetry={() => window.location.reload()}>
                {mapError}
              </Toast>
            </div>
          )}
          <BusinessPopup mapInstance={mapInstance} {...popup} />
        </div>
      </section>
    </main>
  );
}
