/** Keep in sync with --card-w for pointer placement. */
export const POPUP_WIDTH = 280;
export const GAP = 14;

export function popupLeft(x: number, width: number, viewport: number) {
  return x + GAP + width > viewport - 8 ? Math.max(8, x - GAP - width) : x + GAP;
}
