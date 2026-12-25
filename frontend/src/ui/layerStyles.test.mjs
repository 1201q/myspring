import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LAYERS } from "./layers.ts";
import {
  DEFAULT_LAYER_STYLES,
  cloneDefaultStyles,
  findPoiConflict,
  isAllDefaultStyles,
  isDefaultLayerStyle,
  parseLayerStyles,
} from "./layerStyles.ts";

test("parseLayerStyles falls back cleanly and clamps opacity to 0.2..1.0 in 5% steps", () => {
  const parsed = parseLayerStyles({
    dong: { palette: "safe", statPalette: "violet", opacity: 0.05 },
    population: { palette: "violet", opacity: 0.83 },
    landPrice: { palette: "invalid", opacity: 1.5 },
    schools: { shape: "star", color: "emerald", size: "lg", showLabel: false },
    hospitals: { shape: "invalid-shape", color: "cyan", size: "xl" },
    biz: { palette: "safe", size: "sm", showOpen: true, showClose: false },
    mapRotate: true,
  });

  assert.deepEqual(parsed.dong, { palette: "safe", statPalette: "violet", opacity: 0.2 });
  assert.deepEqual(parsed.population, { palette: "violet", opacity: 0.85 });
  assert.deepEqual(parsed.landPrice, { palette: "blue", opacity: 1 });
  assert.deepEqual(parsed.schools, {
    shape: "star",
    color: "emerald",
    size: "lg",
    showLabel: false,
  });
  assert.deepEqual(parsed.hospitals, DEFAULT_LAYER_STYLES.hospitals);
  assert.deepEqual(parsed.biz, {
    palette: "safe",
    size: "sm",
    showOpen: true,
    showClose: false,
  });
  assert.equal(parsed.mapRotate, true);
  assert.equal(parseLayerStyles({ mapRotate: "yes" }).mapRotate, false);
});

test("isDefaultLayerStyle and isAllDefaultStyles track per-layer and global defaults", () => {
  const styles = cloneDefaultStyles();
  assert.equal(isAllDefaultStyles(styles), true);
  assert.equal(isDefaultLayerStyle(styles, "dong"), true);

  styles.dong.palette = "safe";
  assert.equal(isDefaultLayerStyle(styles, "dong"), false);
  assert.equal(isDefaultLayerStyle(styles, "population"), true);
  assert.equal(isAllDefaultStyles(styles), false);
});

test("findPoiConflict detects identical shape + color only among enabled POI layers", () => {
  const styles = cloneDefaultStyles();
  styles.schools = { shape: "square", color: "red", size: "md", showLabel: true };

  // hospitals is disabled -> no conflict
  assert.equal(findPoiConflict(styles, { ...DEFAULT_LAYERS, schools: true }, "schools"), null);

  // both schools and hospitals enabled -> conflict with 종합병원
  assert.equal(
    findPoiConflict(styles, { ...DEFAULT_LAYERS, schools: true, hospitals: true }, "schools"),
    "종합병원",
  );
});
