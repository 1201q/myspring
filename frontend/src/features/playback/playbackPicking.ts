import type { Dispatch, SetStateAction } from "react";
import type { MapboxOverlayProps } from "@deck.gl/mapbox";
import type { Feature, Polygon, MultiPolygon } from "geojson";
import type { RegionProperties } from "../../data/regionBoundaries";
import type { SigunguProperties } from "../../data/sigungu";
import type { DongProperties } from "../dong/dongStatistics";
import type { Dataset } from "../../data/nationalPlaybackData";
import type { LocationGroup, LocationLookup } from "../business/locationGroups";
import type { PlaceCard } from "./placeLayers";
import { locationAt } from "./playbackPoints.ts";
import { hasMarketAt } from "../areaLayers.ts";
import { hasRidershipAt } from "../subway/ridershipLayers.ts";
import {
  pickSgisCell,
  SGIS_GRID_SCALES,
  type SgisMetric,
  type SgisGridScale,
} from "../sgis/sgisGrid.ts";
import type { Map as LibreMap } from "maplibre-gl";
import { hasCultureFacilityAt } from "../culture/cultureLayers.ts";
import { hasHospitalAt } from "../hospitals/hospitalLayers.ts";
import { hasTraditionalMarketAt } from "../markets/marketLayers.ts";
import { hasSchoolAt } from "../schools/schoolLayers.ts";
import { hasApartmentAt } from "../apartments/apartmentLayers.ts";
import { isAnyPopupPinned } from "../../ui/mapPopupFocus.ts";

export function hasPointOverlayAt(map: LibreMap | null, x: number, y: number) {
  return (
    hasCultureFacilityAt(map, x, y) ||
    hasHospitalAt(map, x, y) ||
    hasTraditionalMarketAt(map, x, y) ||
    hasSchoolAt(map, x, y) ||
    hasApartmentAt(map, x, y)
  );
}
// deck 툴팁은 지도 안의 DOM 노드라 CSS 토큰을 바로 쓸 수 있습니다.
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

type Options = {
  map: LibreMap | null;
  regionId: string;
  regionSelectMode: boolean;
  areaCode: string | null;
  dongCode?: string | null;
  data: Dataset | null;
  locations: LocationLookup;
  sourceIndices?: readonly (Uint32Array | undefined)[];
  sgisActive: boolean;
  sgisMetric: SgisMetric;
  sgisMeters: SgisGridScale;
  sgisYear: number | null;
  onHoverLocation: (group: LocationGroup | null, x: number, y: number) => void;
  setPlaying: (playing: boolean) => void;
  setCard: Dispatch<SetStateAction<PlaceCard | null>>;
  setHoveredAreaCode: (code: string | null) => void;
  setHoveredDongCode?: (code: string | null) => void;
  setHoveredRegionId: (id: string | null) => void;
};

export function playbackPicking({
  map,
  regionId,
  regionSelectMode,
  areaCode,
  dongCode = null,
  data,
  locations,
  sourceIndices,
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
}: Options): Pick<MapboxOverlayProps, "onHover" | "getTooltip"> {
  return {
    onHover: (info) => {
      if (regionSelectMode) {
        onHoverLocation(null, info.x, info.y);
        setCard(null);
        if (info.picked && info.layer?.id === "dong-map-select" && info.object) {
          setHoveredDongCode?.((info.object.properties as DongProperties).code);
          setHoveredAreaCode(null);
          setHoveredRegionId(null);
        } else if (info.picked && info.layer?.id === "sigungu-map-select" && info.object) {
          setHoveredDongCode?.(null);
          setHoveredAreaCode((info.object.properties as SigunguProperties).code);
          setHoveredRegionId(null);
        } else {
          setHoveredDongCode?.(null);
          setHoveredAreaCode(null);
          const id = info.object?.properties?.id;
          setHoveredRegionId(typeof id === "string" && id !== regionId ? id : null);
        }
        if (map) map.getCanvas().style.cursor = info.picked ? "pointer" : "";
        return;
      }
      if (isAnyPopupPinned()) {
        setCard((current) => (current?.pinned ? current : null));
        return;
      }
      const overOverlayPoint = hasPointOverlayAt(map, info.x, info.y);
      let group: LocationGroup | undefined;
      if (info.picked && info.layer?.id === "same-location-counts") {
        group = info.object as LocationGroup;
      } else if (info.picked && data && info.index >= 0) {
        const layerId = info.layer?.id;
        const kind =
          layerId === `region-events-${regionId}-0` ||
          layerId === `region-events-${regionId}-0-deduped`
            ? 0
            : layerId === `region-events-${regionId}-1` ||
                layerId === `region-events-${regionId}-1-deduped`
              ? 1
              : null;
        if (kind !== null) {
          const points = kind === 0 ? data.open : data.close;
          const srcIndex = sourceIndices?.[kind]?.[info.index] ?? info.index;
          group = locationAt(locations, points, srcIndex);
        }
      }
      if (group && (overOverlayPoint || (map && hasRidershipAt(map, info.x, info.y))))
        group = undefined;
      if (group) setPlaying(false);
      onHoverLocation(group ?? null, info.x, info.y);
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
        } else if (!info.picked && sgisActive && map) {
          const cell = pickSgisCell(map, info.x, info.y, sgisMetric, sgisYear);
          if (cell)
            place = {
              kind: "grid",
              metric: sgisMetric,
              value: cell.value,
              population: cell.population,
              workers: cell.workers,
              businesses: cell.businesses,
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
      if (regionSelectMode && info.layer?.id === "dong-map-select" && info.object) {
        const props = info.object.properties as DongProperties;
        const isSelected = dongCode === props.code;
        return {
          text: `${props.name} · ${isSelected ? "다시 클릭하면 시군구로" : "클릭하여 행정동 선택"}`,
          style: { ...tooltipStyle, padding: "8px 10px" },
        };
      }
      if (regionSelectMode && info.layer?.id === "sigungu-map-select" && info.object) {
        const props = info.object.properties as SigunguProperties;
        const isSelected = areaCode === props.code;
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
      if (!regionSelectMode && hasPointOverlayAt(map, info.x, info.y)) return null;
      const overStation = () => !!map && hasRidershipAt(map, info.x, info.y);
      const feature = info.object as Feature<Polygon | MultiPolygon, RegionProperties> | undefined;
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
  };
}
