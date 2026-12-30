import { useState } from "react";

export type ReadingPosition = { key: string; chapter: string; offset: number };

export function reportDepth(
  area: string | null,
  dong: string | null,
  generalGu: boolean,
  rank: boolean,
) {
  return (dong || area ? (generalGu ? 2 : 1) : 0) + Number(!!dong) + Number(rank);
}

export function isLegacyReportSearch(search: string) {
  const params = new URLSearchParams(search);
  return params.get("reportUI") === "legacy" || params.get("report") === "legacy";
}

export function previewSearch(search: string, preview: boolean) {
  if (preview) return search;
  return search + (search ? "&" : "?") + "reportUI=legacy";
}

// Owned by the map, which outlives the desktop panel and the mobile sheet.
export function useReportNavigation(
  initial: boolean | (() => boolean),
  scope: string,
  open: boolean,
  canRank: boolean,
) {
  const [preview] = useState(initial);
  const [rankScope, setRankScope] = useState<string | null>(null);
  const [position] = useState(() => {
    let saved: ReadingPosition | null = null;
    return {
      read: () => saved,
      save: (value: ReadingPosition) => {
        saved = value;
      },
    };
  });
  const ranking = preview && open && canRank && scope === rankScope;
  if (rankScope !== null && !ranking) setRankScope(null);
  return {
    preview,
    ranking,
    position,
    showRank: () => setRankScope(scope),
    returnToReport: () => setRankScope(null),
  };
}
export type ReportNavigation = ReturnType<typeof useReportNavigation>;
