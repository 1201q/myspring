import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronLeft, Search, X } from "lucide-react";
import { EmptyState } from "./States";
import type { AreaOption, SigunguProperties } from "../data/sigungu";
import type { DisplayCategory } from "../data/displayCategories";
import { businessCategoryDisplay, shortBusinessAddress, type Business } from "../data/business";
import { useBusinessSearch } from "../features/business/useBusinessSearch";
import type { SearchBoundary } from "../data/business";
import {
  getCachedPlaceSearchIndex,
  loadPlaceSearchIndex,
  PLACE_KIND_LABEL,
  searchPlaces,
  type BBox,
  type PlaceSearchIndex,
  type PlaceSearchItem,
} from "../data/placeSearch";
import type { DongBoundaries } from "../features/dong/dongStatistics";
import { loadDongBoundaries } from "../data/dongBoundaries";
import { formatCount } from "../lib/format";
import { splitHighlightSegments } from "../lib/highlightMatch";
import { slidingIndicator } from "../lib/slidingIndicator";
import { isComposingKey, useDismiss } from "../lib/useDismiss";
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
  /** 전국 지역·시군구·행정동 검색 결과 선택 시 지도를 해당 위치로 이동. */
  onSelectPlace?: (place: PlaceSearchItem) => void;
  /** 가게 검색 '현재 지역만' 토글에 표시할 지역명과 bbox. */
  searchScopeLabel?: string;
  searchScopeBbox?: BBox | null;
  searchBoundary?: SearchBoundary | null;
  /** 가게 검색 거리 정렬용 현재 지도 중심 [lng, lat]. */
  getMapCenter?: () => [number, number] | null;
  /** 가게 검색 결과 선택 시 지도를 해당 사업장으로 이동. */
  onSelectBusiness?: (business: Business) => void;
};
type Open = "region" | "category" | "search" | null;
type SearchTab = "all" | "place" | "business";
type SearchOption =
  | { kind: "place"; item: PlaceSearchItem }
  | { kind: "business"; item: Business };

const CHOSEONG_ONLY_RE = /^[ㄱ-ㅎ\s]+$/;
const ALL_TAB_PLACE_LIMIT = 5;
const ALL_TAB_BIZ_LIMIT = 6;
const PLACE_TAB_LIMIT = 50;

/** 위 줄 SearchBar: 브랜드 · 지역(시도/시군구/일반구) · 업종 · 전국 지역/동/가게 통합 검색. */
function FilterCapsule({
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
  onSelectPlace,
  searchScopeLabel,
  searchScopeBbox,
  searchBoundary,
  getMapCenter,
  onSelectBusiness,
}: Props) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState<Open>(null);
  const [searchTab, setSearchTab] = useState<SearchTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [scopeOnly, setScopeOnly] = useState(true);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [placeIndex, setPlaceIndex] = useState<PlaceSearchIndex | null>(() =>
    getCachedPlaceSearchIndex(),
  );
  const [placeIndexError, setPlaceIndexError] = useState<string | null>(null);
  const [placeIndexRetry, setPlaceIndexRetry] = useState(0);
  const [drilledCode, setDrilledCode] = useState<string | null>(null);
  const [drilledDongArea, setDrilledDongArea] = useState<{ code: string; name: string } | null>(
    null,
  );
  const [dongCache, setDongCache] = useState<Record<string, DongBoundaries>>({});
  const root = useRef<HTMLDivElement>(null);
  const sheetId = useId();
  const searchListId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchListRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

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

  // 지연 로드: 시군구→행정동 드릴다운 시 행정동 경계가 없으면 불러옵니다.
  const activeDongs = dongBoundaries ?? dongCache[regionId] ?? null;
  useEffect(() => {
    if (!drilledDongArea) return;
    if (activeDongs || !regionId) return;
    const controller = new AbortController();
    loadDongBoundaries(regionId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setDongCache((prev) => ({ ...prev, [regionId]: loaded }));
      })
      .catch(() => {
        /* 네트워크 오류 시 빈 목록 유지 */
      });
    return () => controller.abort();
  }, [drilledDongArea, activeDongs, regionId]);

  // 지연 로드: 검색창을 열거나 검색어를 입력할 때 전국 시도·시군구·행정동 인덱스를 한 번만 불러옵니다.
  useEffect(() => {
    if (open !== "search" && !searchQuery.trim()) return;
    if (placeIndex || placeIndexError) return;
    let cancelled = false;
    loadPlaceSearchIndex()
      .then((loaded) => {
        if (!cancelled) {
          setPlaceIndex(loaded);
          setPlaceIndexError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPlaceIndexError(
            err instanceof Error ? err.message : "검색 인덱스를 불러오지 못했습니다.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, searchQuery, placeIndex, placeIndexError, placeIndexRetry]);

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
    if (open === "search") {
      searchInputRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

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

  const trimmedQuery = searchQuery.trim();
  const compactQueryLen = trimmedQuery.replace(/\s+/g, "").length;
  const canSearchBusiness =
    Boolean(onSelectBusiness) && compactQueryLen >= 2 && !CHOSEONG_ONLY_RE.test(trimmedQuery);

  const missingBoundary = scopeOnly && (!searchBoundary || !searchScopeBbox);
  const bizSearch = useBusinessSearch({
    enabled: open === "search" && canSearchBusiness && !missingBoundary && searchTab !== "place",
    boundary: scopeOnly ? searchBoundary : null,
    query: trimmedQuery,
    includeClosed,
    bbox: scopeOnly ? (searchScopeBbox ?? null) : null,
    getMapCenter,
  });

  const { hasMore: bizHasMore, capped: bizCapped, loadMore: loadMoreBiz } = bizSearch;
  useEffect(() => {
    if (
      open !== "search" ||
      searchTab !== "business" ||
      !canSearchBusiness ||
      !loadMoreBiz ||
      !bizHasMore ||
      bizCapped
    )
      return;
    const rootEl = searchListRef.current;
    const sentinel = loadMoreSentinelRef.current;
    if (!rootEl || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMoreBiz();
        }
      },
      { root: rootEl, rootMargin: "80px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [open, searchTab, canSearchBusiness, bizHasMore, bizCapped, loadMoreBiz, bizSearch.items.length]);

  const allPlaceMatches = useMemo(() => {
    if (!trimmedQuery || !placeIndex) return [];
    return searchPlaces(placeIndex, trimmedQuery, {
      currentRegionId: regionId,
      limit: PLACE_TAB_LIMIT,
    });
  }, [trimmedQuery, placeIndex, regionId]);

  const effectiveTab: SearchTab = onSelectBusiness ? searchTab : "place";
  const visiblePlaces = useMemo(() => {
    if (effectiveTab === "business") return [];
    if (effectiveTab === "all") return allPlaceMatches.slice(0, ALL_TAB_PLACE_LIMIT);
    return allPlaceMatches;
  }, [effectiveTab, allPlaceMatches]);

  const visibleBusinesses = useMemo(() => {
    if (!canSearchBusiness || effectiveTab === "place") return [];
    if (effectiveTab === "all") return bizSearch.items.slice(0, ALL_TAB_BIZ_LIMIT);
    return bizSearch.items;
  }, [canSearchBusiness, effectiveTab, bizSearch.items]);

  const hasMorePlacesInAll =
    effectiveTab === "all" && allPlaceMatches.length > ALL_TAB_PLACE_LIMIT;
  const hasMoreBusinessesInAll =
    effectiveTab === "all" && (bizSearch.items.length > ALL_TAB_BIZ_LIMIT || bizSearch.hasMore);

  const switchSearchTab = (next: SearchTab) => {
    setSearchTab(next);
    setActiveIndex(0);
    if (searchListRef.current) searchListRef.current.scrollTop = 0;
  };

  const combinedOptions = useMemo<SearchOption[]>(() => {
    const out: SearchOption[] = visiblePlaces.map((item) => ({ kind: "place", item }));
    for (const item of visibleBusinesses) out.push({ kind: "business", item });
    return out;
  }, [visiblePlaces, visibleBusinesses]);

  const clampedActiveIndex =
    combinedOptions.length > 0 ? Math.min(activeIndex, combinedOptions.length - 1) : -1;

  useEffect(() => {
    if (open !== "search" || clampedActiveIndex < 0) return;
    const activeEl = searchListRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${clampedActiveIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [open, clampedActiveIndex]);

  const pickPlaceResult = (place: PlaceSearchItem) => {
    setSearchQuery("");
    setSearchTab("all");
    setActiveIndex(0);
    setOpen(null);
    onSelectPlace?.(place);
    searchInputRef.current?.blur();
  };

  const pickBusinessResult = (business: Business) => {
    setSearchQuery("");
    setSearchTab("all");
    setActiveIndex(0);
    setOpen(null);
    onSelectBusiness?.(business);
    searchInputRef.current?.blur();
  };

  const pickSearchOption = (option: SearchOption) => {
    if (option.kind === "place") pickPlaceResult(option.item);
    else pickBusinessResult(option.item);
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

  const searchMode = open === "search";
  const activeOptionId =
    open === "search" && trimmedQuery && clampedActiveIndex >= 0
      ? `${searchListId}-opt-${clampedActiveIndex}`
      : undefined;

  const searchInput = (
    <input
      ref={searchInputRef}
      type="search"
      role="combobox"
      aria-autocomplete="list"
      className={styles["sb-in"]}
      placeholder="지역 · 동 · 상호명 검색"
      aria-label="전국 지역, 행정동, 상호명 검색"
      aria-expanded={open === "search" && !!trimmedQuery}
      aria-controls={open === "search" && trimmedQuery ? searchListId : undefined}
      aria-activedescendant={activeOptionId}
      value={searchQuery}
      onFocus={() => setOpen("search")}
      onChange={(e) => {
        setSearchQuery(e.target.value);
        setActiveIndex(0);
        setOpen("search");
      }}
      onKeyDown={(e) => {
        if (isComposingKey(e.nativeEvent)) return;
        if (e.key === "Escape") {
          setSearchQuery("");
          setSearchTab("all");
          setActiveIndex(0);
          setOpen(null);
          searchInputRef.current?.blur();
        } else if (e.key === "ArrowDown" && combinedOptions.length > 0) {
          e.preventDefault();
          setOpen("search");
          setActiveIndex((prev) => (prev + 1) % combinedOptions.length);
        } else if (e.key === "ArrowUp" && combinedOptions.length > 0) {
          e.preventDefault();
          setOpen("search");
          setActiveIndex((prev) => (prev - 1 + combinedOptions.length) % combinedOptions.length);
        } else if (e.key === "Enter" && combinedOptions.length > 0) {
          e.preventDefault();
          const target = combinedOptions[clampedActiveIndex] ?? combinedOptions[0];
          if (target) pickSearchOption(target);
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
        data-search-mode={searchMode ? "true" : undefined}
        role="group"
        aria-label="지역, 업종, 전국 지역·동·가게 검색"
      >
        <div
          className={`${styles["sb-layer"]} ${styles["sb-layer-normal"]}`}
          aria-hidden={searchMode || undefined}
          inert={searchMode || undefined}
        >
          {brandAndFilters}
          {mobile ? (
            <button
              type="button"
              className={styles["sb-search-btn"]}
              aria-label="지역·동·가게 검색"
              onClick={() => setOpen("search")}
            >
              <Search aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className={styles["sb-search-trigger"]}
              aria-label="지역·동·상호명 검색"
              onClick={() => setOpen("search")}
            >
              <span>지역 · 상호명 검색</span>
            </button>
          )}
        </div>
        <div
          className={`${styles["sb-layer"]} ${styles["sb-layer-search"]}`}
          aria-hidden={!searchMode || undefined}
          inert={!searchMode || undefined}
        >
          <button
            type="button"
            className={styles["sb-search-back"]}
            aria-label="검색 닫기"
            onClick={() => {
              setSearchQuery("");
              setSearchTab("all");
              setActiveIndex(0);
              setOpen(null);
              searchInputRef.current?.blur();
            }}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <div className={styles["sb-in-wrap"]}>{searchInput}</div>
          {searchQuery && (
            <button
              type="button"
              className={styles["sb-search-clear"]}
              aria-label="검색어 지우기"
              onClick={() => {
                setSearchQuery("");
                setActiveIndex(0);
                searchInputRef.current?.focus({ preventScroll: true });
              }}
            >
              <X aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {open === "search" && trimmedQuery && (
        <div
          id={searchListId}
          className={`${styles["sb-pop"]} dn-menu ${styles["sb-dong-menu"]}`}
          role="listbox"
          aria-label="전국 지역·동·상호명 검색 결과"
        >
          {onSelectBusiness && (
            <div className={styles["sb-search-head"]}>
              <div
                ref={slidingIndicator}
                className={styles["sb-search-tabs"]}
                role="tablist"
                aria-label="검색 분류"
              >
                <button
                  type="button"
                  role="tab"
                  className={styles["sb-search-tab"]}
                  aria-selected={effectiveTab === "all"}
                  onClick={() => switchSearchTab("all")}
                >
                  전체
                </button>
                <button
                  type="button"
                  role="tab"
                  className={styles["sb-search-tab"]}
                  aria-selected={effectiveTab === "place"}
                  onClick={() => switchSearchTab("place")}
                >
                  지역
                </button>
                <button
                  type="button"
                  role="tab"
                  className={styles["sb-search-tab"]}
                  aria-selected={effectiveTab === "business"}
                  onClick={() => switchSearchTab("business")}
                >
                  상호명
                </button>
              </div>
              {effectiveTab !== "place" && (
                <div className={styles["sb-search-filters"]} role="group" aria-label="상호명 검색 필터">
                  <button
                    type="button"
                    role="switch"
                    className={styles["sb-filter-opt"]}
                    aria-checked={scopeOnly}
                    onClick={() => setScopeOnly((v) => !v)}
                  >
                    <span className={styles["sb-filter-box"]} aria-hidden="true">
                      {scopeOnly && <Check width={10} height={10} strokeWidth={2.8} />}
                    </span>
                    <span className={styles["sb-filter-label"]}>
                      {searchScopeLabel ? `${searchScopeLabel}만` : "현재 지역만"}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    className={styles["sb-filter-opt"]}
                    aria-checked={includeClosed}
                    onClick={() => setIncludeClosed((v) => !v)}
                  >
                    <span className={styles["sb-filter-box"]} aria-hidden="true">
                      {includeClosed && <Check width={10} height={10} strokeWidth={2.8} />}
                    </span>
                    <span className={styles["sb-filter-label"]}>폐업 포함</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div ref={searchListRef} className={`${styles["sb-search-rows"]} dn-scroll`}>
            {effectiveTab !== "business" &&
              (placeIndexError ? (
                <EmptyState
                  menu
                  icon={Search}
                  title="지역 검색 목록을 불러오지 못했습니다"
                  description={placeIndexError}
                  actionLabel="다시 시도"
                  actionVariant="ghost"
                  onAction={() => {
                    setPlaceIndexError(null);
                    setPlaceIndexRetry((n) => n + 1);
                  }}
                />
              ) : !placeIndex ? (
                <p
                  className="dn-menu-note"
                  role="status"
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <span className="dn-spin" aria-hidden="true" />
                  <span>전국 지역·동 목록을 불러오는 중…</span>
                </p>
              ) : visiblePlaces.length > 0 ? (
                <>
                  {effectiveTab === "all" && (
                    <div className="dn-menu-sec" role="presentation">
                      <span>지역 · 행정동</span>
                    </div>
                  )}
                  {visiblePlaces.map((place, index) => (
                    <button
                      type="button"
                      id={`${searchListId}-opt-${index}`}
                      data-option-index={index}
                      key={place.id}
                      role="option"
                      aria-selected={index === clampedActiveIndex}
                      className={`dn-menu-item ${styles["sb-place-item"]}${index === clampedActiveIndex ? ` ${styles["is-active"]}` : ""}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => pickPlaceResult(place)}
                    >
                      <span className={`${styles["sb-place-kind"]} ${styles[`kind-${place.kind}`]}`}>
                        {PLACE_KIND_LABEL[place.kind]}
                      </span>
                      <span className={styles["sb-place-name"]}>
                        <HighlightText text={place.name} query={trimmedQuery} />
                      </span>
                      <small className={styles["sb-place-sub"]}>
                        <HighlightText text={place.subLabel} query={trimmedQuery} />
                      </small>
                    </button>
                  ))}
                  {hasMorePlacesInAll && (
                    <button
                      type="button"
                      className={styles["sb-more-btn"]}
                      onClick={() => switchSearchTab("place")}
                    >
                      <span>
                        지역 더 보기 (+
                        {allPlaceMatches.length >= PLACE_TAB_LIMIT
                          ? `${PLACE_TAB_LIMIT - ALL_TAB_PLACE_LIMIT}+`
                          : allPlaceMatches.length - ALL_TAB_PLACE_LIMIT}
                        )
                      </span>
                    </button>
                  )}
                </>
              ) : (
                effectiveTab === "place" && (
                  <EmptyState
                    menu
                    icon={Search}
                    title={`‘${trimmedQuery}’과 맞는 지역·행정동이 없습니다`}
                    description="시·도, 시군구, 행정동 이름이나 초성으로 검색해 보세요."
                  />
                )
              ))}

            {onSelectBusiness &&
              effectiveTab !== "place" &&
              !(
                effectiveTab === "all" &&
                placeIndex &&
                !placeIndexError &&
                allPlaceMatches.length === 0 &&
                canSearchBusiness &&
                !bizSearch.loading &&
                !bizSearch.error &&
                !missingBoundary && !bizSearch.hasMore && bizSearch.items.length === 0
              ) && (
                <>
                  {effectiveTab === "all" && (
                    <div className="dn-menu-sec" role="presentation">
                      <span>
                        상호명{scopeOnly && searchScopeLabel ? ` · ${searchScopeLabel}` : " · 전국"}
                      </span>
                    </div>
                  )}
                  {!canSearchBusiness ? (
                    <p className="dn-menu-note" role="status">
                      상호명은 2글자 이상 입력해 주세요.
                    </p>
                  ) : missingBoundary ? (
                    <p className="dn-menu-note" role="status">지역 경계를 불러온 뒤 검색할 수 있습니다.</p>
                  ) : bizSearch.loading ? (
                    <p
                      className="dn-menu-note"
                      role="status"
                      style={{ display: "flex", alignItems: "center", gap: 6 }}
                    >
                      <span className="dn-spin" aria-hidden="true" />
                      <span>상호명을 찾는 중…</span>
                    </p>
                  ) : bizSearch.error ? (
                    <EmptyState
                      menu
                      icon={Search}
                      title="상호명 검색에 실패했습니다"
                      description={bizSearch.error}
                      actionLabel="다시 시도"
                      actionVariant="ghost"
                      onAction={bizSearch.retry}
                    />
                  ) : visibleBusinesses.length > 0 || bizSearch.hasMore ? (
                    <>
                      {visibleBusinesses.map((biz, idx) => {
                        const optionIndex = visiblePlaces.length + idx;
                        const cat = businessCategoryDisplay(biz);
                        const isClosed = Boolean(biz.closedAt);
                        const fullAddress = biz.roadAddress || biz.lotAddress || "";
                        const address = shortBusinessAddress(biz.roadAddress, biz.lotAddress);
                        return (
                          <button
                            type="button"
                            id={`${searchListId}-opt-${optionIndex}`}
                            data-option-index={optionIndex}
                            key={biz.id}
                            role="option"
                            aria-selected={optionIndex === clampedActiveIndex}
                            title={fullAddress || undefined}
                            className={`dn-menu-item ${styles["sb-biz-item"]}${optionIndex === clampedActiveIndex ? ` ${styles["is-active"]}` : ""}`}
                            onMouseEnter={() => setActiveIndex(optionIndex)}
                            onClick={() => pickBusinessResult(biz)}
                          >
                            <span className={styles["sb-biz-top"]}>
                              <span className={styles["sb-biz-name"]}>
                                <HighlightText text={biz.name} query={trimmedQuery} />
                              </span>
                              {isClosed && <span className={styles["sb-biz-closed"]}>폐업</span>}
                              <span className={styles["sb-biz-cat"]}>{cat.primary}</span>
                            </span>
                            {address && <small className={styles["sb-biz-addr"]}>{address}</small>}
                          </button>
                        );
                      })}
                      {hasMoreBusinessesInAll && (
                        <button
                          type="button"
                          className={styles["sb-more-btn"]}
                          onClick={() => switchSearchTab("business")}
                        >
                          <span>상호명 더 보기</span>
                        </button>
                      )}
                      {effectiveTab === "business" && bizSearch.scanPaused && !bizSearch.capped && loadMoreBiz && (
                        <button type="button" className={styles["sb-more-btn"]}
                          disabled={bizSearch.loadingMore} onClick={loadMoreBiz}>지역 안에서 계속 찾기</button>
                      )}
                      {effectiveTab === "business" && visibleBusinesses.length > 0 && bizSearch.hasMore && !bizSearch.scanPaused && !bizSearch.capped && (
                        <div ref={loadMoreSentinelRef} aria-hidden="true" style={{ height: 1 }} />
                      )}
                      {effectiveTab === "business" && bizSearch.loadingMore && (
                        <p
                          className="dn-menu-note"
                          role="status"
                          style={{ display: "flex", alignItems: "center", gap: 6 }}
                        >
                          <span className="dn-spin" aria-hidden="true" />
                          <span>더 불러오는 중…</span>
                        </p>
                      )}
                      {effectiveTab === "business" && bizSearch.retryMore && (
                        <button className={styles["sb-more-btn"]} type="button" onClick={bizSearch.retryMore}>
                          추가 검색 실패 · 다시 시도
                        </button>
                      )}
                      {effectiveTab === "business" && !bizSearch.loadingMore && bizSearch.capped && (
                        <p className="dn-menu-note">
                          결과가 많습니다. 지역 필터나 검색어를 더 입력해 보세요.
                        </p>
                      )}
                    </>
                  ) : effectiveTab === "business" ? (
                    <EmptyState
                      menu
                      icon={Search}
                      title={`‘${trimmedQuery}’과 맞는 상호명이 없습니다`}
                      description={
                        scopeOnly && searchScopeLabel
                          ? `${searchScopeLabel} 밖의 결과라면 ‘${searchScopeLabel}만’ 필터를 꺼 보세요.`
                          : "다른 상호명이나 ‘폐업 포함’ 필터를 확인해 보세요."
                      }
                      actionLabel={scopeOnly ? "전국에서 찾기" : undefined}
                      actionVariant="ghost"
                      onAction={scopeOnly ? () => setScopeOnly(false) : undefined}
                    />
                  ) : (
                    visiblePlaces.length > 0 && (
                      <p className="dn-menu-note">
                        {scopeOnly && searchScopeLabel
                          ? `${searchScopeLabel}에 일치하는 상호명이 없습니다.`
                          : "일치하는 상호명이 없습니다."}
                      </p>
                    )
                  )}
                </>
              )}

            {effectiveTab === "all" &&
              placeIndex &&
              !placeIndexError &&
              allPlaceMatches.length === 0 &&
              canSearchBusiness &&
              !bizSearch.loading &&
              !bizSearch.error &&
              !missingBoundary && !bizSearch.hasMore && bizSearch.items.length === 0 && (
                <EmptyState
                  menu
                  icon={Search}
                  title={`‘${trimmedQuery}’과 맞는 결과가 없습니다`}
                  description={
                    scopeOnly && searchScopeLabel
                      ? `${searchScopeLabel} 밖의 가게라면 ‘${searchScopeLabel}만’ 필터를 꺼 보세요.`
                      : "시·도, 시군구, 행정동이나 2글자 이상 상호명으로 검색해 보세요."
                  }
                  actionLabel={scopeOnly && onSelectBusiness ? "전국에서 찾기" : undefined}
                  actionVariant="ghost"
                  onAction={scopeOnly && onSelectBusiness ? () => setScopeOnly(false) : undefined}
                />
              )}
          </div>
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

function HighlightText({ text, query }: { text: string; query: string }) {
  const segments = splitHighlightSegments(text, query);
  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <mark key={i} className={styles["sb-mark"]}>
            {seg.text}
          </mark>
        ) : (
          seg.text
        ),
      )}
    </>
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

export default memo(FilterCapsule);
