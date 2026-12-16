import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, MapPin, Search, Store } from "lucide-react";
import type { AreaOption, SigunguProperties } from "../data/sigungu";
import styles from "./FilterCapsule.module.css";
import { formatCount } from "../lib/format";
import { useDismiss } from "../lib/useDismiss";
import { stackMapPanel } from "./mapPanelStack";

type Option = { id: string; name: string };
export type SubCategoryOption = { id: string; parentId: string; name: string };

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
  categories: Option[];
  category: string;
  onCategoryChange: (id: string) => void;
  subCategories?: SubCategoryOption[];
  subCategory?: string;
  onSubCategoryChange?: (id: string) => void;
  /** 현재 재생 기간의 업종 id별 개업 건수. */
  categoryCounts: Map<string, number> | null;
  categoryError: string;
  onRetryCategories: () => void;
};
type Open = "region" | "category" | null;

const LOGO = (
  <svg className={styles["fc-logo"]} viewBox="0 0 18 18" aria-hidden="true">
    <circle className={styles["a"]} cx="6.5" cy="9" r="4.5" />
    <circle className={styles["b"]} cx="11.5" cy="9" r="4.5" />
  </svg>
);

/** 왼쪽 위 캡슐: 로고 · 지역 · 업종. 각각 아래에 글래스 시트를 엽니다. */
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
  subCategories = [],
  subCategory = "",
  onSubCategoryChange,
  categoryCounts,
  categoryError,
  onRetryCategories,
}: Props) {
  const [open, setOpen] = useState<Open>(null);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const sheetId = useId();

  useLayoutEffect(() => {
    if (open) return stackMapPanel(root.current);
  }, [open]);

  useDismiss(root, () => setOpen(null), { active: !!open });

  useEffect(() => {
    if (open !== "region") onAreaPreview(null);
  }, [open, onAreaPreview]);

  // 시트가 열리면 지금 고른 항목으로 포커스를 옮깁니다.
  useEffect(() => {
    if (!open) return;
    const el = root.current?.querySelector<HTMLElement>(
      open === "region"
        ? `.${styles["fc-chip"]}[aria-pressed=true]`
        : `.${styles["fc-search"]} input`,
    );
    el?.focus();
  }, [open]);

  const toggle = (next: Open) => {
    setQuery("");
    setOpen((value) => (value === next ? null : next));
  };
  const placeName = area ? `${regionName} · ${area.label}` : regionName;
  // 시군구 줄의 최상위 선택: 일반구를 골랐으면 그 시가 선택됩니다.
  const topCode = area?.kind === "gu" ? area.parent : (area?.code ?? null);
  const city = areas.find((o) => o.code === topCode && o.children.length);
  // 시군구 칩을 가리키면 지도에 윤곽을 그리고, 벗어나면 지웁니다.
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

  const selectedParent = categories.find((c) => c.id === category);
  const activeSubCategories = useMemo(
    () => (category ? subCategories.filter((s) => s.parentId === category) : []),
    [category, subCategories],
  );
  const selectedSub = activeSubCategories.find((s) => s.id === subCategory);
  const categoryName = categoryError
    ? "업종 불러오기 실패"
    : selectedParent
      ? selectedSub
        ? `${selectedParent.name} · ${selectedSub.name}`
        : selectedParent.name
      : "전체 업종";

  const trimmedQuery = query.trim();
  const visible = useMemo(() => {
    const list = trimmedQuery
      ? categories.filter((c) => c.name.includes(trimmedQuery))
      : categories;
    return categoryCounts
      ? [...list].sort((a, b) => (categoryCounts.get(b.id) ?? 0) - (categoryCounts.get(a.id) ?? 0))
      : list;
  }, [categories, categoryCounts, trimmedQuery]);

  const matchedSubs = useMemo(() => {
    if (!trimmedQuery) return [];
    return subCategories.filter((s) => s.name.includes(trimmedQuery));
  }, [subCategories, trimmedQuery]);

  const parentNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  return (
    <div className={styles["fc"]} ref={root}>
      <div className={`${styles["fc-capsule"]} dn-glass`} role="group" aria-label="지역과 업종">
        <span className={styles["fc-brand"]}>
          {LOGO}
          <span className={styles["fc-brand-name"]}>동네의 기록</span>
        </span>
        <span className={styles["fc-div"]} aria-hidden="true" />
        <button
          type="button"
          className={styles["fc-seg"]}
          aria-haspopup="dialog"
          aria-expanded={open === "region"}
          aria-controls={open === "region" ? sheetId : undefined}
          aria-label={`재생 지역: ${placeName}`}
          disabled={!regions.length}
          onClick={() => toggle("region")}
        >
          <MapPin className={styles["fc-ico"]} aria-hidden="true" />
          <span>{placeName}</span>
          <ChevronDown className={styles["fc-chev"]} aria-hidden="true" />
        </button>
        <span className={styles["fc-div"]} aria-hidden="true" />
        <button
          type="button"
          className={styles["fc-seg"]}
          aria-haspopup="dialog"
          aria-expanded={open === "category"}
          aria-controls={open === "category" ? sheetId : undefined}
          aria-label={`업종: ${categoryName}`}
          disabled={!categories.length && !categoryError}
          onClick={() => (categoryError ? onRetryCategories() : toggle("category"))}
        >
          <Store className={styles["fc-ico"]} aria-hidden="true" />
          <span className={categoryError ? styles["fc-error"] : undefined}>
            {categories.length || categoryError ? categoryName : "업종 불러오는 중"}
          </span>
          <ChevronDown className={styles["fc-chev"]} aria-hidden="true" />
        </button>
      </div>

      {open === "region" && (
        <div
          id={sheetId}
          className={`${styles["fc-sheet"]} dn-glass-strong`}
          role="dialog"
          aria-label="재생 지역"
        >
          <div className={styles["fc-sheet-head"]}>
            <h2>재생 지역</h2>
            <small>다른 시도는 지도에서 눌러도 바뀝니다</small>
          </div>
          <div className="dn-scroll">
            <div className={styles["fc-chips"]}>
              {regions.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  className={styles["fc-chip"]}
                  aria-pressed={r.id === regionId}
                  // 지역을 바꾼 뒤에도 열어 두어 이어서 시군구를 고를 수 있게 합니다.
                  onClick={() => onRegionChange(r.id)}
                >
                  {r.name}
                </button>
              ))}
            </div>
            {areas.length > 1 && (
              <div className={styles["fc-tier"]}>
                <h3>{regionName} 안에서</h3>
                <div className={styles["fc-chips"]}>
                  <button
                    type="button"
                    className={styles["fc-chip"]}
                    aria-pressed={!area}
                    onClick={() => pickArea(null)}
                  >
                    전체
                  </button>
                  {areas.map((o) => (
                    <button
                      type="button"
                      key={o.code}
                      className={styles["fc-chip"]}
                      aria-pressed={o.code === topCode}
                      title={o.label}
                      {...preview(o.code)}
                      // 일반구가 있는 시는 시트를 열어 둔 채 구를 보여 줍니다.
                      onClick={() => pickArea(o.code, o.children.length > 0)}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {city && (
              <div className={styles["fc-tier"]}>
                <h3>{city.name} 안에서</h3>
                <div className={styles["fc-chips"]}>
                  <button
                    type="button"
                    className={styles["fc-chip"]}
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
                      className={styles["fc-chip"]}
                      aria-pressed={o.code === area?.code}
                      title={o.label}
                      {...preview(o.code)}
                      onClick={() => pickArea(o.code)}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {open === "category" && (
        <div
          id={sheetId}
          className={`${styles["fc-sheet"]} dn-glass-strong`}
          role="dialog"
          aria-label="업종"
        >
          <div className={styles["fc-sheet-head"]}>
            <h2>업종</h2>
            {categoryCounts && <small>이 기간 개업 수</small>}
          </div>
          <label className={styles["fc-search"]}>
            <Search className={styles["fc-ico"]} aria-hidden="true" />
            <input
              type="search"
              placeholder="업종·세부 업태 찾기 (예: 카페, 치킨)"
              aria-label="업종 찾기"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <ul className={`${styles["fc-rows"]} dn-scroll`} role="listbox" aria-label="업종 목록">
            {!trimmedQuery && (
              <Row
                selected={!category}
                name="전체 업종"
                onSelect={() => {
                  setOpen(null);
                  onCategoryChange("");
                }}
              />
            )}
            {visible.map((c) => {
              const hasSubs =
                !!onSubCategoryChange && subCategories.some((s) => s.parentId === c.id);
              return (
                <Row
                  key={c.id}
                  selected={c.id === category && !subCategory}
                  name={c.name}
                  count={categoryCounts?.get(c.id)}
                  onSelect={() => {
                    onCategoryChange(c.id);
                    if (!hasSubs) setOpen(null);
                  }}
                />
              );
            })}
            {matchedSubs.map((s) => (
              <Row
                key={s.id}
                selected={s.id === subCategory}
                name={`${parentNameById.get(s.parentId) ?? ""} · ${s.name}`}
                count={categoryCounts?.get(s.id)}
                onSelect={() => {
                  onCategoryChange(s.parentId);
                  onSubCategoryChange?.(s.id);
                  setOpen(null);
                }}
              />
            ))}
            {!visible.length && !matchedSubs.length && (
              <li className={styles["fc-empty"]}>'{query}'에 맞는 업종이 없습니다.</li>
            )}
          </ul>
          {!trimmedQuery && selectedParent && activeSubCategories.length > 0 && onSubCategoryChange && (
            <div className={styles["fc-tier"]}>
              <h3>{selectedParent.name} 세부 업태</h3>
              <div className={styles["fc-chips"]} style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                <button
                  type="button"
                  className={styles["fc-chip"]}
                  aria-pressed={!subCategory}
                  onClick={() => {
                    onSubCategoryChange("");
                    setOpen(null);
                  }}
                >
                  전체
                </button>
                {activeSubCategories.map((sub) => (
                  <button
                    type="button"
                    key={sub.id}
                    className={styles["fc-chip"]}
                    aria-pressed={sub.id === subCategory}
                    title={sub.name}
                    onClick={() => {
                      onSubCategoryChange(sub.id);
                      setOpen(null);
                    }}
                  >
                    {sub.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({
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
    <li
      className={styles["fc-row"]}
      role="option"
      aria-selected={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <Check className={styles["fc-check"]} aria-hidden="true" />
      <span className={styles["fc-row-name"]}>{name}</span>
      {count !== undefined && (
        <span className={`${styles["fc-row-n"]} dn-num`}>{formatCount(count)}</span>
      )}
    </li>
  );
}
