import { createContext, useContext } from "react";

export const LegendMenuContext = createContext<(() => void) | null>(null);

export function useLegendMenu() {
  return useContext(LegendMenuContext);
}
