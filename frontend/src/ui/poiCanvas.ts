import type { PoiShape } from "./layerStyles";

function traceRegularPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  startAngle: number,
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = startAngle + (i * Math.PI * 2) / sides;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Renders a crisp 2x POI marker icon onto an offscreen canvas for MapLibre symbol layers.
 * Supports all 10 LayerStyle shapes with a 1.5px-equivalent map-land outline.
 */
export function createPoiMarkerImage(
  shape: PoiShape,
  fill: string,
  outline: string,
  options?: { size?: number; innerDot?: boolean; innerCross?: boolean },
): ImageData | null {
  const canvasSize = 36;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = canvasSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const center = canvasSize / 2;
  const size = options?.size ?? 20;
  const half = size / 2;

  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";

  switch (shape) {
    case "circle": {
      ctx.beginPath();
      ctx.arc(center, center, half, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "rounded": {
      ctx.beginPath();
      ctx.roundRect(center - half, center - half, size, size, Math.max(4, size * 0.24));
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "square": {
      ctx.beginPath();
      ctx.roundRect(center - half, center - half, size, size, 2.5);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "diamond": {
      const diag = half * 0.88;
      ctx.translate(center, center);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-diag, -diag, diag * 2, diag * 2);
      ctx.strokeRect(-diag, -diag, diag * 2, diag * 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      break;
    }
    case "triangle": {
      const r = half * 1.12;
      ctx.beginPath();
      ctx.moveTo(center, center - r);
      ctx.lineTo(center + r * 0.96, center + r * 0.78);
      ctx.lineTo(center - r * 0.96, center + r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "inverted": {
      const r = half * 1.12;
      ctx.beginPath();
      ctx.moveTo(center - r * 0.96, center - r * 0.78);
      ctx.lineTo(center + r * 0.96, center - r * 0.78);
      ctx.lineTo(center, center + r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "pentagon": {
      traceRegularPolygon(ctx, center, center + 0.6, half * 1.08, 5, -Math.PI / 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "hexagon": {
      traceRegularPolygon(ctx, center, center, half * 1.08, 6, -Math.PI / 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "star": {
      const outer = half * 1.18;
      const inner = half * 0.5;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = center + Math.cos(angle) * r;
        const y = center + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "plus": {
      const arm = half * 1.04;
      const w = half * 0.36;
      ctx.beginPath();
      ctx.moveTo(center - w, center - arm);
      ctx.lineTo(center + w, center - arm);
      ctx.lineTo(center + w, center - w);
      ctx.lineTo(center + arm, center - w);
      ctx.lineTo(center + arm, center + w);
      ctx.lineTo(center + w, center + w);
      ctx.lineTo(center + w, center + arm);
      ctx.lineTo(center - w, center + arm);
      ctx.lineTo(center - w, center + w);
      ctx.lineTo(center - arm, center + w);
      ctx.lineTo(center - arm, center - w);
      ctx.lineTo(center - w, center - w);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  if (options?.innerDot) {
    const cy = shape === "triangle" ? center + 2 : shape === "inverted" ? center - 2 : center;
    ctx.beginPath();
    ctx.arc(center, cy, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = outline;
    ctx.fill();
  }

  if (options?.innerCross) {
    const arm = Math.max(4, Math.round(size * 0.25));
    const thick = Math.max(2.6, Math.round(arm * 0.56));
    const cy = shape === "triangle" ? center + 2 : shape === "inverted" ? center - 2 : center;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(center - thick / 2, cy - arm, thick, arm * 2);
    ctx.fillRect(center - arm, cy - thick / 2, arm * 2, thick);
  }

  ctx.restore();
  return ctx.getImageData(0, 0, canvasSize, canvasSize);
}
