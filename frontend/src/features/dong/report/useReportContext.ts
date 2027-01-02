import { useMemo, useState } from "react";
import type { RegionalAsset } from "./reportAssets";
import type { Map as LibreMap } from "maplibre-gl";
import type { DongFeature } from "../../../ui/FilterCapsule";
import type { LayerStyles } from "../../../ui/layerStyles";
import type { DongEconomyContext } from "../useDongEconomyContext";
import { useDongInfraSummary, type DongInfraSummary } from "../useDongInfraSummary";
import type { DongSemasSummary } from "../semasStores";
import type { ReadyReport } from "./reportModel";
import type { ScopeInput } from "./benchmarks";
import { adjacentRegions, demographics, jobs, similarRegions } from "./contextData";

export type Extra = {
  feature?: DongFeature | null;
  map?: LibreMap | null;
  layerStyles?: LayerStyles;
  economy: DongEconomyContext | null;
  economyLoading: boolean;
  infra: DongInfraSummary | null;
  infraLoading: boolean;
  semas: DongSemasSummary | null;
  semasLoading: boolean;
  semasError: string;
  onRetrySemas: () => void;
};

export function useReportContext(
  input: ScopeInput,
  model: ReadyReport,
  extra: Extra,
  asset?: RegionalAsset,
) {
  const [requested, setRequested] = useState(false);
  const matches = extra.feature?.properties.code === model.code;
  const region = model.level === "region";
  const regionInfra = useDongInfraSummary(
    matches && region && requested ? (extra.feature ?? null) : null,
    model.regionId,
  );
  const people = useMemo(() => demographics(input, model), [input, model]);
  const economy = matches ? extra.economy : null;
  const employment = useMemo(() => jobs(model.comparison, economy?.source), [model, economy]);
  const similar = useMemo(() => similarRegions(model.comparison, model.code), [model]);
  const adjacent = useMemo(() => {
    const codes = region ? model.comparison.national?.neighbors?.[model.code] : asset?.neighbors;
    return codes
      ? model.comparison.peers.filter((p) => codes.includes(p.code))
      : adjacentRegions(input, model);
  }, [input, model, region, asset]);
  return {
    asset,
    feature: matches ? (extra.feature ?? null) : null,
    layerStyles: extra.layerStyles,
    people,
    employment,
    similar,
    adjacent,
    economy,
    economyLoading: extra.economyLoading,
    infra: matches ? (region ? regionInfra.summary : extra.infra) : null,
    infraLoading: region ? regionInfra.loading : extra.infraLoading,
    requestInfra: region && !requested ? () => setRequested(true) : null,
    map: extra.map,
  };
}
export type ReportContext = ReturnType<typeof useReportContext>;
