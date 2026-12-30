import { useLayoutEffect, useRef, useState } from "react";
import type { Map as LibreMap } from "maplibre-gl";
import type { Business } from "../src/data/business";
import type { BBox } from "../src/data/placeSearch";
import { polygonsOf, createPolygonLocator } from "../src/lib/geo";
import { labelPoint } from "../src/lib/labelPoint";
import { POI_ITEMS, type LayerState } from "../src/ui/layers";
import { createPoiMarkerImage } from "../src/ui/poiCanvas";
import type { LayerStyles } from "../src/ui/layerStyles";
import type { getRegion } from "./fixtures";
import { categories, sampleValue } from "./fixtures";

type Region = ReturnType<typeof getRegion>;
type Point = { x: number; y: number };
type Hit = { point: Point; business?: Business; code?: string };
type Camera = { center: Point; scale: number; angle: number };
type Props = {
  data: Region;
  bounds: BBox;
  focus: number;
  revision: number;
  selected: Business | null;
  layers: LayerState;
  styles: LayerStyles;
  theme: string;
  palette: string;
  fill: (code: string) => string;
  scope: string | null;
  month: number;
  unit: number;
  category: string;
  selecting: boolean;
  onHit: (hit: Hit | null, pinned: boolean) => void;
  onReady: (map: LibreMap) => void;
};

const project = (lng: number, lat: number) => ({ x: (lng - 127) * 0.8, y: 37.5 - lat });
const paths = new WeakMap<Region, ReturnType<typeof makePaths>>();
function makePaths(data: Region) {
  const districts = data.sigunguData.features.filter((f) => f.properties.kind !== "si");
  const shapes = [...data.boundaries.features, ...districts].map(({ geometry, properties }) => {
    const path = new Path2D();
    for (const polygon of polygonsOf(geometry)) {
      for (const ring of polygon) {
        ring.forEach(([lng, lat], i) => {
          const { x, y } = project(lng, lat);
          if (i) path.lineTo(x, y);
          else path.moveTo(x, y);
        });
        path.closePath();
      }
    }
    return { path, ...properties, center: project(...labelPoint(geometry).position) };
  });
  const locate = createPolygonLocator(data.boundaries.features.map((f) => f.geometry));
  return { shapes, locate };
}

function fit([west, south, east, north]: BBox, width: number, height: number): Camera {
  const center = project((west + east) / 2, (north + south) / 2);
  const available = width >= 1160 ? width - 670 : width > 760 ? width - 320 : width - 32;
  const scale = Math.min(available / ((east - west) * 0.8), (height - 180) / (north - south));
  return { center, scale: Math.max(250, scale), angle: 0 };
}

type Scene = Omit<Props, "onHit" | "onReady" | "focus" | "bounds">;

function draw(canvas: HTMLCanvasElement, camera: Camera, props: Scene) {
  const { data, layers, styles, scope, fill, category, month, unit } = props;
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio;
  const ctx = canvas.getContext("2d")!;
  const tokens = getComputedStyle(canvas);
  const color = (key: string) => tokens.getPropertyValue("--" + key).trim();
  const { scale, center, angle } = camera;
  const matrix = new DOMMatrix()
    .translate(width / 2, height / 2)
    .rotate(angle)
    .scale(scale)
    .translate(-center.x, -center.y);
  const screen = (point: Point) => matrix.transformPoint(point);
  const hits: Hit[] = [];
  if (!paths.has(data)) paths.set(data, makePaths(data));
  const { shapes, locate } = paths.get(data)!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = color("map-land");
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
  const active = (code: string) => !scope || code.startsWith(scope);
  const fillKey = (["dong", "population", "landPrice", "landZones", "elevation"] as const).find(
    (k) => layers[k],
  );
  for (const shape of shapes) {
    const district = shape.code.length === 5;
    if (!district && fillKey) {
      ctx.globalAlpha = styles[fillKey].opacity;
      ctx.fillStyle = color(fill(shape.code));
      ctx.fill(shape.path, "evenodd");
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = district ? color("map-road-major") : color("map-road");
    ctx.lineWidth = (district ? 2 : 1) / scale;
    ctx.stroke(shape.path);
  }
  if (scope) {
    const outline = shapes.find((s) => s.code === scope);
    if (outline) {
      ctx.strokeStyle = color("accent-ink");
      ctx.lineWidth = 2 / scale;
      ctx.stroke(outline.path);
    }
  }
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = (name: string, x: number, y: number, size: number) => {
    ctx.font = `600 ${size}px ${color("font-sans")}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = color("map-halo");
    ctx.strokeText(name, x, y);
    ctx.fillStyle = color("map-label");
    ctx.fillText(name, x, y);
  };
  const visible = shapes.filter(({ center }) => {
    const { x, y } = screen(center);
    return x > -60 && x < width + 60 && y > -60 && y < height + 60;
  });
  const districts = visible.filter((s) => s.code.length === 5);
  if (layers.subway) {
    ctx.strokeStyle = color("mark-emerald");
    ctx.lineWidth = 2;
    ctx.beginPath();
    districts
      .sort((a, b) => a.center.x - b.center.x)
      .forEach(({ center, name }) => {
        const { x, y } = screen(center);
        ctx.lineTo(x, y);
        if (styles.subway.showLabel) label(name + "역", x, y - 12, 11);
      });
    ctx.stroke();
  }
  const dot = styles.biz;
  const group = categories.find((item) => item.id === category);
  const radius = { sm: 2.3, md: 3.5, lg: 5 }[dot.size];
  const from = unit ? Math.max(0, month - unit + 1) : 0;
  for (const shape of visible) {
    if (shape.code.length !== 10 || !active(shape.code)) continue;
    const seed = Number(shape.code);
    const center = screen(shape.center);
    if (layers.commercialRent && seed % 3 === 0) {
      ctx.fillStyle = color("accent-soft");
      ctx.strokeStyle = color("accent-ink");
      ctx.beginPath();
      ctx.roundRect(center.x - 20, center.y - 12, 40, 24, 7);
      ctx.fill();
      ctx.stroke();
    }
    const events = Math.min(20, Math.ceil(Math.sqrt(month - from + 1) * (category ? 1 : 3)));
    for (let i = 0; i < events; i++) {
      const closed = i % 2 === 1;
      if (closed ? !dot.showClose : !dot.showOpen) continue;
      const key = seed + i + month * 23;
      const x = center.x + (sampleValue(key) - 0.5) * 28;
      const y = center.y + (sampleValue(key + 50) - 0.5) * 28;
      const base = data.businessesById.get(seed * 10 + (i % 6))!;
      const business = group
        ? {
            ...base,
            name: group.name + " " + shape.name + "점",
            businessType: group.name,
            categoryId: group.id,
            subCategoryId: group.leafIds[0],
          }
        : base;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = color("close");
      ctx.fillStyle = color("open");
      if (closed) ctx.stroke();
      else ctx.fill();
      hits.push({ point: { x, y }, business });
    }
    POI_ITEMS.forEach(({ key, label: name }, i) => {
      if (!layers[key] || seed % 7 !== i) return;
      const poi = styles[key];
      const image = createPoiMarkerImage(poi.shape, color("mark-" + poi.color), color("map-land"), {
        size: { sm: 14, md: 20, lg: 26 }[poi.size],
      });
      if (!image) return;
      const marker = document.createElement("canvas");
      marker.width = marker.height = 36;
      marker.getContext("2d")!.putImageData(image, 0, 0);
      ctx.drawImage(marker, center.x - 9, center.y - 9, 18, 18);
      if (poi.showLabel) label(name, center.x, center.y + 15, 11);
    });
  }
  for (const shape of scale > 9000 ? visible.filter((s) => s.code.length === 10) : districts) {
    const { x, y } = screen(shape.center);
    label(shape.name, x, y - 21, scale > 9000 ? 11 : 14);
  }
  if (props.selected) {
    const { x, y } = screen(project(props.selected.longitude!, props.selected.latitude!));
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.strokeStyle = color("ink");
    ctx.stroke();
  }
  return (point: Point): Hit | null => {
    if (!props.selecting) {
      const target = hits.find(
        (hit) => Math.hypot(hit.point.x - point.x, hit.point.y - point.y) < radius + 4,
      );
      if (target) return target;
    }
    const world = matrix.inverse().transformPoint(point);
    const index = locate(world.x / 0.8 + 127, 37.5 - world.y);
    const code = data.boundaries.features[index]?.properties.code;
    return code ? { point, code } : null;
  };
}

export default function MockMap(props: Props) {
  const {
    onReady,
    data,
    theme,
    styles,
    scope,
    layers,
    selected,
    unit,
    month,
    category,
    palette,
    selecting,
    revision,
    fill,
  } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [size, setSize] = useState(0);
  const [cursor, setCursor] = useState("grab");
  const hit = useRef<(point: Point) => Hit | null>(() => null);
  const zoomLevel = useRef(10);
  const zoomListeners = useRef(new Set<() => void>());
  const drag = useRef<(Point & { moved: boolean }) | null>(null);
  const zoom = (factor: number) =>
    setCamera((c) => c && { ...c, scale: Math.max(200, Math.min(90000, c.scale * factor)) });
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const resize = () => {
      canvas.width = canvas.clientWidth * window.devicePixelRatio;
      canvas.height = canvas.clientHeight * window.devicePixelRatio;
      setSize((n) => n + 1);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 0.85 : 1.18);
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    // MapRail과 BusinessPopup이 사용하는 지도 메서드만 연결한다.
    onReady({
      getContainer: () => canvas,
      getZoom: () => zoomLevel.current,
      getMinZoom: () => Math.log2(200),
      getMaxZoom: () => Math.log2(90000),
      zoomIn: () => zoom(1.5),
      zoomOut: () => zoom(1 / 1.5),
      on: (_event: string, listener: () => void) => zoomListeners.current.add(listener),
      off: (_event: string, listener: () => void) => zoomListeners.current.delete(listener),
    } as unknown as LibreMap);
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", wheel);
    };
  }, [onReady]);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    setCamera(fit(props.bounds, canvas.clientWidth, canvas.clientHeight));
  }, [props.bounds, props.focus, size]);
  useLayoutEffect(() => {
    if (!camera) return;
    const nextZoom = Math.log2(camera.scale);
    if (zoomLevel.current !== nextZoom) {
      zoomLevel.current = nextZoom;
      zoomListeners.current.forEach((listener) => listener());
    }
    hit.current = draw(ref.current!, camera, {
      data,
      theme,
      styles,
      scope,
      layers,
      selected,
      unit,
      month,
      category,
      palette,
      selecting,
      revision,
      fill,
    });
  }, [
    camera,
    data,
    theme,
    styles,
    scope,
    layers,
    selected,
    unit,
    month,
    category,
    palette,
    selecting,
    revision,
    fill,
    size,
  ]);
  return (
    <canvas
      ref={ref}
      aria-label="예시 지도"
      className="mock-map"
      style={{ cursor: props.selecting ? "crosshair" : cursor }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMove={(event) => {
        const point = { x: event.clientX, y: event.clientY };
        if (!drag.current) {
          const target = hit.current(point);
          setCursor(target?.business || (props.layers.dong && target?.code) ? "pointer" : "grab");
          if (event.pointerType === "mouse") props.onHit(target, false);
          return;
        }
        const dx = point.x - drag.current.x;
        const dy = point.y - drag.current.y;
        if (!drag.current.moved && Math.hypot(dx, dy) < 4) return;
        drag.current = { ...point, moved: true };
        props.onHit(null, true);
        setCamera((c) => {
          if (!c) return c;
          if (props.styles.mapRotate && event.shiftKey) return { ...c, angle: c.angle + dx / 3 };
          const delta = new DOMMatrix()
            .rotate(-c.angle)
            .transformPoint({ x: dx / c.scale, y: dy / c.scale });
          return { ...c, center: { x: c.center.x - delta.x, y: c.center.y - delta.y } };
        });
      }}
      onPointerUp={(event) => {
        if (drag.current && !drag.current.moved)
          props.onHit(hit.current({ x: event.clientX, y: event.clientY }), true);
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerLeave={() => props.onHit(null, false)}
    />
  );
}
