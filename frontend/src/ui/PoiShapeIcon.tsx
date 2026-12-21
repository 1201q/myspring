import type { PoiShape } from "./layerStyles";

/** Renders one of the 10 LayerStyle POI shapes as a crisp SVG icon. */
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
      {shape === "rounded" && (
        <rect x="1.75" y="1.75" width="10.5" height="10.5" rx="3" fill={color} />
      )}
      {shape === "square" && (
        <rect x="2" y="2" width="10" height="10" rx="1.4" fill={color} />
      )}
      {shape === "diamond" && <polygon points="7,1.2 12.8,7 7,12.8 1.2,7" fill={color} />}
      {shape === "triangle" && <polygon points="7,1.6 12.8,12 1.2,12" fill={color} />}
      {shape === "inverted" && <polygon points="1.2,2.2 12.8,2.2 7,12.4" fill={color} />}
      {shape === "pentagon" && (
        <polygon points="7,1.3 12.6,5.4 10.5,12.1 3.5,12.1 1.4,5.4" fill={color} />
      )}
      {shape === "hexagon" && (
        <polygon points="7,1.2 12.2,4.1 12.2,9.9 7,12.8 1.8,9.9 1.8,4.1" fill={color} />
      )}
      {shape === "star" && (
        <polygon
          points="7,1.1 8.75,4.7 12.7,5.25 9.8,8.05 10.5,12 7,10.1 3.5,12 4.2,8.05 1.3,5.25 5.25,4.7"
          fill={color}
        />
      )}
      {shape === "plus" && (
        <path
          d="M5.1,1.6 H8.9 V5.1 H12.4 V8.9 H8.9 V12.4 H5.1 V8.9 H1.6 V5.1 H5.1 Z"
          fill={color}
        />
      )}
    </svg>
  );
}
