import { memo } from "react";
import type { Polygon, MultiPolygon } from "geojson";
import { ringBounds } from "../../../lib/geo";
import type { RegionBoundaries } from "../../../data/regionBoundaries";
import type { ScopeInput } from "./benchmarks";
import s from "./Report.module.css";

function polygons(g: Polygon | MultiPolygon) {
  return g.type === "Polygon" ? [g.coordinates] : g.coordinates;
}

const ELEVATION = 6;

export default memo(function BoundaryHero({
  input,
  regions,
}: {
  input: ScopeInput;
  regions?: RegionBoundaries | null;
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
  const scale = Math.min(96 / ((e - w) * ratio), 74 / (t - b));
  if (!Number.isFinite(scale)) return null;
  const cy = 104;
  function path(g: Polygon | MultiPolygon) {
    let d = "";
    for (const polygon of polygons(g)) {
      const [left, bottom, right, top] = ringBounds([polygon[0]]);
      if (
        (left - (e + w) / 2) * ratio * scale > 100 ||
        (right - (e + w) / 2) * ratio * scale < -235 ||
        (bottom - (b + t) / 2) * scale > 130 ||
        (top - (b + t) / 2) * scale < -120
      )
        continue;
      for (const ring of polygon) {
        let lastX = Infinity,
          lastY = Infinity;
        for (const [lon, lat] of ring) {
          const x = Math.round((222 + (lon - (e + w) / 2) * ratio * scale) * 2) / 2;
          const y = Math.round((cy - (lat - (b + t) / 2) * scale) * 2) / 2;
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
  const targetKind = "kind" in target.properties ? target.properties.kind : null;
  const background = features.filter((f) => {
    if (f === target) return false;
    if (areaCode && !dongCode && "kind" in f.properties) {
      return targetKind === "si" ? f.properties.kind !== "gu" : f.properties.kind !== "si";
    }
    return true;
  });
  const children = dongCode
    ? []
    : areaCode
      ? targetKind === "si"
        ? (input.sigunguData?.features.filter((f) => f.properties.parent === areaCode) ?? [])
        : input.boundaries.features.filter((f) => f.properties.code.startsWith(areaCode))
      : (input.sigunguData?.features.filter((f) => f.properties.kind !== "gu") ?? []);
  const childPath = children.length > 1 ? children.map((f) => path(f.geometry)).join("") : "";
  return (
    <svg
      className={s.map}
      viewBox="0 0 312 205"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden="true"
    >
      <g
        fillRule="evenodd"
        stroke="currentColor"
        strokeOpacity=".2"
        strokeWidth=".75"
        strokeLinejoin="round"
      >
        {background.map((f, idx) => {
          const d = path(f.geometry);
          if (!d) return null;
          return (
            <path
              key={"id" in f.properties ? f.properties.id : f.properties.code}
              d={d}
              fill="currentColor"
              fillOpacity={idx % 3 === 0 ? ".055" : ".025"}
            />
          );
        })}
      </g>
      <g fillRule="evenodd" strokeLinejoin="round">
        {Array.from({ length: ELEVATION }, (_, i) => (
          <path
            key={i}
            d={shape}
            transform={`translate(0 ${-i})`}
            fill="#1e519c"
            stroke="#1e519c"
            strokeWidth=".8"
          />
        ))}
        <path
          d={shape}
          transform={`translate(0 ${-ELEVATION})`}
          fill="#3684f4"
          stroke="#9acaff"
          strokeWidth="1.15"
        />
        {childPath && (
          <path
            d={childPath}
            transform={`translate(0 ${-ELEVATION})`}
            fill="none"
            stroke="#ffffff"
            opacity=".32"
            strokeWidth=".55"
          />
        )}
      </g>
    </svg>
  );
});
