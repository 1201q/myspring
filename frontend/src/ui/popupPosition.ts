/** Keep in sync with --card-w for pointer placement. */
export const POPUP_WIDTH = 280;
export const GAP = 14;

export function popupLeft(x: number, width: number, viewport: number) {
  const desktop = typeof document !== "undefined" && viewport > 760;
  const leftBound = desktop && document.documentElement.dataset.rankOpen === "true" ? 336 : 8;
  const rightBound =
    desktop && document.documentElement.dataset.layerOpen === "true" ? viewport - 308 : viewport - 8;
  const preferred = x + GAP + width <= rightBound ? x + GAP : x - GAP - width;
  return Math.max(leftBound, Math.min(preferred, Math.max(leftBound, rightBound - width)));
}
