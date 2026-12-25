import * as maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";

let registered = false;
let protocol: Protocol | null = null;

/** Registers the `pmtiles://` MapLibre custom protocol once per page. */
export function ensurePmtilesProtocol(): Protocol {
  if (!protocol) {
    protocol = new Protocol();
  }
  if (!registered) {
    maplibregl.addProtocol("pmtiles", protocol.tile);
    registered = true;
  }
  return protocol;
}

/**
 * Resolves a static data asset path into a `pmtiles://` URL.
 * Supports optional `VITE_DATA_BASE_URL` for external CDN/R2 hosting.
 */
export function pmtilesSourceUrl(relativePath: string): string {
  const clean = relativePath.startsWith("/") ? relativePath : `/${relativePath}`;
  const externalBase = (import.meta.env.VITE_DATA_BASE_URL as string | undefined)?.replace(/\/$/, "");
  if (externalBase) {
    return `pmtiles://${externalBase}${clean}`;
  }
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  return `pmtiles://${window.location.origin}${base}${clean}`;
}
