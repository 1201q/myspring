import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, Search } from "lucide-react";
import type { AreaOption, SigunguProperties } from "../data/sigungu";
import { matchesDisplayCategoryQuery } from "../data/displayCategories";
import type { DisplayCategory } from "../data/displayCategories";
import type { DongBoundaries } from "../features/dong/dongStatistics";
import { fetchJson } from "../lib/fetchJson";
import { isFeatureCollection } from "../lib/geo";
import { formatCount } from "../lib/format";
import { useDismiss } from "../lib/useDismiss";
import BottomSheet from "./BottomSheet";
import styles from "./FilterCapsule.module.css";
import { stackMapPanel } from "./mapPanelStack";
import { useIsMobile } from "./useIsMobile";

type Option = { id: string; name: string };
export type DongFeature = DongBoundaries["features"][number];

type Props = {
  regions: Option[];
  regionId: string;
  regionName: string;
  onRegionChange: (id: string) => void;
  /** 현재 지역의 시군구(일반구가 있는 시는 구를 children으로 가짐). */
  areas: AreaOption[];
  area: SigunguProperties | null;
  onAreaChange: (code: string | null) => void;
  /** 시트에서 포인터나 포커스가 있는 시군구(없으면 null). 지도에 윤곽을 그립니다. */
  onAreaPreview: (code: string | null) => void;
  categories: readonly DisplayCategory[];
  category: string;
  onCategoryChange: (id: string) => void;
  /** 현재 재생 기간의 표시 그룹 id별 개업 건수. */
  categoryCounts: Map<string, number> | null;
  categoryError: string;
  onRetryCategories: () => void;
  /** 이미 불러온 행정동 경계(있으면 동 검색에서 재사용). */
  dongBoundaries?: DongBoundaries | null;
  /** 동 검색 결과 선택 시 지도를 그 동으로 이동. */
  onSelectDong?: (feature: DongFeature) => void;
};
type Open = "region" | "category" | "dong" | null;

const LOGO = (
  <svg className={styles["sb-logo"]} viewBox="0 0 16 16" aria-hidden="true">
    <circle className={styles.a} cx="5.5" cy="8" r="4" />
    <circle className={styles.b} cx="10.5" cy="8" r="4" />
  </svg>
);

/** 위 줄 SearchBar: 브랜드 · 지역(시도/시군구/일반구) · 업종 · 행정동 검색. */
export default function FilterCapsule({
  regions,
  regionId,
  regionName,
  onRegionChange,
  areas,
  area,
  onAreaChange,
  onAreaPreview,
  categories,
  category,
  onCategoryChange,
  categoryCounts,
  categoryError,
  onRetryCategories,
  dongBoundaries,
  onSelectDong,
}: Props) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState<Open>(null);
  const [query, setQuery] = useState("");
  const [dongQuery, setDongQuery] = useState("");
  const [drilledCode, setDrilledCode] = useState<string | null>(null);
  const [dongCache, setDongCache] = useState<Record<string, DongBoundaries>>({});
  const root = useRef<HTMLDivElement>(null);
  const sheetId = useId();
  const dongInputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (open) return stackMapPanel(root.current);
  }, [open]);

  useDismiss(root, () => setOpen(null), { active: !!open && !mobile });

  useEffect(() => {
    if (open !== "region") onAreaPreview(null);
  }, [open, onAreaPreview]);

  // 지연 로드: 동 검색 칸을 열거나 입력할 때 행정동 경계가 없으면 불러옵니다.
  const activeDongs = dongBoundaries ?? dongCache[regionId] ?? null;
  useEffect(() => {
    if (open !== "dong" && !dongQuery.trim()) return;
    if (activeDongs || !regionId) return;
    const controller = new AbortController();
    fetchJson<DongBoundaries>(`/data/dongs/${regionId}-20261001.geojson`, {
      signal: controller.signal,
      timeout: 20000,
      error: "행정동 경계를 불러오지 못했습니다.",
    })
      .then((loaded) => {
        if (
          controller.signal.aborted ||
          !isFeatureCollection(loaded, ["Polygon", "MultiPolygon"], (p) => !!p?.code && !!p.fullName)
        )
          return;
        setDongCache((prev) => ({ ...prev, [regionId]: loaded }));
      })
      .catch(() => {
        /* 네트워크 오류 시 빈 목록 유지 */
      });
    return () => controller.abort();
  }, [open, dongQuery, activeDongs, regionId]);

  // 시트가 열리면 검색 입력으로 포커스 이동.
  useEffect(() => {
    if (open === "category") {
      root.current?.querySelector<HTMLInputElement>(`.${styles["sb-cat-menu"]} input`)?.focus();
    }
  }, [open]);

  const toggle = (next: Open) => {
    setQuery("");
    if (next === "region") {
      const top = area?.kind === "gu" ? area.parent : (area?.code ?? null);
      const hasChildren = !!areas.find((o) => o.code === top && o.children.length);
      setDrilledCode(hasChildren ? top : null);
    }
    setOpen((value) => (value === next ? null : next));
  };

  const placeName = area ? `${regionName} ${area.label}` : `${regionName} 전체`;
  const topCode = area?.kind === "gu" ? area.parent : (area?.code ?? null);
  const activeDrillCode = drilledCode ?? (area?.kind === "gu" ? area.parent : null);
  const city = areas.find((o) => o.code === activeDrillCode && o.children.length);

  const preview = (code: string | null) => ({
    onPointerEnter: () => onAreaPreview(code),
    onPointerLeave: () => onAreaPreview(null),
    onFocus: () => onAreaPreview(code),
    onBlur: () => onAreaPreview(null),
  });

  const pickArea = (code: string | null, keepOpen = false) => {
    if (!keepOpen) setOpen(null);
    onAreaChange(code);
  };

  const categoryName = categoryError
    ? "업종 불러오기 실패"
    : (categories.find((c) => c.id === category)?.name ?? "전체 업종");

  const trimmedQuery = query.trim();
  const { mainVisible, otherVisible } = useMemo(() => {
    const matched = trimmedQuery
      ? categories.filter((c) => matchesDisplayCategoryQuery(c, trimmedQuery))
      : [...categories];
    const sortByCount = (list: DisplayCategory[]) =>
      categoryCounts
        ? [...list].sort((a, b) => (categoryCounts.get(b.id) ?? 0) - (categoryCounts.get(a.id) ?? 0))
        : list;
    return {
      mainVisible: sortByCount(matched.filter((c) => !c.excludeFromRank)),
      otherVisible: sortByCount(matched.filter((c) => !!c.excludeFromRank)),
    };
  }, [categories, categoryCounts, trimmedQuery]);

  const trimmedDong = dongQuery.trim();
  const dongMatches = useMemo(() => {
    if (!trimmedDong || !activeDongs) return [];
    const q = trimmedDong.toLowerCase();
    return activeDongs.features
      .filter(
        (f) =>
          f.properties.name.toLowerCase().includes(q) ||
          f.properties.fullName.toLowerCase().includes(q),
      )
      .slice(0, 24);
  }, [trimmedDong, activeDongs]);

  const pickDongResult = (feature: DongFeature) => {
    setDongQuery(feature.properties.name);
    setOpen(null);
    onSelectDong?.(feature);
    dongInputRef.current?.blur();
  };

  const categoryRows = (
    <>
      {!trimmedQuery && (
        <CategoryRow
          selected={!category}
          name="전체 업종"
          onSelect={() => {
            setOpen(null);
            onCategoryChange("");
          }}
        />
      )}
      {mainVisible.map((c) => (
        <CategoryRow
          key={c.id}
          selected={c.id === category}
          name={c.name}
          count={categoryCounts?.get(c.id)}
          onSelect={() => {
            setOpen(null);
            onCategoryChange(c.id);
          }}
        />
      ))}
      {otherVisible.length > 0 && (
        <div className="dn-menu-sec" role="presentation">
          <span>기타 외식 (순위 제외 · 전체 합계 포함)</span>
        </div>
      )}
      {otherVisible.map((c) => (
        <CategoryRow
          key={c.id}
          selected={c.id === category}
          name={c.name}
          count={categoryCounts?.get(c.id)}
          onSelect={() => {
            setOpen(null);
            onCategoryChange(c.id);
          }}
        />
      ))}
      {!mainVisible.length && !otherVisible.length && (
        <p className="dn-menu-note">'{query}'에 맞는 업종이 없습니다.</p>
      )}
    </>
  );

  return (
    <div className={styles["sb-wrap"]} ref={root}>
      <div className={styles["dn-searchbar"]} role="group" aria-label="지역, 업종, 동 검색">
        <span className={styles["sb-brand"]}>
          {LOGO}
          <span className={styles["sb-brand-name"]}>동네의 기록</span>
        </span>
        <button
          type="button"
          className={styles["sb-seg"]}
          aria-haspopup="dialog"
          aria-expanded={open === "region"}
          aria-controls={open === "region" ? sheetId : undefined}
          aria-label={`재생 지역: ${placeName}`}
          disabled={!regions.length}
          onClick={() => toggle("region")}
        >
          <span>{placeName}</span>
          <ChevronDown className={styles["sb-ico"]} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${styles["sb-seg"]}${category ? ` ${styles["is-filtered"]}` : ""}`}
          aria-haspopup="dialog"
          aria-expanded={open === "category"}
          aria-controls={open === "category" ? sheetId : undefined}
          aria-label={`업종: ${categoryName}`}
          disabled={!categories.length && !categoryError}
          onClick={() => (categoryError ? onRetryCategories() : toggle("category"))}
        >
          <span className={categoryError ? styles["sb-error"] : undefined}>
            {categories.length || categoryError ? categoryName : "업종 불러오는 중"}
          </span>
          <ChevronDown className={styles["sb-ico"]} aria-hidden="true" />
        </button>
        <div className={styles["sb-in-wrap"]}>
          <input
            ref={dongInputRef}
            type="search"
            className={styles["sb-in"]}
            placeholder="동 검색"
            aria-label="행정동 이름으로 지도 이동"
            aria-expanded={open === "dong" && !!trimmedDong}
            value={dongQuery}
            onFocus={() => setOpen("dong")}
            onChange={(e) => {
              setDongQuery(e.target.value);
              setOpen("dong");
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setOpen(null);
                dongInputRef.current?.blur();
              } else if (e.key === "Enter" && dongMatches[0]) {
                e.preventDefault();
                pickDongResult(dongMatches[0]);
              }
            }}
          />
          {open === "dong" && trimmedDong && (
            <div
              className={`${styles["sb-pop"]} ${styles["is-right"]} dn-menu ${styles["sb-dong-menu"]}`}
              role="listbox"
              aria-label="행정동 검색 결과"
            >
              {!activeDongs ? (
                <p className="dn-menu-note" role="status">
                  행정동 목록을 불러오는 중…
                </p>
              ) : dongMatches.length ? (
                dongMatches.map((feature) => (
                  <button
                    type="button"
                    key={feature.properties.code}
                    role="option"
                    aria-selected={false}
                    className="dn-menu-item"
                    onClick={() => pickDongResult(feature)}
                  >
                    <span>{feature.properties.name}</span>
                    <small>{feature.properties.fullName.replace(` ${feature.properties.name}`, "")}</small>
                  </button>
                ))
              ) : (
                <p className="dn-menu-note">'{trimmedDong}'에 맞는 동이 없습니다.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {open === "region" && !mobile && (
        <div
          id={sheetId}
          className={`${styles["sb-pop"]} ${styles["dn-region"]} dn-raised`}
          role="dialog"
          aria-label="재생 지역"
        >
          <div className={styles["dn-region-grid"]}>
            <div className={`${styles["dn-region-sido"]} dn-scroll`} role="tablist" aria-label="시도">
              {regions.map((r) => (
                <button
                  type="button"
                  role="tab"
                  key={r.id}
                  aria-selected={r.id === regionId}
                  onClick={() => {
                    setDrilledCode(null);
                    onRegionChange(r.id);
                  }}
                >
                  {r.name}
                </button>
              ))}
            </div>
            <div className={styles["dn-region-gu"]}>
              <div className={styles["dn-region-head"]}>
                {city ? (
                  <>
                    <button
                      type="button"
                      className={styles["dn-region-back"]}
                      onClick={() => setDrilledCode(null)}
                    >
                      <ChevronLeft width={13} height={13} aria-hidden="true" />
                      {regionName}
                    </button>
                    <span>{city.name}</span>
                  </>
                ) : (
                  <>
                    <span>{regionName} 시군구</span>
                    <span className="dn-num">{Math.max(0, areas.length)}</span>
                  </>
                )}
              </div>
              <div className={`${styles["dn-region-cells"]} dn-scroll`}>
                {city ? (
                  <>
                    <button
                      type="button"
                      aria-pressed={area?.code === city.code}
                      {...preview(city.code)}
                      onClick={() => pickArea(city.code)}
                    >
                      {city.name} 전체
                    </button>
                    {city.children.map((o) => (
                      <button
                        type="button"
                        key={o.code}
                        aria-pressed={o.code === area?.code}
                        title={o.label}
                        {...preview(o.code)}
                        onClick={() => pickArea(o.code)}
                      >
                        {o.name}
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-pressed={!area}
                      onClick={() => pickArea(null)}
                    >
                      전체
                    </button>
                    {areas.map((o) => (
                      <button
                        type="button"
                        key={o.code}
                        className={o.children.length ? styles["is-group"] : undefined}
                        aria-pressed={o.code === topCode}
                        title={o.label}
                        {...preview(o.code)}
                        onClick={() => {
                          if (o.children.length) {
                            setDrilledCode(o.code);
                            pickArea(o.code, true);
                          } else {
                            pickArea(o.code);
                          }
                        }}
                      >
                        {o.name}
                      </button>
                    ))}
                  </>
                )}
              </div>
              <p className={`${styles["dn-region-note"]} dn-note`}>
                다른 시도는 지도에서 눌러도 바뀝니다
              </p>
            </div>
          </div>
        </div>
      )}

      {open === "region" && mobile && (
        <BottomSheet id={sheetId} title="재생 지역" onClose={() => setOpen(null)}>
          <div className={styles["sb-mobile-region"]}>
            <div className={styles["sb-mobile-sidos"]} role="tablist" aria-label="시도">
              {regions.map((r) => (
                <button
                  type="button"
                  role="tab"
                  key={r.id}
                  aria-selected={r.id === regionId}
                  onClick={() => {
                    setDrilledCode(null);
                    onRegionChange(r.id);
                  }}
                >
                  {r.name}
                </button>
              ))}
            </div>
            {city && (
              <div className={styles["dn-region-head"]}>
                <button
                  type="button"
                  className={styles["dn-region-back"]}
                  onClick={() => setDrilledCode(null)}
                >
                  <ChevronLeft width={14} height={14} aria-hidden="true" />
                  {regionName} 전체 시군구
                </button>
                <span>{city.name}</span>
              </div>
            )}
            <div className={styles["sb-mobile-cells"]}>
              {city ? (
                <>
                  <button
                    type="button"
                    aria-pressed={area?.code === city.code}
                    onClick={() => pickArea(city.code)}
                  >
                    {city.name} 전체
                  </button>
                  {city.children.map((o) => (
                    <button
                      type="button"
                      key={o.code}
                      aria-pressed={o.code === area?.code}
                      onClick={() => pickArea(o.code)}
                    >
                      {o.name}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <button type="button" aria-pressed={!area} onClick={() => pickArea(null)}>
                    전체
                  </button>
                  {areas.map((o) => (
                    <button
                      type="button"
                      key={o.code}
                      className={o.children.length ? styles["is-group"] : undefined}
                      aria-pressed={o.code === topCode}
                      onClick={() => {
                        if (o.children.length) {
                          setDrilledCode(o.code);
                          pickArea(o.code, true);
                        } else {
                          pickArea(o.code);
                        }
                      }}
                    >
                      {o.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        </BottomSheet>
      )}

      {open === "category" && !mobile && (
        <div
          id={sheetId}
          className={`${styles["sb-pop"]} ${styles["sb-cat-menu"]} dn-menu`}
          role="dialog"
          aria-label="업종"
        >
          <label className="dn-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              placeholder="업종 찾기 (예: 카페, 치킨, 편의점)"
              aria-label="업종 찾기"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className={`${styles["sb-cat-rows"]} dn-scroll`} role="listbox" aria-label="업종 목록">
            {categoryRows}
          </div>
        </div>
      )}

      {open === "category" && mobile && (
        <BottomSheet id={sheetId} title="업종" onClose={() => setOpen(null)}>
          <div className={styles["sb-mobile-cat"]}>
            <label className="dn-search">
              <Search aria-hidden="true" />
              <input
                type="search"
                placeholder="업종 찾기 (예: 카페, 치킨, 편의점)"
                aria-label="업종 찾기"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div role="listbox" aria-label="업종 목록">
              {categoryRows}
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

function CategoryRow({
  selected,
  name,
  count,
  onSelect,
}: {
  selected: boolean;
  name: string;
  count?: number;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="dn-menu-item"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
    >
      <span className="mk" aria-hidden="true">
        {selected && <Check />}
      </span>
      <span>{name}</span>
      {count !== undefined && <small className="dn-num">{formatCount(count)}</small>}
    </button>
  );
}
