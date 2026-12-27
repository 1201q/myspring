import type { DongBoundaries } from "../features/dong/dongStatistics";
import { fetchJson } from "../lib/fetchJson.ts";
import { isFeatureCollection } from "../lib/geo.ts";

type Pending = { controller: AbortController; subscribers: number; promise: Promise<DongBoundaries> };
const pending = new Map<string, Pending>();
let latest: { url: string; data: DongBoundaries } | undefined;

async function read(url: string, signal: AbortSignal) {
  const data = await fetchJson<DongBoundaries>(url, {
    signal, timeout: 20000, error: "행정동 경계를 불러오지 못했습니다.",
  });
  signal.throwIfAborted();
  if (!isFeatureCollection(data, ["Polygon", "MultiPolygon"], (p) => !!p?.code && !!p.fullName))
    throw new Error("행정동 경계 형식이 올바르지 않습니다.");
  latest = { url, data };
  return data;
}

export async function loadDongBoundaries(regionId: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const url = `/data/dongs/${regionId}-20261001.geojson`;
  if (latest?.url === url) return latest.data;
  let entry = pending.get(url);
  if (!entry) {
    const controller = new AbortController();
    const promise = read(url, controller.signal).finally(() => {
      if (pending.get(url)?.controller === controller) pending.delete(url);
    });
    entry = { controller, subscribers: 0, promise };
    pending.set(url, entry);
  }
  const request = entry;
  request.subscribers++;
  return new Promise<DongBoundaries>((resolve, reject) => {
    const abort = () => {
      if (--request.subscribers === 0 && pending.get(url) === request) {
        pending.delete(url);
        request.controller.abort();
      }
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    request.promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
