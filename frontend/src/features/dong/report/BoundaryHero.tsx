import { memo } from "react";
import type { Polygon, MultiPolygon } from "geojson";
import { ringBounds } from "../../../lib/geo";
import type { RegionBoundaries } from "../../../data/regionBoundaries";
import type { ScopeInput } from "./benchmarks";
import s from "./Report.module.css";

function polygons(g: Polygon | MultiPolygon) {
  return g.type === "Polygon" ? [g.coordinates] : g.coordinates;
}

export default memo(function BoundaryHero({
  input,
  regions,
  height,
}: {
  input: ScopeInput;
  regions?: RegionBoundaries | null;
  height: number;
}) {
  const { dongCode, areaCode, regionId } = input;
  const features = dongCode
    ? input.boundaries.features
    : areaCode
      ? input.sigunguData?.features
      : regions?.features;
  const target = features?.find(
    (f) =>
      ("id" in f.properties ? f.properties.id : f.properties.code) ===
      (dongCode ?? areaCode ?? regionId),
  );
  if (!target || !features) return null;
  const [w, b, e, t] = ringBounds(polygons(target.geometry).map((p) => p[0]));
  const ratio = Math.cos(((b + t) * Math.PI) / 360);
  const scale = Math.min(95 / ((e - w) * ratio), 72 / (t - b));
  if (!Number.isFinite(scale)) return null;
  function path(g: Polygon | MultiPolygon) {
    let d = "";
    for (const polygon of polygons(g)) {
      const [left, bottom, right, top] = ringBounds([polygon[0]]);
      if (
        (left - (e + w) / 2) * ratio * scale > 86 ||
        (right - (e + w) / 2) * ratio * scale < -230 ||
        (bottom - (b + t) / 2) * scale > 100 ||
        (top - (b + t) / 2) * scale < -96
      )
        continue;
      for (const ring of polygon) {
        let lastX = Infinity,
          lastY = Infinity;
        for (const [lon, lat] of ring) {
          const x = Math.round((222 + (lon - (e + w) / 2) * ratio * scale) * 2) / 2;
          const y = Math.round((87 - (lat - (b + t) / 2) * scale) * 2) / 2;
          if (x === lastX && y === lastY) continue;
          d += (lastX === Infinity ? "M" : "L") + x + " " + y;
          lastX = x;
          lastY = y;
        }
        d += "Z";
      }
    }
    return d;
  }
  const shape = path(target.geometry);
  const children = dongCode
    ? []
    : areaCode
      ? "kind" in target.properties && target.properties.kind === "si"
        ? (input.sigunguData?.features.filter((f) => f.properties.parent === areaCode) ?? [])
        : input.boundaries.features.filter((f) => f.properties.code.startsWith(areaCode))
      : (input.sigunguData?.features.filter((f) => f.properties.kind !== "gu") ?? []);
  const childPath = children.length > 1 ? children.map((f) => path(f.geometry)).join("") : "";
  return (
    <svg
      className={s.map}
      viewBox="0 0 312 180"
      preserveAspectRatio="xMaxYMin meet"
      aria-hidden="true"
    >
      <path
        d={features
          .filter((f) => f !== target)
          .map((f) => path(f.geometry))
          .join("")}
        fill="none"
        stroke="currentColor"
        opacity=".14"
        strokeWidth=".75"
      />
      <g fillRule="evenodd">
        {Array.from({ length: height }, (_, i) => (
          <path key={i} d={shape} transform={`translate(0 ${height - i})`} fill="#215699" />
        ))}
        <path d={shape} fill="#3684f4" stroke="#9acaff" strokeWidth="1.2" />
        {childPath && (
          <path d={childPath} fill="none" stroke="#ffffff" opacity=".28" strokeWidth=".55" />
        )}
      </g>
    </svg>
  );
});
