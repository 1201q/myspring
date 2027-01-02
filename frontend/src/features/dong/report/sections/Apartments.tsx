import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Building2 } from "lucide-react";
import { formatAddress, formatCount } from "../../../../lib/format";
import {
  AGE_BANDS,
  LATEST_YM,
  apartmentDatasetCache,
  fetchApartmentDataset,
  summarizeApartments,
  type ApartmentCollection,
  type TopApartment,
} from "../../../apartments/apartmentData";
import MapCard, { type CardPoint } from "../../../../ui/MapCard";
import cardStyles from "../../../../ui/MapCard.module.css";
import parts from "../../../../ui/StatParts.module.css";
import type { ReportContext } from "../useReportContext";
import type { ReadyReport } from "../reportModel";
import s from "../Community.module.css";

function ageBandColor(ym: number): string {
  const diff = LATEST_YM - ym;
  const band =
    diff < 500
      ? AGE_BANDS[0]
      : diff < 1500
        ? AGE_BANDS[1]
        : diff < 3000
          ? AGE_BANDS[2]
          : AGE_BANDS[3];
  return band.light;
}

function formatAgeText(ym: number): string {
  const diffMonths =
    (Math.floor(LATEST_YM / 100) - Math.floor(ym / 100)) * 12 + ((LATEST_YM % 100) - (ym % 100));
  if (diffMonths < 12) return "준공 1년 미만";
  return `준공 ${Math.floor(diffMonths / 12)}년차`;
}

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
  const [focused, setFocused] = useState<{
    apt: TopApartment;
    point: CardPoint;
    settled: boolean;
  } | null>(null);

  useEffect(() => {
    if (!map || !focused?.settled) return;
    const close = () => setFocused(null);
    map.on("movestart", close);
    return () => {
      map.off("movestart", close);
    };
  }, [map, focused?.settled]);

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

  function focus(apt: TopApartment) {
    if (!map) return;
    const container = map.getContainer();
    const centerPoint: CardPoint = {
      x: container.clientWidth / 2,
      y: container.clientHeight / 2,
    };
    setFocused({ apt, point: centerPoint, settled: false });
    map.flyTo({ center: [apt.lng, apt.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
    map.once("moveend", () => {
      const projected = map.project([apt.lng, apt.lat]);
      setFocused((prev) =>
        prev?.apt.id === apt.id
          ? { apt, point: { x: projected.x, y: projected.y }, settled: true }
          : prev,
      );
    });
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
                onClick={() => focus(apt)}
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
      {focused &&
        map &&
        createPortal(
          <MapCard
            icon={Building2}
            swatch={ageBandColor(focused.apt.ym)}
            swatchShape="circle"
            layer={`아파트 단지 · ${formatAgeText(focused.apt.ym)}`}
            title={focused.apt.name}
            point={focused.point}
            pinned
            onClose={() => setFocused(null)}
          >
            <div className={parts.stack}>
              {focused.apt.address && (
                <p className={cardStyles.address}>{formatAddress(focused.apt.address)}</p>
              )}
              <hr />
              <div className="dn-big">
                <b className="dn-num">{formatCount(focused.apt.units)}세대</b>
                <small>총 세대수</small>
              </div>
              <dl className="dn-kv dn-num">
                {focused.apt.dongs > 0 && (
                  <>
                    <dt>동수</dt>
                    <dd>{formatCount(focused.apt.dongs)}개동</dd>
                  </>
                )}
                {focused.apt.floors != null && focused.apt.floors > 0 && (
                  <>
                    <dt>최고층</dt>
                    <dd>{focused.apt.floors}층</dd>
                  </>
                )}
                <dt>사용승인일</dt>
                <dd>{focused.apt.dt.replace(/-/g, ".")}</dd>
              </dl>
            </div>
          </MapCard>,
          map.getContainer(),
        )}
    </>
  );
}
