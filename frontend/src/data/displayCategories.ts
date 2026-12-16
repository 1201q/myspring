export type DisplayCategorySection = "food" | "life" | "other";

export type DisplayCategory = {
  id: string;
  name: string;
  section: DisplayCategorySection;
  /** Mutually exclusive leaf IDs from PermitSubCategoryCatalog (sum = all 30 leaves). */
  leafIds: readonly string[];
  /** Search aliases (e.g. "다방", "제과점", "헬스"). */
  keywords?: readonly string[];
  /** Excluded from BizRank ordering, while still included in overall totals and selectable as filter. */
  excludeFromRank?: boolean;
};

/**
 * Consumer-oriented display groups spanning across raw permit categories
 * (e.g., 카페·디저트 combines 휴게음식점 커피숍·과자점·아이스크림·다방 + 일반음식점 까페 + 제과점영업).
 * Every one of the 30 backend leaf categories belongs to exactly one display group.
 */
export const DISPLAY_CATEGORIES: readonly DisplayCategory[] = [
  {
    id: "korean",
    name: "한식·구이",
    section: "food",
    leafIds: ["general_restaurants_korean"],
    keywords: ["한식", "고기", "숯불구이", "냉면", "국밥"],
  },
  {
    id: "cafe_dessert",
    name: "카페·디저트",
    section: "food",
    leafIds: [
      "rest_cafes_coffee",
      "rest_cafes_dessert",
      "rest_cafes_dabang",
      "general_restaurants_cafe",
      "bakeries",
    ],
    keywords: [
      "커피",
      "커피숍",
      "까페",
      "다방",
      "제과",
      "제과점",
      "과자점",
      "아이스크림",
      "빵집",
      "베이커리",
      "찻집",
    ],
  },
  {
    id: "chicken_hof",
    name: "치킨·호프",
    section: "food",
    leafIds: ["general_restaurants_chicken_hof"],
    keywords: ["치킨", "통닭", "호프", "맥주"],
  },
  {
    id: "pub",
    name: "주점",
    section: "food",
    leafIds: ["general_restaurants_pub"],
    keywords: ["주점", "소주방", "대포집", "포차", "감성주점", "라이브카페", "술집"],
  },
  {
    id: "snack",
    name: "분식·김밥",
    section: "food",
    leafIds: ["general_restaurants_snack"],
    keywords: ["분식", "김밥", "도시락", "떡볶이"],
  },
  {
    id: "western",
    name: "양식·세계요리",
    section: "food",
    leafIds: ["general_restaurants_western"],
    keywords: ["경양식", "양식", "외국음식", "뷔페", "패밀리레스트랑", "파스타", "스테이크"],
  },
  {
    id: "fastfood",
    name: "패스트푸드",
    section: "food",
    leafIds: ["general_restaurants_fastfood", "rest_cafes_fastfood"],
    keywords: ["패스트푸드", "햄버거", "버거", "피자", "샌드위치"],
  },
  {
    id: "japanese",
    name: "일식·회",
    section: "food",
    leafIds: ["general_restaurants_japanese"],
    keywords: ["일식", "초밥", "횟집", "수산", "복어"],
  },
  {
    id: "chinese",
    name: "중식",
    section: "food",
    leafIds: ["general_restaurants_chinese"],
    keywords: ["중국식", "중화요리", "짜장면"],
  },
  {
    id: "convenience",
    name: "편의점",
    section: "food",
    leafIds: ["rest_cafes_convenience"],
    keywords: ["편의점", "GS25", "CU", "세븐일레븐", "이마트24"],
  },
  {
    id: "general_food",
    name: "일반조리·푸드트럭",
    section: "food",
    leafIds: ["rest_cafes_general_food"],
    keywords: ["일반조리판매", "푸드트럭", "즉석조리"],
  },
  {
    id: "beauty_salons",
    name: "미용업",
    section: "life",
    leafIds: ["beauty_salons"],
    keywords: ["미용실", "헤어", "네일", "피부"],
  },
  {
    id: "clinics",
    name: "의원",
    section: "life",
    leafIds: ["clinics"],
    keywords: ["의원", "치과", "한의원", "클리닉"],
  },
  {
    id: "pharmacies",
    name: "약국",
    section: "life",
    leafIds: ["pharmacies"],
  },
  {
    id: "laundries",
    name: "세탁업",
    section: "life",
    leafIds: ["laundries"],
    keywords: ["세탁소", "코인빨래방"],
  },
  {
    id: "fitness_centers",
    name: "체력단련장업",
    section: "life",
    leafIds: ["fitness_centers"],
    keywords: ["헬스장", "피트니스", "PT"],
  },
  {
    id: "lodgings",
    name: "숙박업",
    section: "life",
    leafIds: ["lodgings"],
    keywords: ["호텔", "모텔", "펜션", "여관"],
  },
  {
    id: "karaoke_rooms",
    name: "노래연습장업",
    section: "life",
    leafIds: ["karaoke_rooms"],
    keywords: ["노래방", "코인노래방"],
  },
  {
    id: "barber_shops",
    name: "이용업",
    section: "life",
    leafIds: ["barber_shops"],
    keywords: ["이발소", "바버샵"],
  },
  {
    id: "optical_shops",
    name: "안경업",
    section: "life",
    leafIds: ["optical_shops"],
    keywords: ["안경원", "렌즈"],
  },
  {
    id: "billiard_halls",
    name: "당구장업",
    section: "life",
    leafIds: ["billiard_halls"],
    keywords: ["당구장"],
  },
  {
    id: "public_baths",
    name: "목욕장업",
    section: "life",
    leafIds: ["public_baths"],
    keywords: ["목욕탕", "사우나", "찜질방"],
  },
  {
    id: "hospitals",
    name: "병원",
    section: "life",
    leafIds: ["hospitals"],
    keywords: ["종합병원", "요양병원"],
  },
  {
    id: "general_restaurants_other",
    name: "기타 일반음식점",
    section: "other",
    leafIds: ["general_restaurants_other"],
    keywords: ["기타", "일반음식점"],
    excludeFromRank: true,
  },
  {
    id: "rest_cafes_other",
    name: "기타 휴게음식점",
    section: "other",
    leafIds: ["rest_cafes_other"],
    keywords: ["기타", "휴게음식점"],
    excludeFromRank: true,
  },
];

const BY_ID = new Map<string, DisplayCategory>(DISPLAY_CATEGORIES.map((c) => [c.id, c]));
const BY_LEAF = new Map<string, DisplayCategory>();
for (const group of DISPLAY_CATEGORIES) {
  for (const leafId of group.leafIds) BY_LEAF.set(leafId, group);
}

export function displayCategoryById(id: string): DisplayCategory | null {
  return BY_ID.get(id) ?? null;
}

export function displayCategoryForLeaf(leafId: string): DisplayCategory | null {
  return BY_LEAF.get(leafId) ?? null;
}

export function matchesDisplayCategoryQuery(group: DisplayCategory, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (group.name.toLowerCase().includes(q)) return true;
  return !!group.keywords?.some((kw) => kw.toLowerCase().includes(q));
}

/** Resolves playback manifest category codes for a display group (with legacy 15-cat fallback). */
export function resolveManifestCodes(
  manifestCategories: readonly { code: number; id: string; parentId?: string }[],
  groupId: string,
): number[] {
  if (!groupId) return manifestCategories.map((c) => c.code);
  const group = BY_ID.get(groupId);
  if (!group) {
    return manifestCategories
      .filter((c) => c.id === groupId || c.parentId === groupId)
      .map((c) => c.code);
  }
  const leafSet = new Set(group.leafIds);
  const exact = manifestCategories.filter((c) => leafSet.has(c.id)).map((c) => c.code);
  if (exact.length) return exact;
  const parents = new Set(
    group.leafIds.map((leafId) =>
      leafId.startsWith("general_restaurants_")
        ? "general_restaurants"
        : leafId.startsWith("rest_cafes_")
          ? "rest_cafes"
          : leafId,
    ),
  );
  return manifestCategories.filter((c) => parents.has(c.id)).map((c) => c.code);
}
