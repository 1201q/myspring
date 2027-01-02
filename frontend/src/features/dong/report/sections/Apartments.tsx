import { useEffect, useMemo, useRef, useState } from "react";
import type { Popup } from "maplibre-gl";
import { formatCount } from "../../../../lib/format";
import {
  apartmentDatasetCache,
  fetchApartmentDataset,
  summarizeApartments,
  type ApartmentCollection,
  type TopApartment,
} from "../../../apartments/apartmentData";
import type { ReportContext } from "../useReportContext";
import type { ReadyReport } from "../reportModel";
import s from "../Community.module.css";

export default function Apartments({
  context,
  model,
}: {
  context: ReportContext;
  model: ReadyReport;
}) {
  const { map, feature } = context;
  const regionId = model.regionId;
  const canQuery = Boolean(regionId) && (model.level === "region" || Boolean(feature));
  const cached = regionId ? (apartmentDatasetCache.get(regionId) ?? null) : null;

  const [loaded, setLoaded] = useState<{
    key: string;
    data: ApartmentCollection | null;
    error: boolean;
  } | null>(null);
  const popup = useRef<Popup | null>(null);
  const request = useRef(0);

  useEffect(
    () => () => {
      request.current++;
      popup.current?.remove();
    },
    [map],
  );

  useEffect(() => {
    if (!canQuery || !regionId || apartmentDatasetCache.has(regionId)) return;
    const controller = new AbortController();
    fetchApartmentDataset(regionId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setLoaded({ key: regionId, data, error: false });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoaded({ key: regionId, data: null, error: true });
        }
      });
    return () => controller.abort();
  }, [canQuery, regionId]);

  const data = cached ?? (loaded?.key === regionId ? loaded.data : null);
  const error = !cached && loaded?.key === regionId && loaded.error;
  const loading = canQuery && !data && !error;

  const summary = useMemo(() => {
    if (!data) return null;
    const boundary = model.level === "region" ? null : (feature?.geometry ?? null);
    if (model.level !== "region" && !boundary) return null;
    const limit = model.level === "dong" ? 10 : 5;
    return summarizeApartments(data, boundary, undefined, limit);
  }, [data, model.level, feature]);

  async function focus(apt: TopApartment) {
    if (!map) return;
    const id = ++request.current;
    const { Popup } = await import("maplibre-gl");
    if (id !== request.current) return;
    popup.current?.remove();
    map.flyTo({ center: [apt.lng, apt.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
    popup.current = new Popup({ closeOnClick: true, focusAfterOpen: false })
      .setLngLat([apt.lng, apt.lat])
      .setText(`${apt.name} (${formatCount(apt.units)}세대)`)
      .addTo(map);
  }

  if (!canQuery) return null;

  return (
    <>
      <h4>배후 아파트 단지</h4>
      {loading ? (
        <p>아파트 단지 자료를 불러오는 중…</p>
      ) : error ? (
        <p>아파트 단지 자료를 불러오지 못했습니다.</p>
      ) : !summary || summary.complexCount === 0 ? (
        <p>경계 안에 좌표가 확인된 아파트 단지가 없습니다.</p>
      ) : (
        <>
          <p>
            <strong>
              {formatCount(summary.complexCount)}개 단지 · {formatCount(summary.totalUnits)}세대
            </strong>
            {summary.avgAgeYears !== null && ` · 평균 연식 ${summary.avgAgeYears}년`}
          </p>
          <small>
            {summary.recent5yUnits > 0
              ? `최근 5년 신규 입주 ${formatCount(summary.recent5yComplexes)}개 단지 (${formatCount(summary.recent5yUnits)}세대) · `
              : ""}
            한국부동산원 2026.08 기준
          </small>
          <div className={s.aptBar} aria-label="아파트 연식별 세대수 비중">
            {summary.bands.map(
              (band) =>
                band.share > 0 && (
                  <span
                    key={band.label}
                    style={{ width: `${band.share}%`, backgroundColor: band.light }}
                    title={`${band.label}: ${formatCount(band.units)}세대 (${band.share.toFixed(1)}%)`}
                  />
                ),
            )}
          </div>
          <div className={s.aptLegend}>
            {summary.bands.map((band) => (
              <span key={band.label}>
                <i style={{ backgroundColor: band.light }} aria-hidden="true" />
                {band.label} <b>{band.share.toFixed(0)}%</b>
              </span>
            ))}
          </div>
          <details className={s.fold}>
            <summary>
              주요 단지 ({model.level === "dong" ? "상위 10곳" : "세대수 상위 5곳"})
            </summary>
            <small>
              {map ? "단지명을 누르면 지도에서 위치를 표시합니다." : "세대수 기준 상위 단지"}
            </small>
            {summary.topComplexes.map((apt) => (
              <button
                className={s.link}
                key={apt.id}
                disabled={!map}
                onClick={() => void focus(apt)}
              >
                {apt.name}{" "}
                <small>
                  {formatCount(apt.units)}세대 · {apt.year}년
                </small>{" "}
                {map && "↗"}
              </button>
            ))}
          </details>
        </>
      )}
    </>
  );
}
