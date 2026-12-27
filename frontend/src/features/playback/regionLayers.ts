import { GeoJsonLayer } from "@deck.gl/layers";
import { PathStyleExtension, type PathStyleExtensionProps } from "@deck.gl/extensions";
import type { Map as LibreMap } from "maplibre-gl";
import type { RegionBoundaries, RegionProperties } from "../../data/regionBoundaries";
import {
  dongInArea,
  nextAreaOnMapClick,
  selectableAreaFeatures,
  type SigunguBoundaries,
  type SigunguProperties,
} from "../../data/sigungu.ts";
import type { DongBoundaries, DongProperties } from "../dong/dongStatistics";
import type { Theme, MapPalette } from "../../lib/theme";
import { hasMarketAt } from "../areaLayers.ts";
import { hasPointOverlayAt } from "./playbackPicking.ts";

type Options = {
  map: LibreMap | null;
  theme: Theme;
  palette: MapPalette;
  regionSelectMode: boolean;
  regionSheet: { open: boolean; drilledCode: string | null };
  selectableBoundaries: RegionBoundaries | null;
  regionFeature: RegionBoundaries["features"][number] | undefined;
  sigunguData: SigunguBoundaries | null;
  areaFeature: SigunguBoundaries["features"][number] | null;
  activeHoveredAreaCode: string | null;
  previewArea: string | null;
  dongBoundaries?: DongBoundaries | null;
  selectedDongFeature?: DongBoundaries["features"][number] | null;
  activeHoveredDongCode?: string | null;
  previewDong?: string | null;
  changeRegion: (id: string) => void;
  changeArea: (code: string | null) => void;
  changeDong?: (code: string | null) => void;
};

/** 선택 모드에서 클릭할 수 있는 시군구. 경계와 이름 라벨이 같은 목록을 씁니다. */
export function selectableAreasOf({
  regionSelectMode,
  regionSheet,
  sigunguData,
  areaFeature,
}: Pick<Options, "regionSelectMode" | "regionSheet" | "sigunguData" | "areaFeature">) {
  if (!sigunguData || !(regionSelectMode || regionSheet.open)) return null;
  const sheetDrillTarget = regionSheet.drilledCode
    ? (sigunguData.features.find((f) => f.properties.code === regionSheet.drilledCode)
        ?.properties ?? null)
    : null;
  return selectableAreaFeatures(
    sigunguData,
    regionSheet.open ? sheetDrillTarget : (areaFeature?.properties ?? null),
  );
}

/** 선택 모드에서 클릭할 수 있는, 고른 시군구 안의 행정동. */
export function selectableDongsOf({
  regionSelectMode,
  areaFeature,
  dongBoundaries,
}: Pick<Options, "regionSelectMode" | "areaFeature" | "dongBoundaries">): DongBoundaries | null {
  if (!regionSelectMode || !areaFeature || areaFeature.properties.kind === "si" || !dongBoundaries)
    return null;
  return {
    type: "FeatureCollection",
    features: dongBoundaries.features.filter((f) =>
      dongInArea(f.properties.code, areaFeature.properties),
    ),
  };
}

export function regionLayers({
  map,
  theme,
  palette,
  regionSelectMode,
  regionSheet,
  selectableBoundaries,
  regionFeature,
  sigunguData,
  areaFeature,
  activeHoveredAreaCode,
  previewArea,
  dongBoundaries = null,
  selectedDongFeature = null,
  activeHoveredDongCode = null,
  previewDong = null,
  changeRegion,
  changeArea,
  changeDong,
}: Options) {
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
          if (info.object && (regionSelectMode || !hasPointOverlayAt(map, info.x, info.y))) {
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
  const selectableAreas = selectableAreasOf({
    regionSelectMode,
    regionSheet,
    sigunguData,
    areaFeature,
  });
  const highlightedAreaCode = activeHoveredAreaCode ?? previewArea;
  const previewInSelectable =
    !previewArea || !!selectableAreas?.features.some((f) => f.properties.code === previewArea);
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
        getLineColor: selectedDongFeature
          ? [...palette.accent, 115]
          : [...palette.accent, 255],
        getLineWidth: selectedDongFeature ? 1.4 : 2,
        lineWidthUnits: "pixels",
        updateTriggers: {
          getLineColor: [palette, !!selectedDongFeature],
          getLineWidth: [!!selectedDongFeature],
        },
      })
    : null;
  const selectableDongs = changeDong
    ? selectableDongsOf({ regionSelectMode, areaFeature, dongBoundaries })
    : null;
  const highlightedDongCode = activeHoveredDongCode ?? previewDong;
  const dongSelectLayer =
    selectableDongs && selectableDongs.features.length > 0 && changeDong
      ? new GeoJsonLayer<DongProperties>({
          id: "dong-map-select",
          data: selectableDongs,
          pickable: true,
          filled: true,
          stroked: true,
          getFillColor: (f) =>
            f.properties.code === highlightedDongCode ? [...palette.accent, 46] : [0, 0, 0, 0],
          getLineColor: (f) =>
            f.properties.code === highlightedDongCode
              ? [...palette.accent, 235]
              : theme === "dark"
                ? [242, 244, 246, 85]
                : [17, 24, 39, 75],
          getLineWidth: (f) => (f.properties.code === highlightedDongCode ? 2.2 : 1),
          lineWidthUnits: "pixels",
          updateTriggers: {
            getFillColor: [highlightedDongCode, palette],
            getLineColor: [highlightedDongCode, palette, theme],
            getLineWidth: [highlightedDongCode],
          },
          onClick: (info) => {
            if (!regionSelectMode || !info.object) return false;
            const clicked = info.object.properties.code;
            changeDong(selectedDongFeature?.properties.code === clicked ? null : clicked);
            return true;
          },
        })
      : null;
  const dongPreviewFeature =
    previewDong && !dongSelectLayer && dongBoundaries
      ? (dongBoundaries.features.find((f) => f.properties.code === previewDong) ?? null)
      : null;
  const dongPreviewOutlineLayer = dongPreviewFeature
    ? new GeoJsonLayer<DongProperties>({
        id: "dong-preview-outline",
        data: dongPreviewFeature,
        pickable: false,
        filled: true,
        stroked: true,
        getFillColor: [...palette.accent, 46],
        getLineColor: [...palette.accent, 235],
        getLineWidth: 2.2,
        lineWidthUnits: "pixels",
        updateTriggers: { getFillColor: [palette], getLineColor: [palette] },
      })
    : null;
  const dongOutline = selectedDongFeature
    ? new GeoJsonLayer<DongProperties>({
        id: "dong-selected",
        data: selectedDongFeature,
        pickable: false,
        filled: false,
        stroked: true,
        getLineColor: [...palette.accent, 255],
        getLineWidth: 2.2,
        lineWidthUnits: "pixels",
        updateTriggers: { getLineColor: [palette] },
      })
    : null;

  return {
    regionLayer,
    regionOutline,
    sigunguSelectLayer,
    previewOutlineLayer,
    areaOutline,
    dongSelectLayer,
    dongPreviewOutlineLayer,
    dongOutline,
  };
}
