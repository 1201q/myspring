type Selection = { regionId: string; areaCode: string | null };
type CameraState = Selection & { gpsSeq?: number };

// GPS already started flyTo. Remember its destination so the resulting selection
// change cannot issue a second camera command, even when leaving a district.
export function planCamera(
  previous: CameraState | null,
  selection: Selection,
  gps?: { seq: number; regionId: string | null },
) {
  if (gps && gps.seq !== previous?.gpsSeq) {
    const next = gps.regionId ? { regionId: gps.regionId, areaCode: null } : selection;
    return { state: { ...next, gpsSeq: gps.seq }, fit: null };
  }
  const regionChanged = previous?.regionId !== selection.regionId;
  const areaChanged = previous?.areaCode !== selection.areaCode;
  const fit = regionChanged ? "region" : areaChanged ? "area" : null;
  return { state: { ...selection, gpsSeq: previous?.gpsSeq }, fit };
}

export type { CameraState };
