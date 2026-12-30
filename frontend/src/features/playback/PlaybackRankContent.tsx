import { memo } from "react";
import type { RankTab } from "../../ui/RankPanel";
import { RankSkeleton } from "../../ui/States";
import { DongRank, type DongRow } from "../dong/DongParts";
import type { DongMetric } from "../dong/permitMetrics";
import BizRank from "./BizRank";

type BizRow = {
  id: string;
  code: number;
  name: string;
  open: number;
  close: number;
};

type Props = {
  rankTab: RankTab;
  periodReady: boolean;
  failure: string | null;
  areaName: string;
  areaNote?: string;
  period: string;
  opens: number;
  closes: number;
  allRows: BizRow[];
  category: string;
  onCategoryChange: (id: string) => void;
  unit: number;
  onExpandUnit: () => void;
  dongRows: DongRow[];
  dongMetric: DongMetric;
  includeTemporary: boolean;
  asOf: string | null;
  scopeLabel: string;
  pinnedDong: string | null;
  onPickDong: (row: DongRow) => void;
  dongReady: boolean;
  barColor: string;
};

function PlaybackRankContent({
  rankTab,
  periodReady,
  failure,
  areaName,
  areaNote,
  period,
  opens,
  closes,
  allRows,
  category,
  onCategoryChange,
  unit,
  onExpandUnit,
  dongRows,
  dongMetric,
  includeTemporary,
  asOf,
  scopeLabel,
  pinnedDong,
  onPickDong,
  dongReady,
  barColor,
}: Props) {
  if (!periodReady && (rankTab === "biz" || rankTab === "dong")) {
    return failure ? <p role="alert">{failure}</p> : <RankSkeleton />;
  }
  if (rankTab === "biz") {
    return (
      <BizRank
        regionName={areaName}
        note={areaNote}
        period={period}
        opens={opens}
        closes={closes}
        rows={allRows}
        category={category}
        onCategoryChange={onCategoryChange}
        cumulative={unit === 0}
        unit={unit}
        onExpandUnit={onExpandUnit}
      />
    );
  }
  if (rankTab === "dong") {
    return (
      <DongRank
        rows={dongRows}
        metric={dongMetric}
        includeTemporary={includeTemporary}
        period={period}
        asOf={asOf}
        scopeLabel={scopeLabel}
        selected={pinnedDong}
        onPick={onPickDong}
        ready={dongReady}
        barColor={barColor}
      />
    );
  }
  return null;
}

export default memo(PlaybackRankContent);
