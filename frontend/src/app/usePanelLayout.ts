import { useCallback, useEffect, useReducer, useState } from "react";
import { useIsMobile } from "../ui/useIsMobile";
import { onMobileSlotHeld } from "../ui/mobileSlot";
import {
  isFillKey,
  type LayerSection,
  type LayerState,
  type DockKey,
  type LayerKey,
} from "../ui/layers";
import type { RankTab } from "../ui/RankPanel";
import { DUAL_PANEL_WIDTH, initialLayout, panelReducer, rankingTabs } from "./panelState";

function viewportWidth() {
  return typeof window === "undefined" ? 0 : window.innerWidth;
}

export function usePanelLayout(layers: LayerState) {
  const mobile = useIsMobile();
  const [{ layerOpen, rankOpen, sheet }, dispatch] = useReducer(
    panelReducer,
    viewportWidth(),
    initialLayout,
  );
  const handleLayerOpenChange = useCallback(
    (open: boolean) => dispatch({ type: "desktop", panel: "layer", open, width: viewportWidth() }),
    [],
  );
  const handleRankOpenChange = useCallback(
    (open: boolean) => dispatch({ type: "desktop", panel: "rank", open, width: viewportWidth() }),
    [],
  );
  const setMobileLayerOpen = useCallback(
    (open: boolean) => dispatch({ type: "mobile", panel: "layer", open }),
    [],
  );
  const setMobileRankOpen = useCallback(
    (open: boolean) => dispatch({ type: "mobile", panel: "rank", open }),
    [],
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: " + (DUAL_PANEL_WIDTH - 1) + "px)");
    const onChange = () => {
      if (query.matches) dispatch({ type: "narrow" });
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  useEffect(() => onMobileSlotHeld(() => setMobileLayerOpen(false)), [setMobileLayerOpen]);
  useEffect(() => {
    const root = document.documentElement;
    if (!mobile && layerOpen) root.dataset.layerOpen = "true";
    else delete root.dataset.layerOpen;
    if (!mobile && layers.rank && rankOpen) root.dataset.rankOpen = "true";
    else delete root.dataset.rankOpen;
    return () => {
      delete root.dataset.layerOpen;
      delete root.dataset.rankOpen;
    };
  }, [mobile, layerOpen, layers.rank, rankOpen]);
  const [layerScroll, setLayerScroll] = useState<{ section: LayerSection; seq: number } | null>(
    null,
  );
  const [menuSlots, setMenuSlots] = useState<Partial<Record<LayerKey, HTMLDivElement | null>>>({});
  const handleSubSlot = useCallback((key: LayerKey, el: HTMLDivElement | null) => {
    setMenuSlots((prev) => (prev[key] === el ? prev : { ...prev, [key]: el }));
  }, []);
  const [rankTab, setRankTab] = useState<RankTab>("biz");
  const [rankBody, setRankBody] = useState<HTMLDivElement | null>(null);
  const [stationRank, setStationRank] = useState(false);

  const { rankTabs, activeRankTab } = rankingTabs(layers, stationRank, rankTab);
  const rankPortal = (tab: RankTab) => (layers.rank && activeRankTab === tab ? rankBody : null);
  const desktopLayerOpen = !mobile && layerOpen;
  const openLayerMenu = useCallback(
    (key: DockKey) => {
      if (mobile) {
        setMobileLayerOpen(true);
      } else {
        handleLayerOpenChange(true);
      }
      setLayerScroll({
        section: isFillKey(key) ? "fill" : "overlay",
        seq: Date.now(),
      });
    },
    [mobile, handleLayerOpenChange, setMobileLayerOpen],
  );

  return {
    layerOpen,
    desktopLayerOpen,
    rankOpen: layers.rank && rankOpen,
    handleLayerOpenChange,
    handleRankOpenChange,
    mobileLayerOpen: sheet === "layer",
    mobileRankOpen: sheet === "rank",
    setMobileLayerOpen,
    setMobileRankOpen,
    layerScroll,
    openLayerMenu,
    menuSlots,
    handleSubSlot,
    rankPortal,
    setRankBody,
    setStationRank,
    rankTabs,
    activeRankTab,
    setRankTab,
  };
}
