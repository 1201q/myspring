import { ScatterplotLayer, TextLayer } from "@deck.gl/layers";
import type { Color } from "@deck.gl/core";
import type { DataFilterExtension } from "@deck.gl/extensions";
import type { Map as LibreMap } from "maplibre-gl";
import type { LocationGroup } from "../business/locationGroups";
import { MAP_PALETTE, type MapPalette } from "../../lib/theme.ts";
import { BIZ_SIZE_SCALE, resolveBizColors, type BizStyle } from "../../ui/layerStyles.ts";
import { hasPointOverlayAt } from "./playbackPicking.ts";
import { locationAt } from "./playbackPoints.ts";
import type { useVisibleLocations } from "./useVisibleLocations";

type Options = {
  points: ReturnType<typeof useVisibleLocations>;
  map: LibreMap | null;
  regionId: string;
  regionSelectMode: boolean;
  mapMoving?: boolean;
  extensions: DataFilterExtension[];
  showElevation: boolean;
  showMarkets: boolean;
  boostPoints: boolean;
  pointOpacity: number;
  showLocationCounts: boolean;
  biz: BizStyle;
  palette: MapPalette;
  onSelect: (
    ids: number[],
    position: [number, number] | undefined,
    point: { x: number; y: number },
  ) => void;
};

export function pointOpacityAtZoom(zoom: number, boostPoints: boolean, hasOverlay: boolean) {
  const overlayOpacity = zoom < 11 ? 0.19 : zoom < 13 ? 0.34 : zoom < 15 ? 0.58 : 0.82;
  const boostedOpacity = zoom < 11 ? 0.6 : 0.9;
  return boostPoints ? boostedOpacity : hasOverlay ? overlayOpacity : 1;
}

/**
 * 점은 지역 이름 라벨 위에 그려지므로, 점을 누를 수 없는 지역 선택 모드에서는 흐리게 합니다.
 * 축소할수록 점이 겹쳐 쌓이므로 더 낮춥니다.
 */
export const selectModePointOpacity = (zoom: number) => (zoom < 10 ? 0.02 : 0.15);
export function businessLayers({
  map,
  points,
  regionId,
  regionSelectMode,
  mapMoving = false,
  extensions,
  showElevation,
  showMarkets,
  boostPoints,
  pointOpacity,
  showLocationCounts,
  biz,
  palette,
  onSelect,
}: Options) {
  const {
    data,
    from,
    currentMonth,
    codes,
    locations,
    overlappingLocations,
    visibleKinds,
    binaryData,
  } = points;
  const pointsPickable = !regionSelectMode && !mapMoving;
  const darkBiz = resolveBizColors(MAP_PALETTE.dark, biz);
  const bizScale = BIZ_SIZE_SCALE[biz.size];
  const openColor: Color = showElevation
    ? [...darkBiz.open, 255]
    : [...palette.open, boostPoints ? 255 : 190];
  const closeColor: Color = showElevation
    ? [255, 192, 131, 255]
    : showMarkets
      ? [...palette.closeInk, 255]
      : [...palette.close, 220];
  const openOutline: Color = [...MAP_PALETTE.dark.mapLand, 240];

  return [
    ...(data && binaryData
      ? [data.open, data.close].map((points, kind) => {
          const layerData = binaryData[kind];
          const deduped = Boolean(layerData.deduped);
          return new ScatterplotLayer({
            id: `region-events-${regionId}-${kind}${deduped ? "-deduped" : ""}`,
            data: layerData,
            visible: visibleKinds[kind],
            ...(deduped
              ? {}
              : {
                  extensions,
                  filterRange: [from - 0.5, currentMonth + 0.5],
                  filterCategories: [codes, [1]],
                }),
            pickable: pointsPickable,
            filled: true,
            stroked: kind === 1 || boostPoints,
            opacity: pointOpacity,
            autoHighlight: pointsPickable && pointOpacity < 1,
            highlightColor: [...palette.accent, 230],
            getRadius: 16 * bizScale,
            radiusMinPixels:
              (boostPoints ? (kind === 0 ? 2 : 1.6) : pointOpacity < 1 ? 1.25 : 1.5) * bizScale,
            radiusMaxPixels: 6 * bizScale,
            getFillColor: kind === 0 ? openColor : [0, 0, 0, 0],
            getLineColor: kind === 0 ? openOutline : closeColor,
            updateTriggers: {
              getFillColor: [palette, showElevation, boostPoints, biz],
              getLineColor: [palette, showElevation, showMarkets, biz],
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
              if (info.index >= 0 && !hasPointOverlayAt(map, info.x, info.y)) {
                const srcIndex = layerData.sourceIndices
                  ? layerData.sourceIndices[info.index]
                  : info.index;
                const group = locationAt(locations, points, srcIndex);
                onSelect(group?.ids ?? [points.ids[srcIndex]], group?.position, {
                  x: info.x,
                  y: info.y,
                });
                return true;
              }
              return false;
            },
          });
        })
      : []),
    new TextLayer<LocationGroup>({
      id: "same-location-counts",
      data: overlappingLocations,
      visible: !regionSelectMode && showLocationCounts && visibleKinds.some(Boolean),
      pickable: pointsPickable,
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
        if (!info.object || hasPointOverlayAt(map, info.x, info.y)) return false;

        onSelect(info.object.ids, info.object.position, {
          x: info.x,
          y: info.y,
        });
        return true;
      },
    }),
  ];
}
