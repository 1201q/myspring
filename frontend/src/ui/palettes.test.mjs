import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MAP_PALETTE } from "../lib/theme.ts";
import { DONG_PALETTES, STAT_PALETTES, BIZ_PALETTES } from "./palettes.ts";
import { resolveBizColors, resolveDongRamp, resolveStatRamp } from "./layerStyles.ts";

const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");

for (const theme of ["dark", "light"]) {
  test(`${theme} 테마의 팔레트 미리보기와 지도 RGB 값이 일치한다`, () => {
    const block = css.split(`[data-theme="${theme}"] {`)[1].split("}")[0];
    const tokens = new Map(
      Array.from(block.matchAll(/(--[\w-]+):\s*([^;]+);/g), ([, name, value]) => [name, value]),
    );
    function rgb(token) {
      const value = tokens.get(token.slice(4, -1));
      assert.ok(value, token);
      if (value.startsWith("var(")) return rgb(value);
      assert.match(value, /^#[\da-f]{6}$/i);
      return value
        .slice(1)
        .match(/../g)
        .map((pair) => parseInt(pair, 16));
    }
    const map = MAP_PALETTE[theme];
    for (const { key, vars, strip } of DONG_PALETTES) {
      assert.deepEqual(vars.map(rgb), resolveDongRamp(map, { palette: key }), key);
      assert.deepEqual(strip, [vars[0], vars[1], vars[3], vars[5], vars[6]]);
    }
    for (const { key, vars } of STAT_PALETTES) {
      assert.deepEqual(vars.map(rgb), resolveStatRamp(map, key), key);
    }
    for (const { key, openVar, closeVar } of BIZ_PALETTES) {
      const { open, close } = resolveBizColors(map, { palette: key });
      assert.deepEqual(rgb(openVar), open);
      assert.deepEqual(rgb(closeVar), close);
    }
  });
}
