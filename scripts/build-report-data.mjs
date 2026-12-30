// Node 24. Reads existing snapshots and the isolated Gradle staging directory.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { createPolygonLocator } from "../frontend/src/lib/geo.ts";
import { edges } from "../frontend/src/features/dong/report/contextData.ts";
import { DISPLAY_CATEGORIES } from "../frontend/src/data/displayCategories.ts";

const root = "frontend/public/data";
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const meta = read("permit-metrics/source.json");
const { sourceAsOf: asOf, rulesVersion, boundaryVersion } = meta;
const out = path.join(process.argv[2] ?? "build/j2-preview", asOf);
const files = {};
const header = { schemaVersion: 1, asOf, rulesVersion, boundaryVersion };
function write(file, data) {
  const json = JSON.stringify({ ...header, ...data });
  const dest = path.join(out, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, json);
  files[file] = {
    bytes: Buffer.byteLength(json),
    sha256: createHash("sha256").update(json).digest("hex"),
  };
}

function median(hist) {
  const values = Object.entries(hist)
    .map(([x, n]) => [Number(x), n])
    .sort((a, b) => a[0] - b[0]);
  const size = values.reduce((sum, [, n]) => sum + n, 0);
  if (!size) return null;
  function find(k) {
    for (const [v, n] of values) {
      if (k < n) return v;
      k -= n;
    }
  }
  return (find(Math.floor((size - 1) / 2)) + find(Math.floor(size / 2))) / 2;
}
function tenure(hist) {
  const bins = [0, 0, 0, 0, 0, 0];
  for (const [month, count] of Object.entries(hist))
    bins[[12, 36, 60, 120, 240, Infinity].findIndex((n) => +month < n)] +=
      count;
  return { bins, median: median(hist) };
}
function merge(target, source) {
  for (const [key, n] of Object.entries(source))
    target[key] = (target[key] ?? 0) + n;
}
function history(cells) {
  const stock = Array(121).fill(0),
    cohort = Array(6).fill(0),
    operating = {},
    closed = {},
    gaps = {};
  let eligible = 0,
    same = 0,
    different = 0,
    ambiguous = 0,
    incomplete = 0,
    missingDates = 0,
    active = 0;
  for (const c of cells) {
    merge(stock, c.stock);
    merge(cohort, c.cohort);
    merge(operating, c.operating);
    merge(closed, c.closed);
    merge(gaps, c.gaps);
    eligible += c.eligible;
    same += c.same;
    different += c.different;
    incomplete += c.incomplete;
    ambiguous += c.ambiguous;
    missingDates += c.missingDates;
    active += c.active;
  }
  const unknown = eligible - same - different;
  assert.ok(unknown >= ambiguous + incomplete);
  assert.ok(cohort.every((v, i) => i === 0 || v <= cohort[i - 1]));
  assert.equal(
    Object.values(gaps).reduce((a, b) => a + b, 0),
    same + different,
  );
  return {
    active,
    missingDates,
    stock,
    cohort,
    operating: tenure(operating),
    closed: tenure(closed),
    address: {
      eligible,
      same,
      different,
      unknown,
      ambiguous,
      incomplete,
      medianDays: same + different >= 10 ? median(gaps) : null,
    },
  };
}
function neighbors(features) {
  const pairs = new Map(),
    links = {};
  for (const f of features) {
    const id = f.properties.code ?? f.properties.id;
    const group = f.properties.parent ?? "top";
    links[id] = new Set();
    edges(f.geometry, (key) => {
      const k = group + ":" + key,
        other = pairs.get(k);
      if (other && other !== id) {
        links[id].add(other);
        links[other].add(id);
      } else pairs.set(k, id);
      return false;
    });
  }
  return Object.fromEntries(
    Object.entries(links).map(([k, v]) => [k, [...v].sort()]),
  );
}
const stationFiles = fs
  .readdirSync(root + "/subway")
  .filter((f) => f.endsWith("-ridership.json"));
const stationData = stationFiles.map((f) => read("subway/" + f));
const last = stationData.map((d) => d.months.at(-1)).sort()[0];
const railMonths = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(+last.slice(0, 4), +last.slice(5) - 12 + i, 1))
    .toISOString()
    .slice(0, 7),
);
const stations = stationData
  .flatMap((d, i) =>
    d.stations.map((st) => ({
      id: stationFiles[i] + ":" + st.id,
      routes: st.routes,
      name: st.label,
      coordinates: st.coordinates,
      months: railMonths.map((m) => st.months[m] ?? null),
    })),
  )
  .filter((s) => s.coordinates?.length === 2);
const facilities = [
  "schools",
  "culture-facilities",
  "traditional-markets",
  "hospitals",
].map((f) => read(f + ".geojson"));
const sgis = read("sgis-census/dong-economy-2024.json");
const all = read("regions-" + boundaryVersion + ".geojson").features;
const regions = {},
  audit = {};
let populationMonth, leafIds;
const profile = {
  ages: Array(9).fill(0),
  sizes: Array(5).fill(0),
  agePop: 0,
  households: 0,
  ageCount: 0,
  sizeCount: 0,
  total: 0,
};
for (const {
  properties: { id, name },
} of all) {
  const start = performance.now();
  const metrics = read("permit-metrics/" + id + ".json"),
    pop = read("population/" + id + ".json");
  const raw = JSON.parse(
    fs.readFileSync(path.join(process.argv[3] ?? "build/j2-raw", id + ".json")),
  );
  const dongs = read(
    "dongs/" + id + "-" + boundaryVersion + ".geojson",
  ).features;
  const areas = read(
    "sigungu/" + id + "-" + boundaryVersion + ".geojson",
  ).features;
  const codes = dongs.map((f) => f.properties.code);
  assert.equal(metrics.sourceAsOf, asOf);
  assert.equal(metrics.rulesVersion, rulesVersion);
  assert.equal(raw.sourceAsOf, asOf);
  assert.equal(raw.boundaryVersion, boundaryVersion);
  leafIds ??= metrics.leaves.map((l) => l.id);
  assert.deepEqual(raw.leafIds, leafIds);
  assert.deepEqual(
    metrics.leaves.map((l) => l.id),
    leafIds,
  );
  assert.equal(pop.boundaryVersion, boundaryVersion);
  populationMonth ??= pop.months.at(-1);
  assert.equal(pop.months.at(-1), populationMonth);
  const cells = {},
    work = [0, 0, 0];
  let population = 0,
    valid = 0;
  for (const code of codes) {
    for (const [leaf, tuple] of Object.entries(metrics.dongs[code]))
      merge((cells[leaf] ??= Array(12).fill(0)), tuple);
    const p = pop.rows[code].at(-1);
    population += p.population;
    profile.total++;
    if (p.ages && p.population > 0) {
      p.ages.forEach((n, i) => (profile.ages[Math.min(8, i)] += n));
      profile.agePop += p.population;
      profile.ageCount++;
    }
    if (p.householdSizes && p.households > 0) {
      merge(profile.sizes, p.householdSizes);
      profile.households += p.households;
      profile.sizeCount++;
    }
    const j = sgis.dongs[code];
    if (j?.[2] > 0) {
      merge(work, j);
      valid++;
    }
  }
  regions[id] = { name, cells, population, work, valid, count: codes.length };
  const locate = createPolygonLocator(dongs.map((f) => f.geometry));
  const byDong = Object.fromEntries(codes.map((c) => [c, {}]));
  function assign(list, key, coords) {
    for (const item of list) {
      const code = codes[locate(...coords(item))];
      if (code) (byDong[code][key] ??= []).push(item);
    }
  }
  assign(stations, "rail", (s) => s.coordinates);
  facilities.forEach((f, i) =>
    assign(f.features, i, (item) => item.geometry.coordinates),
  );
  const groups = DISPLAY_CATEGORIES.map((g) => [g.id, new Set(g.leafIds)]);
  const scopeRows = [
    ["region", id, codes],
    ...areas.map(({ properties: a }) => [
      "area",
      a.code,
      codes.filter((c) => (a.members ?? [a.code]).includes(c.slice(0, 5))),
    ]),
    ...codes.map((c) => ["dong", c, [c]]),
  ];
  const links = { ...neighbors(dongs), ...neighbors(areas) };
  for (const [level, code, keys] of scopeRows) {
    assert.ok(keys.length, code);
    const records = keys.flatMap((k) => Object.entries(raw.dongs[k] ?? {}));
    const summaries = { "": history(records.map(([, c]) => c)) };
    for (const [group, ids] of groups) {
      const subset = records.filter(([leaf]) => ids.has(leafIds[leaf]));
      if (subset.length) summaries[group] = history(subset.map(([, c]) => c));
    }
    const rail = keys.flatMap((k) => byDong[k].rail ?? []);
    const validRail = rail.filter((st) =>
      st.months.every((v) => v && v[2] > 0 && v[0] >= 0 && v[1] >= 0),
    );
    const transport = {
      total: rail.length,
      complete: validRail.length,
      months: railMonths,
      daily: railMonths.map((_, i) =>
        validRail.reduce((sum, s) => {
          const [a, b, n] = s.months[i];
          return sum + (a + b) / n;
        }, 0),
      ),
      stations: validRail.map((s) => ({
        id: s.id,
        routes: s.routes,
        name: s.name,
        months: s.months,
      })),
    };
    const places = facilities.map((f, i) => {
      const candidates = keys.flatMap((k) => byDong[k][i] ?? []);
      return {
        date: f.referenceDate,
        count: candidates.length,
        items: candidates
          .slice(0, level === "dong" ? undefined : 3)
          .map((item) => ({
            name: item.properties.name,
            coordinates: item.geometry.coordinates,
          })),
      };
    });
    const result = {
      scopeLevel: level,
      scopeCode: code,
      regionId: id,
      months: raw.months,
      summaries,
      transport,
      places,
      neighbors: links[code] ?? [],
      coverage: keys.length,
    };
    write(id + "/" + level + "-" + code + ".json", result);
    if (level === "region") {
      const db = Object.values(cells).reduce((s, t) => s + t[0], 0);
      audit[id] = {
        db,
        csv: summaries[""].active,
        unassigned: metrics.audit.unassignedRows,
        rail: rail.length,
        complete: validRail.length,
      };
    }
  }
  const sizes = Object.entries(files).filter(([k]) => k.startsWith(id + "/"));
  console.log(
    id,
    sizes.length,
    sizes.reduce((n, [, v]) => n + v.bytes, 0),
    gzipSync(fs.readFileSync(path.join(out, id, "region-" + id + ".json")))
      .length,
    Math.round(performance.now() - start),
    Math.round(process.memoryUsage().rss / 1048576),
  );
}
write("benchmarks.json", {
  populationMonth,
  leafIds,
  regions,
  profile,
  sgisYear: sgis.year,
  neighbors: neighbors(all),
});
assert.equal(Object.keys(regions).length, 16);
const rootHash = createHash("sha256")
  .update(JSON.stringify(files))
  .digest("hex");
fs.writeFileSync(
  path.join(out, "manifest.json"),
  JSON.stringify({ ...header, rootHash, files, audit }),
);
console.log("release", out, rootHash);
