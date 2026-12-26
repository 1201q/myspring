import assert from "node:assert/strict";
import test from "node:test";
import { resolveDataUrl } from "./dataUrl.ts";

test("rewrites /data/ paths when external CDN base is configured", () => {
  assert.equal(
    resolveDataUrl("/data/population/seoul.json", "https://data.dongne.town"),
    "https://data.dongne.town/data/population/seoul.json",
  );
  assert.equal(
    resolveDataUrl("/data/land-price/202601/land-price.pmtiles", "https://data.dongne.town///"),
    "https://data.dongne.town/data/land-price/202601/land-price.pmtiles",
  );
});

test("keeps local /data/ paths when external CDN base is empty or omitted", () => {
  assert.equal(resolveDataUrl("/data/population/seoul.json", undefined), "/data/population/seoul.json");
  assert.equal(resolveDataUrl("/data/population/seoul.json", "   "), "/data/population/seoul.json");
  assert.equal(resolveDataUrl("/data/population/seoul.json", "", "/sub/"), "/sub/data/population/seoul.json");
});

test("leaves API and absolute URLs untouched", () => {
  assert.equal(
    resolveDataUrl("/api/v1/map/businesses/search?q=coffee", "https://data.dongne.town"),
    "/api/v1/map/businesses/search?q=coffee",
  );
  assert.equal(
    resolveDataUrl("https://api.dongne.town/api/v1/map/regions", "https://data.dongne.town"),
    "https://api.dongne.town/api/v1/map/regions",
  );
});
