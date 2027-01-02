import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  GraduationCap,
  Hospital,
  Landmark,
  ShoppingBasket,
  TrainFront,
  type LucideIcon,
} from "lucide-react";
import { formatAddress, formatCount, formatDate } from "../../../../lib/format";
import MapCard, { type CardPoint } from "../../../../ui/MapCard";
import cardStyles from "../../../../ui/MapCard.module.css";
import parts from "../../../../ui/StatParts.module.css";
import { DEFAULT_LAYER_STYLES, type PoiShape } from "../../../../ui/layerStyles";
import type { ReportContext } from "../useReportContext";
import type { ReadyReport } from "../reportModel";
import {
  getFacilityMeta,
  loadFacilityDetail,
  type NamedPoint,
} from "../../useDongInfraSummary";
import s from "../Community.module.css";

const labels = { schools: "학교", culture: "문화시설", markets: "전통시장", hospitals: "종합병원" };
type PlaceKind = keyof typeof labels;
type FacilityKind = PlaceKind | "stations";

const facilityMeta: Record<FacilityKind, { label: string; icon: LucideIcon }> = {
  schools: { label: "학교", icon: GraduationCap },
  culture: { label: "문화시설", icon: Landmark },
  markets: { label: "전통시장", icon: ShoppingBasket },
  hospitals: { label: "종합병원", icon: Hospital },
  stations: { label: "도시철도 역", icon: TrainFront },
};
const placeKinds: readonly PlaceKind[] = ["schools", "culture", "markets", "hospitals"];

function formatCardLayer(
  kind: FacilityKind,
  date: string | null,
  statsYear: number | null,
): string {
  const base = facilityMeta[kind].label;
  if (kind === "schools") {
    const suffix = statsYear ? `${statsYear}년 공시` : formatDate(date);
    return suffix ? `${base} · ${suffix}` : base;
  }
  if (kind === "hospitals") {
    return date ? `${base} · ${date}` : base;
  }
  if (kind === "markets" || kind === "culture") {
    const suffix = formatDate(date);
    return suffix ? `${base} · ${suffix}` : base;
  }
  return base;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function formatRatio(total: number, divisor: number) {
  return (total / divisor).toFixed(1).replace(/\.0$/, "");
}

function formatHomepageHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function facilitySubtitle(kind: FacilityKind, item: NamedPoint): string | undefined {
  const p = item.props;
  if (!p) return item.sub;
  if (kind === "schools") {
    const level = str(p.highSchoolType) ?? str(p.level);
    return [str(p.foundation), level].filter(Boolean).join(" · ") || item.sub;
  }
  if (kind === "hospitals") {
    const grade = str(p.grade) === "상급종합" ? "상급종합병원" : "종합병원";
    return [grade, str(p.establishment)].filter(Boolean).join(" · ");
  }
  if (kind === "markets") {
    const cycle = str(p.cycle);
    return [str(p.type), cycle && cycle !== "매일" ? cycle : null].filter(Boolean).join(" · ") || item.sub;
  }
  if (kind === "culture") {
    return str(p.category) ?? item.sub;
  }
  return item.sub;
}

function FacilityDetails({ kind, item }: { kind: FacilityKind; item: NamedPoint }) {
  const p = item.props;
  if (!p) return null;
  const address = str(p.address);

  if (kind === "schools") {
    const students = num(p.students);
    const classes = num(p.classes);
    const teachers = num(p.teachers);
    const founded = formatDate(str(p.founded));
    const hasDetails = students != null || classes != null || teachers != null || founded != null;
    if (!address && !hasDetails) return null;
    return (
      <div className={parts.stack}>
        {address && <p className={cardStyles.address}>{formatAddress(address)}</p>}
        {hasDetails && <hr />}
        {students != null && (
          <div className="dn-big">
            <b className="dn-num">{formatCount(students)}명</b>
            <small>재학생</small>
          </div>
        )}
        {(classes != null || teachers != null || founded != null) && (
          <dl className="dn-kv dn-num">
            {classes != null && (
              <>
                <dt>학급 수</dt>
                <dd>
                  {formatCount(classes)}학급
                  {students != null && classes > 0
                    ? ` (학급당 ${formatRatio(students, classes)}명)`
                    : ""}
                </dd>
              </>
            )}
            {teachers != null && (
              <>
                <dt>수업교원</dt>
                <dd>
                  {formatCount(teachers)}명
                  {students != null && teachers > 0
                    ? ` (1인당 ${formatRatio(students, teachers)}명)`
                    : ""}
                </dd>
              </>
            )}
            {founded && (
              <>
                <dt>설립일</dt>
                <dd>{founded}</dd>
              </>
            )}
          </dl>
        )}
      </div>
    );
  }

  if (kind === "hospitals") {
    const beds = num(p.beds);
    const erBeds = num(p.erBeds);
    const doctors = num(p.doctors);
    const specialists = num(p.specialists);
    const opened = formatDate(str(p.opened));
    const homepage = str(p.homepage);
    const hasDetails =
      beds != null || erBeds != null || doctors != null || opened != null || Boolean(homepage);
    if (!address && !hasDetails) return null;
    return (
      <div className={parts.stack}>
        {address && <p className={cardStyles.address}>{formatAddress(address)}</p>}
        {hasDetails && <hr />}
        {beds != null && (
          <div className="dn-big">
            <b className="dn-num">{formatCount(beds)}병상</b>
            <small>입원 병상</small>
          </div>
        )}
        {(erBeds != null || doctors != null || opened != null || homepage) && (
          <dl className="dn-kv dn-num">
            {erBeds != null && (
              <>
                <dt>응급실</dt>
                <dd>{formatCount(erBeds)}병상</dd>
              </>
            )}
            {doctors != null && (
              <>
                <dt>의사 수</dt>
                <dd>
                  {formatCount(doctors)}명
                  {specialists != null && specialists > 0
                    ? ` (전문의 ${formatCount(specialists)}명)`
                    : ""}
                </dd>
              </>
            )}
            {opened && (
              <>
                <dt>개설일</dt>
                <dd>{opened}</dd>
              </>
            )}
            {homepage && (
              <>
                <dt>홈페이지</dt>
                <dd>
                  <a href={homepage} target="_blank" rel="noopener noreferrer">
                    {formatHomepageHost(homepage)}
                  </a>
                </dd>
              </>
            )}
          </dl>
        )}
      </div>
    );
  }

  if (kind === "markets") {
    const stores = num(p.stores);
    const vouchers = str(p.vouchers);
    const openedYear = num(p.openedYear);
    const tags: string[] = [];
    if (p.dedicatedParking) tags.push("전용주차장");
    else if (p.parking) tags.push("주차장");
    if (p.arcade) tags.push("아케이드");
    if (p.toilet) tags.push("공중화장실");
    const facilities = tags.length ? tags.join(" · ") : null;
    const hasDetails =
      stores != null || Boolean(facilities) || Boolean(vouchers) || openedYear != null;
    if (!address && !hasDetails) return null;
    return (
      <div className={parts.stack}>
        {address && <p className={cardStyles.address}>{formatAddress(address)}</p>}
        {hasDetails && <hr />}
        {stores != null && (
          <div className="dn-big">
            <b className="dn-num">{formatCount(stores)}개</b>
            <small>점포 수</small>
          </div>
        )}
        {(facilities || vouchers || openedYear != null) && (
          <dl className="dn-kv dn-num">
            {facilities && (
              <>
                <dt>편의시설</dt>
                <dd>{facilities}</dd>
              </>
            )}
            {vouchers && (
              <>
                <dt>상품권</dt>
                <dd>{vouchers}</dd>
              </>
            )}
            {openedYear != null && (
              <>
                <dt>개설연도</dt>
                <dd>{openedYear}년</dd>
              </>
            )}
          </dl>
        )}
      </div>
    );
  }

  if (kind === "culture") {
    const visitors = num(p.visitors);
    const area = num(p.area);
    const index = num(p.index);
    const hasDetails = visitors != null || area != null || index != null;
    if (!address && !hasDetails) return null;
    return (
      <div className={parts.stack}>
        {address && <p className={cardStyles.address}>{formatAddress(address)}</p>}
        {hasDetails && <hr />}
        {visitors != null && (
          <div className="dn-big">
            <b className="dn-num">{formatCount(visitors)}명</b>
            <small>연간 이용자</small>
          </div>
        )}
        {(area != null || index != null) && (
          <dl className="dn-kv dn-num">
            {area != null && (
              <>
                <dt>면적</dt>
                <dd>{formatCount(area)}㎡</dd>
              </>
            )}
            {index != null && (
              <>
                <dt>영향지수</dt>
                <dd title={String(index)}>
                  {index.toLocaleString("ko-KR", { maximumSignificantDigits: 3 })}
                </dd>
              </>
            )}
          </dl>
        )}
      </div>
    );
  }

  return null;
}

export default function Facilities({
  context,
  model,
}: {
  context: ReportContext;
  model: ReadyReport;
}) {
  const { map, infra, infraLoading, requestInfra, economy, layerStyles } = context;
  const focusSeq = useRef(0);
  const [focused, setFocused] = useState<{
    id: number;
    item: NamedPoint;
    kind: FacilityKind;
    point: CardPoint;
    date: string | null;
    statsYear: number | null;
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

  function focus(p: NamedPoint, kind: FacilityKind) {
    if (!map) return;
    const id = ++focusSeq.current;
    const container = map.getContainer();
    const centerPoint: CardPoint = {
      x: container.clientWidth / 2,
      y: container.clientHeight / 2,
    };
    const meta = kind !== "stations" ? getFacilityMeta(kind) : { date: null, statsYear: null };
    setFocused({
      id,
      item: p,
      kind,
      point: centerPoint,
      date: meta.date,
      statsYear: meta.statsYear,
      settled: false,
    });
    map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
    map.once("moveend", () => {
      const projected = map.project([p.lng, p.lat]);
      setFocused((prev) =>
        prev?.id === id
          ? { ...prev, point: { x: projected.x, y: projected.y }, settled: true }
          : prev,
      );
    });
    if (!p.props && kind !== "stations") {
      void loadFacilityDetail(kind, p.name, p.lng, p.lat).then((res) => {
        if (!res.item) return;
        setFocused((prev) =>
          prev?.id === id
            ? { ...prev, item: res.item!, date: res.date, statsYear: res.statsYear }
            : prev,
        );
      });
    }
  }
  const list = (rows: NamedPoint[], kind: FacilityKind) =>
    rows.slice(0, model.level === "dong" ? undefined : 3).map((p, i) => (
      <button className={s.link} key={i} disabled={!map} onClick={() => focus(p, kind)}>
        {p.name} {p.sub && <small>{p.sub}</small>} {map && "↗"}
      </button>
    ));
  const outside = infra?.stations.filter((st) => !st.inDong) ?? [];
  return (
    <>
      <h4>경계 안의 주요 시설</h4>
      {requestInfra && context.asset ? (
        <>
          {context.asset.places.map((p, i) => (
            <details className={s.fold} key={i}>
              <summary>
                {Object.values(labels)[i]} {formatCount(p.count)}곳
              </summary>
              <small>{p.date} · 좌표가 확인된 시설 중 최대 3곳</small>
              {list(
                p.items.map((item) => ({
                  name: item.name,
                  lng: item.coordinates[0],
                  lat: item.coordinates[1],
                })),
                placeKinds[i] ?? "schools",
              )}
            </details>
          ))}
          <button className={s.link} onClick={requestInfra}>
            도시철도 역·노선 전체 확인
          </button>
        </>
      ) : requestInfra ? (
        <button className={s.link} onClick={requestInfra}>
          이 지역 시설 집계하기
        </button>
      ) : infra ? (
        <>
          <small>
            {model.level === "dong"
              ? "시설명을 누르면 지도에 표시합니다."
              : "유형별 최대 3곳을 예시로 표시합니다."}
          </small>
          {(["schools", "culture", "markets", "hospitals"] as const).map((k) => {
            const rows = infra.points[k];
            return (
              <details key={k} className={s.fold}>
                <summary>
                  {labels[k]} {rows ? formatCount(rows.length) + "곳" : "조회 실패"}
                </summary>
                <small>{infra.dates[k]} · 좌표 제공 시설 기준</small>
                {rows && list(rows, k)}
              </details>
            );
          })}
          <details className={s.fold}>
            <summary>
              도시철도 역·노선{" "}
              {infra.stationPoints ? formatCount(infra.stationPoints.length) + "개" : "조회 실패"}
            </summary>
            <small>환승역은 노선별로 집계합니다.</small>
            {infra.stationPoints && list(infra.stationPoints, "stations")}
            {model.level === "dong" && outside.length > 0 && (
              <p>
                경계 밖 주변 역 후보 · {outside.map((p) => p.name).join(" · ")}
                <br />
                행정동을 감싼 사각형의 주변부까지 조회한 결과로 도보 거리와 다릅니다.
              </p>
            )}
          </details>
        </>
      ) : (
        <p>{infraLoading ? "시설 자료를 불러오는 중…" : "시설 자료 없음"}</p>
      )}
      {model.level !== "region" && (
        <details className={s.fold}>
          <summary>주변 상권 임대료·공실률</summary>
          <p>
            한국부동산원 · 경계가 겹치는 상권 최대 3곳의 분기별 자료입니다. 지역 전체 평균과
            다릅니다.
          </p>
          {economy?.rents.length ? (
            economy.rents.map((r, i) => (
              <div key={i}>
                <h4>
                  {r.name} · {r.quarter}
                </h4>
                <small>월 임대료(원/㎡) · 공실률</small>
                {(["small", "large", "complex"] as const).map((k, j) => {
                  const rent = r[`${k}Rent`],
                    vac = r[`${k}Vacancy`];
                  return (
                    <div className={s.pair} key={k}>
                      {["소규모", "중대형", "집합"][j]}
                      <strong>
                        {rent === null ? "—" : formatCount(rent)} ·{" "}
                        {vac === null ? "—" : vac.toFixed(1) + "%"}
                      </strong>
                    </div>
                  );
                })}
              </div>
            ))
          ) : (
            <p>
              {context.economyLoading
                ? "조회 중…"
                : economy?.rentFailed
                  ? "임대료 조회 실패"
                  : "해당 상권 자료 없음"}
            </p>
          )}
        </details>
      )}
      {focused &&
        map &&
        (() => {
          const styles = layerStyles ?? DEFAULT_LAYER_STYLES;
          const poiStyle = focused.kind !== "stations" ? styles[focused.kind] : null;
          const swatch =
            focused.item.color ?? (poiStyle ? `var(--mark-${poiStyle.color})` : undefined);
          const swatchShape: PoiShape | undefined = poiStyle?.shape;
          return createPortal(
            <MapCard
              icon={facilityMeta[focused.kind].icon}
              swatch={swatch}
              swatchShape={swatchShape}
              layer={formatCardLayer(focused.kind, focused.date, focused.statsYear)}
              title={focused.item.name}
              sub={facilitySubtitle(focused.kind, focused.item)}
              point={focused.point}
              pinned
              onClose={() => setFocused(null)}
            >
              <FacilityDetails kind={focused.kind} item={focused.item} />
            </MapCard>,
            map.getContainer(),
          );
        })()}
    </>
  );
}
