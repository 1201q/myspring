import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Map as LibreMap } from "maplibre-gl";
import "../src/index.css";
import shell from "../src/app/App.module.css";
import layout from "../src/features/playback/NationalPlayback.module.css";
import { usePanelLayout } from "../src/app/usePanelLayout";
import { layerReducer, initialLayers, legendTabs } from "../src/app/panelState";
import { cloneDefaultStyles } from "../src/ui/layerStyles";
import { countActiveMapLayers, LAYER_LABEL, LAYER_ICON, FILL_KEYS } from "../src/ui/layers";
import { dongPalette, statPalette } from "../src/ui/palettes";
import { Select } from "../src/ui/parts";
import { useIsMobile } from "../src/ui/useIsMobile";
import FilterCapsule from "../src/ui/FilterCapsule";
import LayerPanel, { MobileQuickActions } from "../src/ui/LayerPanel";
import InfoDock from "../src/ui/InfoDock";
import MapRail from "../src/ui/MapRail";
import MapCard from "../src/ui/MapCard";
import RankPanel from "../src/ui/RankPanel";
import { RankStats } from "../src/ui/RankList";
import BusinessPopup from "../src/app/BusinessPopup";
import PlaybackBar from "../src/features/playback/PlaybackBar";
import DongReportDrawer, { ReportHeaderActions } from "../src/features/dong/DongReportDrawer";
import { buildScopeReport } from "../src/features/dong/dongReport";
import { dongClass } from "../src/features/dong/dongStatistics";
import {
  DONG_METRICS,
  type DongMetric,
  aggregatePermitMetrics,
  matchingLeafCodes,
  dongLedgerMapValue,
  dongLedgerClass,
  dongLedgerScale,
} from "../src/features/dong/permitMetrics";
import {
  POPULATION_METRICS,
  type PopulationMetric,
  populationValue,
} from "../src/features/population/population";
import type { Business } from "../src/data/business";
import { categories, regions, getRegion, sampleValue } from "./fixtures";
import { index } from "virtual:sample";
import MapReport, { reportSamples } from "./MapReport";
import { usePlayback } from "./playback";
import MockMap from "./Map";
import Design from "./Design";
import "./mockup.css";

type Popup = {
  point: { x: number; y: number };
  business?: Business;
  code?: string;
  pinned: boolean;
};
const options = <T extends string>(items: Record<T, { label: string }>) =>
  (Object.keys(items) as T[]).map((value) => ({ value, label: items[value].label }));

export function Mockup() {
  const mobile = useIsMobile();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [regionId, setRegion] = useState("seoul");
  const initialLevel = new URLSearchParams(location.search).get("level");
  const [initialDong] = useState(() => {
    if (initialLevel) return index.dongs.some(([id,code])=>id==="seoul" && code===initialLevel) ? initialLevel : null;
    const code = new URLSearchParams(location.search).get("dong") ?? reportSamples[0];
    return index.dongs.some(([region,id]) => region==="seoul" && id===code) ? code : null;
  });
  const [areaCode, setArea] = useState<string | null>(initialDong?.slice(0,5) ?? (index.areas.some(([id,code])=>id==="seoul" && code===initialLevel) ? initialLevel : null));
  const [dongCode, setDong] = useState<string | null>(initialDong);
  const [category, setCategory] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [regionSheet, setRegionSheet] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [revision, setRevision] = useState(0);
  const [popup, setPopup] = useState<Popup | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LibreMap | null>(null);
  const [state, dispatch] = useReducer(layerReducer, initialLayers);
  const { layers } = state;
  const { dockTabs, activeDockTab } = legendTabs(state);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [styles, setStyles] = useState(cloneDefaultStyles);
  const [metric, setMetric] = useState<DongMetric>("net");
  const [popMetric, setPopMetric] = useState<PopulationMetric>("population");
  const panel = usePanelLayout(layers);
  const reportIndex = reportSamples.indexOf(dongCode ?? areaCode ?? regionId);
  const showCombined = reportIndex >= 0 && !category;
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || (!initialDong && !initialLevel)) return;
    opened.current = true;
    if (mobile) panel.setMobileRankOpen(true);
    else panel.handleRankOpenChange(true);
  }, [initialDong, initialLevel, mobile, panel]);
  const region = regions.find((r) => r.id === regionId)!;
  const data = getRegion(regionId);
  const area = data.sigunguData.features.find((f) => f.properties.code === areaCode);
  const dong = data.boundaries.features.find((f) => f.properties.code === dongCode);
  const scope = dongCode ?? areaCode;
  const bounds =
    index.dongs.find((item) => item[1] === dongCode)?.[5] ??
    index.areas.find((item) => item[1] === areaCode)?.[6] ??
    region.bbox;
  const report = useMemo(
    () =>
      buildScopeReport({
        ...data,
        regionId,
        regionName: region.name,
        areaCode,
        dongCode,
        categoryId: category,
      })!,
    [data, regionId, region, areaCode, dongCode, category],
  );
  const playback = usePlayback(report, category, layers.temporary);
  const { current, unit } = playback.bar;
  const fillKey = FILL_KEYS.find((key) => layers[key]);
  const sequential = metric !== "net";
  const palette = [
    styles.biz.palette === "safe" ? "biz-safe" : "",
    layers.dong && !sequential ? dongPalette(styles.dong.palette).scope : "",
    layers.dong && sequential ? statPalette(styles.dong.statPalette).scope : "",
    layers.population ? statPalette(styles.population.palette).scope : "",
    layers.landPrice ? statPalette(styles.landPrice.palette).scope : "",
  ].join(" ");
  const mapValues = useMemo(() => {
    const codes = matchingLeafCodes(data.metrics.leaves, category);
    const entries = data.boundaries.features.map(({ properties: { code } }) => {
      const summary = aggregatePermitMetrics(data.metrics.dongs[code], codes);
      const [prev, row] = data.population.rows[code];
      const value = layers.population
        ? populationValue(row, prev, popMetric)
        : metric === "net"
          ? summary.open12m - summary.close12m
          : dongLedgerMapValue(metric, summary, row!.population);
      return { code, summary, value: value ?? 0 };
    });
    const max = Math.max(...entries.map((item) => Math.abs(item.value)));
    const limit =
      metric !== "net" && layers.dong
        ? dongLedgerScale(
            metric,
            entries.map((item) => item.value),
          )
        : max;
    return new Map(entries.map((item) => [item.code, { ...item, limit }]));
  }, [data, category, metric, popMetric, layers.population, layers.dong]);
  const fill = useCallback(
    (code: string) => {
      const { value, summary, limit } = mapValues.get(code)!;
      if (layers.dong && metric === "net") {
        const step = dongClass({ open: summary.open12m, close: summary.close12m }, limit * 0.6);
        return (
          [
            "dong-neg-3",
            "dong-neg-2",
            "dong-neg-1",
            "dong-even",
            "dong-pos-1",
            "dong-pos-2",
            "dong-pos-3",
          ][step] ?? "dong-empty"
        );
      }
      const sample = sampleValue(Number(code));
      if (layers.landZones)
        return ["zone-residential", "zone-commercial", "zone-green"][Math.floor(sample * 3)];
      if (layers.elevation) return "terrain-" + Math.floor(sample * 6);
      const level = layers.landPrice
        ? Math.floor(sample * 5)
        : dongLedgerClass(Math.abs(value), limit);
      return "stat-" + (level + 1);
    },
    [mapValues, layers, metric],
  );
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (popupRef.current && !popupRef.current.contains(event.target as Node)) setPopup(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopup(null);
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", key);
    };
  }, []);
  const clear = () => {
    setPopup(null);
    setPreview(null);
    playback.setPlaying(false);
    setFocus((n) => n + 1);
  };
  const changeArea = (code: string | null, id = regionId) => {
    clear();
    setRegion(id);
    setArea(code);
    setDong(null);
  };
  const handleRegionSheetChange = useCallback((open: boolean) => {
    setRegionSheet(open);
    setSelecting(open);
  }, []);
  const changeDong = (code: string | null, id = regionId) => {
    changeArea(code ? code.slice(0, 5) : areaCode, id);
    setDong(code);
  };
  const back = () => {
    if (dongCode) changeDong(null);
    else changeArea(area?.properties.parent ?? null);
  };
  const focusMap = () => {
    clear();
    setSelecting(false);
    panel.setMobileRankOpen(false);
  };
  const changeCategory = (id: string) => {
    playback.setPlaying(false);
    setCategory(id);
  };
  const showReport = (code: string) => {
    changeDong(code);
    if (mobile) panel.setMobileRankOpen(true);
    else panel.handleRankOpenChange(true);
  };
  const explore = ({dong, industry, month, unit, level}: DOMStringMap) => {
    if (level) {
      setSelecting(false);
      if (level.length === 10) changeDong(level, "seoul");
      else changeArea(level === "seoul" ? null : level, "seoul");
      return;
    }
    if (dong) changeDong(dong, "seoul");
    if (industry) {
      const item=categories.find(c=>c.name===industry);
      if (item) changeCategory(item.id);
    }
    if (month) {
      playback.bar.onUnitChange(unit==="12"?12:1);
      playback.bar.onSeek(Number(month));
    }
    focusMap();
    if (industry || (dong && !reportSamples.includes(dong))) panel.handleRankOpenChange(false);
  };
  useEffect(() => {
    const args = new URLSearchParams(location.search);
    if (args.has("explore")) explore(Object.fromEntries(args));
  }, []);
  const card =
    popup?.code && data.boundaries.features.find((f) => f.properties.code === popup.code);
  const values = card && mapValues.get(card.properties.code)!;
  const display = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  const legend =
    activeDockTab === "dong"
      ? DONG_METRICS[metric].label
      : activeDockTab === "population"
        ? POPULATION_METRICS[popMetric].label
        : activeDockTab && LAYER_LABEL[activeDockTab];
  const showPanel = layers.rank || Boolean(dongCode);
  const label = `${report.name} 리포트`;
  return (
    <main className={shell.app} data-playback="true">
      <section className={shell["map-panel"]} aria-label="On동네 디자인 목업">
        <LayerPanel
          layers={layers}
          layerStyles={styles}
          onLayerStylesChange={setStyles}
          dongSequential={sequential}
          onToggle={(key) => dispatch({ type: "toggle", key })}
          onSelectFill={(key) => dispatch({ type: "fill", key })}
          onReset={() => {
            dispatch({ type: "reset" });
            setStyles(cloneDefaultStyles());
            setMetric("net");
            setPopMetric("population");
          }}
          open={panel.layerOpen}
          onOpenChange={panel.handleLayerOpenChange}
          mobileOpen={panel.mobileLayerOpen}
          onMobileOpenChange={panel.setMobileLayerOpen}
          scrollToSection={panel.layerScroll}
          onSubSlot={panel.handleSubSlot}
        />
        {panel.menuSlots.dong &&
          createPortal(
            <Select
              label="동별 지표"
              options={options(DONG_METRICS)}
              value={metric}
              onChange={setMetric}
            />,
            panel.menuSlots.dong,
          )}
        {panel.menuSlots.population &&
          createPortal(
            <Select
              label="인구 지표"
              options={options(POPULATION_METRICS)}
              value={popMetric}
              onChange={setPopMetric}
            />,
            panel.menuSlots.population,
          )}
        <div className={palette} style={{ display: "contents" }}>
          <Design key={theme} theme={theme} onChange={() => setRevision((n) => n + 1)} />
          <MockMap
            data={data}
            bounds={bounds}
            focus={focus}
            revision={revision}
            selected={popup?.pinned ? (popup.business ?? null) : null}
            layers={layers}
            styles={styles}
            theme={theme}
            palette={palette}
            fill={fill}
            scope={preview ?? scope}
            month={current}
            unit={unit}
            category={category}
            selecting={selecting}
            onReady={setMap}
            onHit={(target, pinned) => {
              if (!pinned && (popup?.pinned || selecting)) return;
              if (target?.code && pinned && selecting) {
                if (!regionSheet) setSelecting(false);
                if (areaCode === target.code.slice(0, 5)) {
                  setSelecting(false);
                  changeDong(target.code);
                } else changeArea(target.code.slice(0, 5));
                return;
              }
              if (pinned) playback.setPlaying(false);
              if (target && (target.business || fillKey)) setPopup({ ...target, pinned });
              else if (popup) setPopup(null);
            }}
          />
          <div className="dn-mapfade" />
          <MapRail
            map={map}
            theme={theme}
            onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
            layerOpen={panel.desktopLayerOpen}
            regionSelectMode={selecting}
            onToggleRegionSelectMode={() => setSelecting(!selecting)}
            onLocateMe={focusMap}
          />
          {styles.showLegend && activeDockTab && (
            <InfoDock
              tabs={dockTabs}
              active={activeDockTab}
              onTab={(key) => dispatch({ type: "tab", key })}
              onOpenLayerMenu={panel.openLayerMenu}
              rankOpen={panel.rankOpen}
              bodyRef={setDock}
            />
          )}
          {dock &&
            activeDockTab &&
            createPortal(
              <div className="mock-legend">
                <button onClick={() => panel.openLayerMenu(activeDockTab)}>{legend}</button>
                {(activeDockTab === "dong" ||
                  activeDockTab === "population" ||
                  activeDockTab === "landPrice") && (
                  <div className="mock-strip">
                    {(activeDockTab === "dong" && !sequential
                      ? dongPalette("default")
                      : statPalette("blue")
                    ).vars.map((v) => (
                      <i key={v} style={{ background: v }} />
                    ))}
                  </div>
                )}
              </div>,
              dock,
            )}
          <div className={layout.topbar}>
            <FilterCapsule
              regions={regions}
              regionId={regionId}
              regionName={region.name}
              onRegionChange={(id) => changeArea(null, id)}
              areas={data.areas}
              area={area?.properties ?? null}
              onAreaChange={changeArea}
              onAreaPreview={setPreview}
              regionSelectMode={selecting}
              onRegionSheetChange={handleRegionSheetChange}
              categories={categories}
              category={category}
              onCategoryChange={changeCategory}
              categoryCounts={playback.categoryCounts}
              categoryError=""
              onRetryCategories={() => {}}
              dongBoundaries={data.boundaries}
              dongCode={dongCode}
              dongName={dong?.properties.name}
              onDongChange={changeDong}
              onDongPreview={setPreview}
              searchScopeLabel={report.fullName}
              searchScopeBbox={bounds}
              searchBoundary={
                dong || area
                  ? { id: scope!, geometry: (dong ?? area)!.geometry }
                  : {
                      id: regionId,
                      geometry: {
                        type: "MultiPolygon",
                        coordinates: data.sigunguData.features.flatMap(
                          (f) => f.geometry.coordinates,
                        ),
                      },
                    }
              }
              onSelectPlace={(place) => {
                if (place.dongCode) changeDong(place.dongCode, place.regionId);
                else changeArea(place.areaCode, place.regionId);
              }}
              onSelectBusiness={(business) => {
                const id =
                  regions.find((r) => getRegion(r.id).businesses.includes(business))?.id ??
                  regionId;
                changeDong(String(Math.floor(business.id / 10)), id);
                setPopup({
                  business,
                  pinned: true,
                  point: { x: innerWidth / 2, y: innerHeight / 2 },
                });
              }}
            />
            <MobileQuickActions
              activeCount={countActiveMapLayers(layers)}
              layerOpen={panel.mobileLayerOpen}
              onOpenLayers={() => panel.setMobileLayerOpen(true)}
              showRank={showPanel}
              rankOpen={panel.mobileRankOpen}
              rankLabel={label}
              onOpenRank={() => panel.setMobileRankOpen(true)}
            />
          </div>
          {showPanel && (
            <RankPanel
              tabs={panel.rankTabs}
              tab={panel.activeRankTab}
              onTab={panel.setRankTab}
              open={panel.rankOpen}
              onOpenChange={panel.handleRankOpenChange}
              mobileOpen={panel.mobileRankOpen}
              onMobileOpenChange={panel.setMobileRankOpen}
              detailTrigger={{ title: report.name, value: showCombined ? "상권 리포트" : display(report.summary.active) + "곳" }}
              detailHeader={{
                title: report.name,
                onBack: scope ? back : undefined,
                historyDepth:
                  Number(!!area) + Number(!!dong) + Number(area?.properties.kind === "gu"),
                actions: <ReportHeaderActions onFocus={focusMap} />,
              }}
              detail={
                showCombined ? (
                  <MapReport key={reportIndex} sample={reportIndex} mobile={mobile} theme={theme}
                    onExplore={explore}
                    onBack={scope ? back : () => panel.handleRankOpenChange(false)} onFocus={focusMap} onClose={() => panel.handleRankOpenChange(false)} />
                ) : (
                <DongReportDrawer
                  report={report}
                  loading={false}
                  detail={playback.detail}
                  annualFlow={playback.annualFlow}
                  currentMonth={current}
                  period={playback.period}
                  selectedCategory={category}
                  onSelectCategory={changeCategory}
                  onFocusDong={focusMap}
                  onBack={back}
                  onCloseSheet={() => panel.handleRankOpenChange(false)}
                  onPickArea={changeArea}
                  onPickDong={changeDong}
                  semas={null}
                  semasLoading={false}
                  semasError=""
                  onRetrySemas={() => {}}
                  economy={null}
                  economyLoading={false}
                  infra={null}
                  infraLoading={false}
                />)
              }
            />
          )}
          <PlaybackBar
            {...playback.bar}
            rankOpen={panel.rankOpen}
            layerOpen={panel.desktopLayerOpen}
          />
          {popup?.business && (
            <BusinessPopup
              mapInstance={map}
              selectionPopup={popupRef}
              hoverPoint={popup.point}
              selected={popup.business}
              isPinned={popup.pinned}
              clearSelection={() => setPopup(null)}
              listTop={null}
              setListTop={() => {}}
              locationIds={[popup.business.id]}
              selectId={async () => {}}
              backToList={() => {}}
            />
          )}
          {popup && card && values && fillKey && (
            <MapCard
              icon={LAYER_ICON[fillKey]}
              layer={LAYER_LABEL[fillKey]}
              title={card.properties.name}
              sub={card.properties.fullName}
              point={popup.point}
              pinned={popup.pinned}
              onClose={() => setPopup(null)}
            >
              {layers.dong ? (
                <RankStats opens={values.summary.open12m} closes={values.summary.close12m} />
              ) : (
                <p>
                  {layers.population
                    ? POPULATION_METRICS[popMetric].label + " " + display(values.value)
                    : LAYER_LABEL[fillKey]}
                </p>
              )}
              <button className="dn-chip" onClick={() => showReport(card.properties.code)}>
                리포트 보기
              </button>
            </MapCard>
          )}
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Mockup />);
