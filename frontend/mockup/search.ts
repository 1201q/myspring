import { index } from "virtual:sample";
import { regions, getRegion } from "./fixtures";

// 목업 빌드에서만 검색 요청을 메모리 데이터로 처리한다.
export async function fetchJson(url: string, { signal }: { signal: AbortSignal }) {
  signal.throwIfAborted();
  if (url.includes("place-search-index-")) return index;
  if (!url.startsWith("/api/v1/map/businesses/search?")) throw new Error(url);
  const params = new URLSearchParams(url.split("?")[1]);
  const query = params.get("q")!.replaceAll(" ", "");
  const bounds = params.get("bbox")?.split(",").map(Number);
  const items = regions
    .flatMap(({ id }) => getRegion(id).businesses)
    .filter((item) => {
      if (item.closedAt && !params.has("includeClosed")) return false;
      if (!item.name.replaceAll(" ", "").includes(query)) return false;
      return (
        !bounds ||
        (item.longitude! >= bounds[0] &&
          item.longitude! <= bounds[2] &&
          item.latitude! >= bounds[1] &&
          item.latitude! <= bounds[3])
      );
    });
  return { items: items.slice(0, 20), limit: 20, nextCursor: null, hasMore: false, elapsedMs: 0 };
}
