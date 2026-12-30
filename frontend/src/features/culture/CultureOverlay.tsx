import { memo, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { MultiPolygon, Polygon } from "geojson";
import { Landmark } from "lucide-react";
import type { Map as LibreMap } from "maplibre-gl";
import { formatAddress, formatCount, formatDate } from "../../lib/format";
import type { Theme } from "../../lib/theme";
import { DEFAULT_LAYER_STYLES, type PoiStyle } from "../../ui/layerStyles";
import { POI_LAYERS } from "../poi/poiLayers";
import { usePoiMapLayer } from "../poi/usePoiMapLayer";
import { useRegionalPoiData } from "../poi/useRegionalPoiData";
import MapCard from "../../ui/MapCard";
import { LayerInlineError } from "../../ui/States";
import cardStyles from "../../ui/MapCard.module.css";
import parts from "../../ui/StatParts.module.css";
import { Select } from "../../ui/parts";

type Facility = {
  name: string;
  category: string;
  address?: string;
  area?: number;
  visitors?: number;
  index?: number;
};

type Props = {
  muted: boolean;
  menuSlot?: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
  poiStyle?: PoiStyle;
};

function CultureOverlay({
  muted,
  menuSlot,
  map,
  theme,
  boundary,
  areaName,
  poiStyle = DEFAULT_LAYER_STYLES.culture,
}: Props) {
  const [category, setCategory] = useState("");
  const { data, failed, retry, regionalFeatures } = useRegionalPoiData<Facility>({
    url: "/data/culture-facilities.geojson",
    boundary,
    loadError: "문화시설 자료를 불러오지 못했습니다.",
    formatError: "문화시설 자료 형식이 올바르지 않습니다.",
  });
  const categories = useMemo(
    () => [
      "",
      ...new Set(data?.features.map(({ properties }) => properties.category).filter(Boolean)),
    ],
    [data],
  );
  const visible = useMemo(
    () => (data && regionalFeatures ? { ...data, features: regionalFeatures } : null),
    [data, regionalFeatures],
  );
  const count = useMemo(() => {
    if (!visible) return 0;
    if (!category) return visible.features.length;
    return visible.features.filter(({ properties }) => properties.category === category).length;
  }, [visible, category]);

  const { selection, closeSelection, fill } = usePoiMapLayer<Facility>({
    map,
    layer: POI_LAYERS.culture,
    data: visible,
    category,
    theme,
    poiStyle,
    muted,
  });

  const first = selection?.items[0];
  const referenceDate = formatDate(data?.referenceDate ?? null);
  return (
    <>
      {first && selection && (
        <MapCard
          icon={Landmark}
          layer={`문화시설 · ${referenceDate}`}
          title={first.name}
          sub={first.category}
          swatch={fill}
          swatchShape={poiStyle.shape}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? closeSelection : undefined}
        >
          {selection.items.map((facility, i) => (
            <div key={i} className={parts.stack}>
              {i > 0 && (
                <>
                  <hr />
                  <h3 className={cardStyles.title}>
                    {facility.name}
                    <small>{facility.category}</small>
                  </h3>
                </>
              )}
              {facility.address && (
                <p className={cardStyles.address}>{formatAddress(facility.address)}</p>
              )}
              {(facility.visitors != null || facility.area != null || facility.index != null) && (
                <hr />
              )}
              {facility.visitors != null && (
                <div className="dn-big">
                  <b className="dn-num">{formatCount(facility.visitors)}명</b>
                  <small>연간 이용자</small>
                </div>
              )}
              {(facility.area != null || facility.index != null) && (
                <dl className="dn-kv dn-num">
                  {facility.area != null && (
                    <>
                      <dt>면적</dt>
                      <dd>{formatCount(facility.area)}㎡</dd>
                    </>
                  )}
                  {facility.index != null && (
                    <>
                      <dt>영향지수</dt>
                      <dd title={String(facility.index)}>
                        {facility.index.toLocaleString("ko-KR", { maximumSignificantDigits: 3 })}
                      </dd>
                    </>
                  )}
                </dl>
              )}
            </div>
          ))}
        </MapCard>
      )}
      {menuSlot &&
        createPortal(
          <>
            {data && (
              <Select<string>
                label="문화시설 유형"
                prefix="유형"
                options={categories.map((value) => ({ value, label: value || "전체" }))}
                value={category}
                onChange={(value) => {
                  closeSelection();
                  setCategory(value);
                }}
              />
            )}
            {failed ? (
              <LayerInlineError
                message="문화시설 자료를 불러오지 못했습니다."
                onRetry={retry}
              />
            ) : (
              <p className="dn-menu-note dn-num">
                {areaName} · {visible ? `${formatCount(count)}곳` : "불러오는 중…"}
              </p>
            )}
          </>,
          menuSlot,
        )}
    </>
  );
}

export default memo(CultureOverlay);
