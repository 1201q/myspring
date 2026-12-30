import { useCallback, useMemo, useReducer, useState } from "react";
import { countActiveMapLayers, type LayerKey, type FillKey, type DockKey } from "../ui/layers";
import { initialLayers, layerReducer, legendTabs } from "./panelState";
import { dongPalette, statPalette } from "../ui/palettes";
import {
  cloneDefaultStyles,
  loadLayerStyles,
  saveLayerStyles,
  type LayerStyles,
} from "../ui/layerStyles";

export function useLayerSettings(initial?: {
  fillLayer?: FillKey | null;
  includeTemporary?: boolean;
}) {
  const [state, dispatch] = useReducer(layerReducer, initial, (init) => {
    let next = initialLayers;
    if (init?.fillLayer) next = layerReducer(next, { type: "fill", key: init.fillLayer });
    if (init?.includeTemporary) next = layerReducer(next, { type: "toggle", key: "temporary" });
    return next;
  });
  const { layers } = state;
  const { dockTabs, activeDockTab } = useMemo(() => legendTabs(state), [state]);
  const [layerStyles, setLayerStyles] = useState<LayerStyles>(loadLayerStyles);
  const [dongSequential, setDongSequential] = useState(false);
  const handleLayerStylesChange = useCallback((next: LayerStyles) => {
    setLayerStyles(next);
    saveLayerStyles(next);
  }, []);
  const [dockBody, setDockBody] = useState<HTMLDivElement | null>(null);
  const muteFill = activeDockTab === "commercialRent";

  const toggleLayer = useCallback((key: LayerKey) => dispatch({ type: "toggle", key }), []);
  const selectFillLayer = useCallback((key: FillKey | null) => dispatch({ type: "fill", key }), []);
  const setDockTab = useCallback((key: DockKey) => dispatch({ type: "tab", key }), []);
  const dockPortal = (key: DockKey) => (activeDockTab === key ? dockBody : null);
  const resetLayers = useCallback(() => {
    dispatch({ type: "reset" });
    handleLayerStylesChange(cloneDefaultStyles());
  }, [handleLayerStylesChange]);
  const activeLayerCount = countActiveMapLayers(layers);
  const activeStatPalette =
    layers.dong && dongSequential
      ? layerStyles.dong.statPalette
      : layers.population
        ? layerStyles.population.palette
        : layers.landPrice
          ? layerStyles.landPrice.palette
          : null;
  const paletteScopeClass = [
    layerStyles.biz.palette === "safe" ? "biz-safe" : "",
    layers.dong && !dongSequential ? dongPalette(layerStyles.dong.palette).scope : "",
    activeStatPalette ? statPalette(activeStatPalette).scope : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    layers,
    layerStyles,
    handleLayerStylesChange,
    dongSequential,
    setDongSequential,
    toggleLayer,
    selectFillLayer,
    resetLayers,
    activeLayerCount,
    paletteScopeClass,
    dockTabs,
    activeDockTab,
    setDockTab,
    setDockBody,
    dockPortal,
    muteFill,
  };
}
