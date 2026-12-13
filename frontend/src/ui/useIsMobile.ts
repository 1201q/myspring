import { useEffect, useState } from "react";

/** True below 760px (design system: ScreenMobile). */
export function useIsMobile() {
  const query = "(max-width: 760px)";
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMobile(list.matches);
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return mobile;
}
