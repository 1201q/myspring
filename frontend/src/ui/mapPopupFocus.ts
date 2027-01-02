/**
 * Coordinates pinned map popups across all overlays (BusinessPopup, MapCard, SubwayRidership).
 *
 * Rules:
 * 1. At most one popup is pinned at a time (claiming a new pin closes any previous pinned popup).
 * 2. While any popup is pinned, hover previews across all layers are paused.
 * 3. Clicking a new map feature replaces the previous pinned popup immediately.
 */

type Entry = { id: symbol; close: () => void };

let current: Entry | null = null;

export function isAnyPopupPinned(): boolean {
  return current !== null;
}

export function claimPinnedPopup(close: () => void): () => void {
  const prev = current;
  const entry: Entry = { id: Symbol("pinned-popup"), close };
  current = entry;
  if (prev && prev.id !== entry.id) prev.close();
  return () => {
    if (current?.id === entry.id) current = null;
  };
}
