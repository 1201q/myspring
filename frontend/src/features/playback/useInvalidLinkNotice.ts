import { useCallback, useState } from "react";

const scopeKey = (regionId: string, areaCode: string | null, dongCode: string | null) =>
  JSON.stringify([regionId, areaCode, dongCode]);

/**
 * Tells the user that a link pointed at a missing district. The notice belongs to the parent
 * scope shown instead, so any move elsewhere ends it whichever control caused the move.
 */
export function useInvalidLinkNotice(
  regionId: string,
  areaCode: string | null,
  dongCode: string | null,
) {
  const scope = scopeKey(regionId, areaCode, dongCode);
  const [shownFor, setShownFor] = useState<string | null>(null);
  // Forget it on leaving, so coming back to the same scope does not bring it up again.
  if (shownFor !== null && shownFor !== scope) setShownFor(null);
  /** Call together with the fallback to `parentArea` (or the whole region). */
  const show = useCallback(
    (parentArea: string | null) => setShownFor(scopeKey(regionId, parentArea, null)),
    [regionId],
  );
  const dismiss = useCallback(() => setShownFor(null), []);
  return { visible: shownFor === scope, show, dismiss };
}
