import type { PoiShape } from "./layerStyles";

/** Renders one of the 5 LayerStyle POI shapes as a crisp SVG icon. */
export default function PoiShapeIcon({
  shape,
  color,
  size = 11,
  className,
}: {
  shape: PoiShape;
  color: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      className={className}
      aria-hidden="true"
      style={{ display: "block", flex: "none" }}
    >
      {shape === "circle" && <circle cx="7" cy="7" r="5.5" fill={color} />}
      {shape === "rounded" && <rect x="1.75" y="1.75" width="10.5" height="10.5" rx="3" fill={color} />}
      {shape === "square" && <rect x="2" y="2" width="10" height="10" rx="1.4" fill={color} />}
      {shape === "diamond" && <polygon points="7,1.2 12.8,7 7,12.8 1.2,7" fill={color} />}
      {shape === "triangle" && <polygon points="7,1.6 12.8,12 1.2,12" fill={color} />}
    </svg>
  );
}
