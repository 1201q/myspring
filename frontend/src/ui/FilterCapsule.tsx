import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronLeft, Search, X } from "lucide-react";
import { EmptyState } from "./States";
import type { AreaOption, SigunguProperties } from "../data/sigungu";
import type { DisplayCategory } from "../data/displayCategories";
import type { DongBoundaries } from "../features/dong/dongStatistics";
import { fetchJson } from "../lib/fetchJson";
import { isFeatureCollection } from "../lib/geo";
import { formatCount } from "../lib/format";
import { useDismiss } from "../lib/useDismiss";
import BottomSheet from "./BottomSheet";
import BrandLogo from "./BrandLogo";
import styles from "./FilterCapsule.module.css";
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
  /** 지역 시트 열림 여부와 현재 드릴다운된 상위 시 코드. */
  onRegionSheetChange?: (open: boolean, drilledCode: string | null) => void;
  /** 지도 지역 선택 모드 활성 여부 (외부에서 종료 시 지역 시트도 함께 닫음). */
  regionSelectMode?: boolean;
  categories: readonly DisplayCategory[];
  category: string;
  onCategoryChange: (id: string) => void;
  /** 현재 재생 기간의 표시 그룹 id별 개업 건수. */
  categoryCounts: Map<string, number> | null;
  categoryError: string;
  onRetryCategories: () => void;
  /** 이미 불러온 행정동 경계(있으면 동 검색·드릴다운에서 재사용). */
  dongBoundaries?: DongBoundaries | null;
  /** 현재 선택된 행정동 코드와 이름. */
  dongCode?: string | null;
  dongName?: string | null;
  /** 지역 시트에서 행정동 선택 또는 해제(null). */
  onDongChange?: (code: string | null) => void;
  /** 지역 시트에서 포인터나 포커스가 있는 행정동(없으면 null). */
  onDongPreview?: (code: string | null) => void;
  /** 동 검색 결과 선택 시 지도를 그 동으로 이동. */
  onSelectDong?: (feature: DongFeature) => void;
};
type Open = "region" | "category" | "dong" | null;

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
  onRegionSheetChange,
  regionSelectMode = false,
  categories,
  category,
  onCategoryChange,
  categoryCounts,
  categoryError,
  onRetryCategories,
  dongBoundaries,
  dongCode,
  dongName,
  onDongChange,
  onDongPreview,
  onSelectDong,
}: Props) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState<Open>(null);
  const [dongQuery, setDongQuery] = useState("");
  const [drilledCode, setDrilledCode] = useState<string | null>(null);
  const [drilledDongArea, setDrilledDongArea] = useState<{ code: string; name: string } | null>(
    null,
  );
  const [dongCache, setDongCache] = useState<Record<string, DongBoundaries>>({});
  const root = useRef<HTMLDivElement>(null);
  const sheetId = useId();
  const dongListId = useId();
  const dongInputRef = useRef<HTMLInputElement>(null);

  const [prevAreaCode, setPrevAreaCode] = useState<string | null>(area?.code ?? null);
  const [prevRegionSelectMode, setPrevRegionSelectMode] = useState(regionSelectMode);

  if (prevRegionSelectMode !== regionSelectMode) {
    setPrevRegionSelectMode(regionSelectMode);
    if (!regionSelectMode && open === "region") {
      setOpen(null);
    }
  }

  useDismiss(root, () => setOpen(null), {
    active: !!open && !(mobile && (open === "region" || open === "category")),
    ignore:
      open === "region"
        ? ".maplibregl-canvas, .dn-mapnote, [aria-label='지도 지역 선택 종료']"
        : undefined,
  });

  // 지역 시트가 열려 있는 동안 지도 클릭으로 시군구가 바뀌면 시트 드릴다운도 동기화합니다.
  const currentAreaCode = area?.code ?? null;
  if (prevAreaCode !== currentAreaCode) {
    setPrevAreaCode(currentAreaCode);
    if (open === "region") {
      if (!area) {
        setDrilledCode(null);
        setDrilledDongArea(null);
      } else if (area.kind === "si") {
        setDrilledCode(area.code);
        setDrilledDongArea(null);
      } else {
        setDrilledCode(area.kind === "gu" ? area.parent : null);
        setDrilledDongArea({ code: area.code, name: area.name });
      }
    }
  }

  useEffect(() => {
    if (open !== "region") {
      onAreaPreview(null);
      onDongPreview?.(null);
    }
  }, [open, onAreaPreview, onDongPreview]);

  useEffect(() => {
    onRegionSheetChange?.(open === "region", drilledCode);
  }, [open, drilledCode, onRegionSheetChange]);

  // 지연 로드: 동 검색이나 시군구→행정동 드릴다운 시 행정동 경계가 없으면 불러옵니다.
  const activeDongs = dongBoundaries ?? dongCache[regionId] ?? null;
  useEffect(() => {
    if (open !== "dong" && !dongQuery.trim() && !drilledDongArea) return;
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
  }, [open, dongQuery, drilledDongArea, activeDongs, regionId]);

  const toggle = (next: Open) => {
    if (next === "region") {
      const top = area?.kind === "gu" ? area.parent : (area?.code ?? null);
      const hasChildren = !!areas.find((o) => o.code === top && o.children.length);
      setDrilledCode(hasChildren ? top : null);
      setDrilledDongArea(
        dongCode && area && area.kind !== "si" ? { code: area.code, name: area.name } : null,
      );
    }
    setOpen((value) => (value === next ? null : next));
  };

  useEffect(() => {
    if (mobile && open === "dong") {
      dongInputRef.current?.focus({ preventScroll: true });
    }
  }, [mobile, open]);

  const placeName = area
    ? dongName
      ? `${regionName} ${area.label} ${dongName}`
      : `${regionName} ${area.label}`
    : dongName
      ? `${regionName} ${dongName}`
      : `${regionName} 전체`;
  const mobilePlaceName = area
    ? dongName
      ? `${area.name} ${dongName}`
      : area.kind === "gu"
        ? area.label
        : `${regionName} ${area.label}`
    : dongName
      ? `${regionName} ${dongName}`
      : `${regionName} 전체`;
  const displayPlaceName = mobile ? mobilePlaceName : placeName;
  const topCode = area?.kind === "gu" ? area.parent : (area?.code ?? null);
  const activeDrillCode = drilledCode;
  const city = areas.find((o) => o.code === activeDrillCode && o.children.length);
  const areaDongs = useMemo(() => {
    if (!drilledDongArea || !activeDongs) return [];
    return activeDongs.features
      .filter((f) => f.properties.code.slice(0, 5) === drilledDongArea.code)
      .sort((a, b) => a.properties.name.localeCompare(b.properties.name, "ko"));
  }, [drilledDongArea, activeDongs]);

  const preview = (code: string | null) =>
    mobile
      ? {}
      : {
          onPointerEnter: () => onAreaPreview(code),
          onPointerLeave: () => onAreaPreview(null),
          onFocus: () => onAreaPreview(code),
          onBlur: () => onAreaPreview(null),
        };

  const previewDong = (code: string | null) =>
    mobile || !onDongPreview
      ? {}
      : {
          onPointerEnter: () => onDongPreview(code),
          onPointerLeave: () => onDongPreview(null),
          onFocus: () => onDongPreview(code),
          onBlur: () => onDongPreview(null),
        };

  const pickArea = (code: string | null, keepOpen = false) => {
    if (!keepOpen) setOpen(null);
    onAreaChange(code);
  };

  const pickDongInSheet = (code: string | null) => {
    setOpen(null);
    onDongPreview?.(null);
    onDongChange?.(code);
  };

  const categoryName = categoryError
    ? "업종 불러오기 실패"
    : (categories.find((c) => c.id === category)?.name ?? "전체 업종");

  const { mainVisible, otherVisible } = useMemo(() => {
    const sortByCount = (list: DisplayCategory[]) =>
      categoryCounts
        ? [...list].sort((a, b) => (categoryCounts.get(b.id) ?? 0) - (categoryCounts.get(a.id) ?? 0))
        : list;
    return {
      mainVisible: sortByCount(categories.filter((c) => !c.excludeFromRank)),
      otherVisible: sortByCount(categories.filter((c) => !!c.excludeFromRank)),
    };
  }, [categories, categoryCounts]);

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
    setDongQuery(mobile ? "" : feature.properties.name);
    setOpen(null);
    onSelectDong?.(feature);
    dongInputRef.current?.blur();
  };

  const categoryRows = (
    <>
      <CategoryRow
        selected={!category}
        name="전체 업종"
        onSelect={() => {
          setOpen(null);
          onCategoryChange("");
        }}
      />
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
    </>
  );

  const regionGrid = (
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
              setDrilledDongArea(null);
              onRegionChange(r.id);
            }}
          >
            {r.name}
          </button>
        ))}
      </div>
      <div className={styles["dn-region-gu"]}>
        <div className={styles["dn-region-head"]}>
          {drilledDongArea ? (
            <>
              <button
                type="button"
                className={styles["dn-region-back"]}
                onClick={() => {
                  onDongPreview?.(null);
                  setDrilledDongArea(null);
                }}
              >
                <ChevronLeft width={13} height={13} aria-hidden="true" />
                {city ? city.name : regionName}
              </button>
              <span>{drilledDongArea.name}</span>
            </>
          ) : city ? (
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
        <div
          key={`${regionId}:${activeDrillCode ?? ""}:${drilledDongArea?.code ?? ""}`}
          className={`${styles["dn-region-cells"]} dn-scroll`}
        >
          {drilledDongArea ? (
            <>
              <button
                type="button"
                aria-pressed={area?.code === drilledDongArea.code && !dongCode}
                {...preview(drilledDongArea.code)}
                onClick={() => pickDongInSheet(null)}
              >
                {drilledDongArea.name} 전체
              </button>
              {!activeDongs ? (
                <p className="dn-menu-note" role="status" style={{ gridColumn: "1 / -1" }}>
                  행정동 목록을 불러오는 중…
                </p>
              ) : (
                areaDongs.map((f) => (
                  <button
                    type="button"
                    key={f.properties.code}
                    aria-pressed={f.properties.code === dongCode}
                    title={f.properties.fullName}
                    {...previewDong(f.properties.code)}
                    onClick={() => pickDongInSheet(f.properties.code)}
                  >
                    {f.properties.name}
                  </button>
                ))
              )}
            </>
          ) : city ? (
            <>
              <button
                type="button"
                aria-pressed={area?.code === city.code && !dongCode}
                {...preview(city.code)}
                onClick={() => pickArea(city.code)}
              >
                {city.name} 전체
              </button>
              {city.children.map((o) => (
                <button
                  type="button"
                  key={o.code}
                  className={onDongChange ? styles["is-group"] : undefined}
                  aria-pressed={o.code === area?.code}
                  title={o.label}
                  {...preview(o.code)}
                  onClick={() => {
                    if (onDongChange) {
                      setDrilledDongArea({ code: o.code, name: o.name });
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
          ) : (
            <>
              <button type="button" aria-pressed={!area && !dongCode} onClick={() => pickArea(null)}>
                전체
              </button>
              {areas.map((o) => (
                <button
                  type="button"
                  key={o.code}
                  className={o.children.length || onDongChange ? styles["is-group"] : undefined}
                  aria-pressed={o.code === topCode}
                  title={o.label}
                  {...preview(o.code)}
                  onClick={() => {
                    if (o.children.length) {
                      setDrilledCode(o.code);
                      pickArea(o.code, true);
                    } else if (onDongChange) {
                      setDrilledDongArea({ code: o.code, name: o.name });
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
          {drilledDongArea
            ? "지도에서 행정동을 눌러도 바로 선택됩니다"
            : "지도에서 시군구·시도를 눌러도 바로 선택됩니다"}
        </p>
      </div>
    </div>
  );

  const mobileDongSearch = mobile && open === "dong";

  const dongInput = (
    <input
      ref={dongInputRef}
      type="search"
      role="combobox"
      aria-autocomplete="list"
      className={styles["sb-in"]}
      placeholder={mobile ? "행정동 이름 검색" : "동 검색"}
      aria-label="행정동 이름으로 지도 이동"
      aria-expanded={open === "dong" && !!trimmedDong}
      aria-controls={open === "dong" && trimmedDong ? dongListId : undefined}
      value={dongQuery}
      onFocus={() => setOpen("dong")}
      onChange={(e) => {
        setDongQuery(e.target.value);
        setOpen("dong");
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (mobile) setDongQuery("");
          setOpen(null);
          dongInputRef.current?.blur();
        } else if (e.key === "Enter" && dongMatches[0]) {
          e.preventDefault();
          pickDongResult(dongMatches[0]);
        }
      }}
    />
  );

  const brandAndFilters = (
    <>
      <span className={styles["sb-brand"]} title="On동네">
        <BrandLogo className={styles["sb-logo"]} />
      </span>
      <button
        type="button"
        className={`${styles["sb-seg"]} ${styles["sb-seg-region"]}`}
        aria-haspopup="dialog"
        aria-expanded={open === "region"}
        aria-controls={open === "region" ? sheetId : undefined}
        aria-label={`재생 지역: ${placeName}`}
        disabled={!regions.length}
        onClick={() => toggle("region")}
      >
        <span>{displayPlaceName}</span>
        <ChevronDown className={styles["sb-ico"]} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={`${styles["sb-seg"]} ${styles["sb-seg-cat"]}${category ? ` ${styles["is-filtered"]}` : ""}`}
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
    </>
  );

  return (
    <div className={styles["sb-wrap"]} data-open={open ? "true" : undefined} ref={root}>
      <div
        className={styles["dn-searchbar"]}
        data-search-mode={mobileDongSearch ? "true" : undefined}
        role="group"
        aria-label="지역, 업종, 동 검색"
      >
        {mobile ? (
          <>
            <div
              className={`${styles["sb-mobile-layer"]} ${styles["sb-mobile-normal"]}`}
              aria-hidden={mobileDongSearch || undefined}
              inert={mobileDongSearch || undefined}
            >
              {brandAndFilters}
              <button
                type="button"
                className={styles["sb-search-btn"]}
                aria-label="동 검색"
                onClick={() => setOpen("dong")}
              >
                <Search aria-hidden="true" />
              </button>
            </div>
            <div
              className={`${styles["sb-mobile-layer"]} ${styles["sb-mobile-search"]}`}
              aria-hidden={!mobileDongSearch || undefined}
              inert={!mobileDongSearch || undefined}
            >
              <button
                type="button"
                className={styles["sb-search-back"]}
                aria-label="동 검색 닫기"
                onClick={() => {
                  setDongQuery("");
                  setOpen(null);
                  dongInputRef.current?.blur();
                }}
              >
                <ArrowLeft aria-hidden="true" />
              </button>
              <div className={styles["sb-in-wrap"]}>{dongInput}</div>
              {dongQuery && (
                <button
                  type="button"
                  className={styles["sb-search-clear"]}
                  aria-label="검색어 지우기"
                  onClick={() => {
                    setDongQuery("");
                    dongInputRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            {brandAndFilters}
            <div className={styles["sb-in-wrap"]}>{dongInput}</div>
          </>
        )}
      </div>

      {open === "dong" && trimmedDong && (
        <div
          id={dongListId}
          className={`${styles["sb-pop"]} ${styles["is-right"]} dn-menu ${styles["sb-dong-menu"]}`}
          role="listbox"
          aria-label="행정동 검색 결과"
        >
          {!activeDongs ? (
            <p
              className="dn-menu-note"
              role="status"
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              <span className="dn-spin" aria-hidden="true" />
              <span>행정동 목록을 불러오는 중…</span>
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
                <small>
                  {feature.properties.fullName.replace(` ${feature.properties.name}`, "")}
                </small>
              </button>
            ))
          ) : (
            <EmptyState
              menu
              icon={Search}
              title={`‘${trimmedDong}’과 맞는 동이 없습니다`}
              description="다른 시도나 시군구에 있는 동인지 확인해 보세요."
              actionLabel="재생 지역 바꾸기"
              actionVariant="ghost"
              onAction={() => {
                setDongQuery("");
                toggle("region");
              }}
            />
          )}
        </div>
      )}

      {open === "region" && !mobile && (
        <div
          id={sheetId}
          className={`${styles["sb-pop"]} ${styles["dn-region"]} dn-raised`}
          role="dialog"
          aria-label="재생 지역"
        >
          {regionGrid}
        </div>
      )}

      {open === "region" && mobile && (
        <BottomSheet
          id={sheetId}
          title="재생 지역"
          flush
          historyDepth={(drilledCode ? 1 : 0) + (drilledDongArea ? 1 : 0)}
          onHistoryBack={
            drilledDongArea
              ? () => {
                  onDongPreview?.(null);
                  setDrilledDongArea(null);
                }
              : drilledCode
                ? () => setDrilledCode(null)
                : undefined
          }
          onClose={() => setOpen(null)}
        >
          <div className={styles["sb-mobile-region"]}>{regionGrid}</div>
        </BottomSheet>
      )}

      {open === "category" && !mobile && (
        <div
          id={sheetId}
          className={`${styles["sb-pop"]} ${styles["sb-cat-menu"]} dn-menu`}
          role="dialog"
          aria-label="업종"
        >
          <div className={`${styles["sb-cat-rows"]} dn-scroll`} role="listbox" aria-label="업종 목록">
            {categoryRows}
          </div>
        </div>
      )}

      {open === "category" && mobile && (
        <BottomSheet id={sheetId} title="업종" onClose={() => setOpen(null)}>
          <div className={styles["sb-mobile-cat"]}>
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
