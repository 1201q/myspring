/** Committed playback values used by the external map overlays. */
export type PlaybackView = { regionId: string; areaCode: string | null; month: number | null };
type Snapshot = PlaybackView & { version: number };

export function playbackView(state: Snapshot, action: string | PlaybackView): Snapshot {
  if (typeof action === "string") {
    if (state.regionId === action) return state;
    return { regionId: action, areaCode: null, month: null, version: state.version + 1 };
  }
  if (action.regionId !== state.regionId ||
      (action.areaCode === state.areaCode && action.month === state.month)) return state;
  return { ...action, version: state.version };
}
