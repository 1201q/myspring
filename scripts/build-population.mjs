import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  parseCsv,
  monthKeys,
  sourceRows,
  matchPopulationRow,
  populationSourceBoundaries,
  combinePopulationRows,
} from "./population-source.mjs";

const months = monthKeys(
  process.argv[2] ?? "2008-01",
  process.argv[3] ?? "2026-11",
);
const output = new URL("../frontend/public/data/population/", import.meta.url);
const cache = new URL("../data/population-source/", import.meta.url);
const codeTransitions = JSON.parse(
  await readFile(
    new URL("./population-code-transitions.json", import.meta.url),
  ),
);
const transitions = Object.values(codeTransitions).sort((a, b) =>
  b.effectiveDate.localeCompare(a.effectiveDate),
);
await mkdir(cache, { recursive: true });
await mkdir(output, { recursive: true });
const boundarySource = JSON.parse(
  await readFile(
    new URL("../frontend/public/data/dongs/source.json", import.meta.url),
  ),
);
const boundaryDate = boundarySource.version.replace(
  /^(\d{4})(\d{2})(\d{2})$/,
  "$1-$2-$3",
);
const withinMonths = (month, { fromMonth, throughMonth }) =>
  (!fromMonth || month >= fromMonth) && (!throughMonth || month <= throughMonth);
const regions = await Promise.all(
  boundarySource.assets.map(async (asset) => ({
    id: asset.regionId,
    features: JSON.parse(
      await readFile(
        new URL(
          `../frontend/public/data/dongs/${asset.filename}`,
          import.meta.url,
        ),
      ),
    ).features,
  })),
);
const datasets = new Map(
  regions.map((region) => [
    region.id,
    {
      version: 1,
      regionId: region.id,
      boundaryVersion: boundarySource.version,
      months,
      rows: {},
    },
  ]),
);
const sources = [];
const cachedNames = new Set(await readdir(cache));
const batchByMonth = new Map();
for (const filename of cachedNames) {
  const match =
    /^batch-(\d{4}-\d{2})-(\d{4}-\d{2})-(downloadCsv(?:Age|Etc)?\.do)\.csv$/.exec(
      filename,
    );
  if (!match) continue;
  const [, from, to, endpoint] = match;
  const batchMonths = monthKeys(from, to);
  for (const month of batchMonths) {
    const key = `${month}-${endpoint}`;
    const existing = batchByMonth.get(key);
    if (!existing || batchMonths.length > existing.length) {
      batchByMonth.set(key, { filename, length: batchMonths.length });
    }
  }
}
const parsedSources = new Map();
async function loadSource(endpoint, month) {
  const key = `${month}-${endpoint}`;
  const monthly = `${key}.csv`;
  const filename = cachedNames.has(monthly)
    ? monthly
    : (batchByMonth.get(key)?.filename ?? monthly);
  const cached = parsedSources.get(endpoint);
  if (cached?.filename === filename) {
    sources.push({ month, endpoint, filename, ...cached.integrity });
    return cached;
  }
  let bytes;
  try {
    bytes = await readFile(new URL(filename, cache));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const [year, mm] = month.split("-");
    const body =
      endpoint === "downloadCsvEtc.do"
        ? new URLSearchParams({
            sltOrgType: "1",
            sltOrgLvl1: "A",
            sltOrgLvl2: "",
            sltUndefType: "",
            searchYearStart: year,
            searchMonthStart: mm,
            searchYearEnd: year,
            searchMonthEnd: mm,
            sltOrderType: "1",
            sltOrderValue: "ASC",
            category: "households",
            state: "3",
          })
        : new URLSearchParams({
            sltOrgType: "1",
            sltOrgLvl1: "A",
            sltOrgLvl2: "",
            gender: "gender",
            sum: "sum",
            generation: "generation",
            genderPer: "genderPer",
            sltUndefType: "",
            searchYearStart: year,
            searchMonthStart: mm,
            searchYearEnd: year,
            searchMonthEnd: mm,
            sltOrderType: "1",
            sltOrderValue: "ASC",
            sltArgTypes: "10",
            sltArgTypeA: "0",
            sltArgTypeB: "100",
            category: "month",
            state: "3",
          });
    const response = await fetch(
      `https://jumin.mois.go.kr/${endpoint}?searchYearMonth=month&xlsStats=3`,
      { method: "POST", body, signal: AbortSignal.timeout(120000) },
    );
    assert.ok(response.ok, `${month}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length > 100000, `${month}: CSV download too small`);
    assert.ok(
      new TextDecoder("euc-kr").decode(bytes).startsWith('"행정구역"'),
      "Unexpected source format",
    );
    await writeFile(new URL(filename, cache), bytes);
  }
  const integrity = {
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const table = parseCsv(new TextDecoder("euc-kr").decode(bytes));
  sources.push({ month, endpoint, filename, ...integrity });
  const parsed = { filename, table, integrity };
  parsedSources.set(endpoint, parsed);
  return parsed;
}
const coverage = [];
const partialRows = [];
for (const month of months) {
  // Keep official download requests sequential and cache originals for repeat builds.
  const ageSource = await loadSource("downloadCsvAge.do", month);
  const householdSource = await loadSource("downloadCsv.do", month);
  const householdSizeSource = await loadSource("downloadCsvEtc.do", month);
  const age = sourceRows(ageSource.table, month, "age", {
    strictAgeSum: false,
    batch: ageSource.filename.startsWith("batch-"),
  });
  const households = sourceRows(householdSource.table, month, "households", {
    batch: householdSource.filename.startsWith("batch-"),
  });
  const householdSizes = sourceRows(
    householdSizeSource.table,
    month,
    "householdSizes",
    {
      batch: householdSizeSource.filename.startsWith("batch-"),
    },
  );
  const previousAreas = transitions.filter(
    (transition) =>
      transition.areas &&
      transition.effectiveDate <= boundaryDate &&
      month < transition.effectiveDate.slice(0, 7) &&
      withinMonths(month, transition),
  );
  const laterAreas = transitions
    .filter(
      (transition) =>
        transition.successors &&
        transition.effectiveDate > boundaryDate &&
        month >= transition.effectiveDate.slice(0, 7) &&
        withinMonths(month, transition),
    )
    .reverse()
    .map(({ successors }) => ({ areas: successors }));
  const sourceTransitions = [...previousAreas, ...laterAreas];
  const matchedSourceCodes = new Set();
  for (const region of regions) {
    const dataset = datasets.get(region.id);
    const missing = [];
    let matched = 0;
    let withAge = 0;
    let withHouseholds = 0;
    let withHouseholdSizes = 0;
    let matchedViaCodeChange = 0;
    for (const feature of region.features) {
      const code = feature.properties.code;
      const sourceAreas = populationSourceBoundaries(
        feature.properties,
        sourceTransitions,
      );
      const input = sourceAreas.map(({ code, fullName }) => ({
        code,
        row: matchPopulationRow(
          fullName,
          age.get(code),
          households.get(code),
          householdSizes.get(code),
        ),
      }));
      const row = combinePopulationRows(input.map((entry) => entry.row));
      if (row) {
        for (const { code: sourceCode } of input) {
          assert.ok(
            !matchedSourceCodes.has(sourceCode),
            `${month}: source ${sourceCode} matched twice`,
          );
          matchedSourceCodes.add(sourceCode);
        }
        matched++;
        if (sourceAreas.length !== 1 || sourceAreas[0].code !== code)
          matchedViaCodeChange++;
        if (row.ages) withAge++;
        if (row.households !== null) withHouseholds++;
        if (row.householdSizes) withHouseholdSizes++;
        if (
          row.ages === null ||
          row.households === null ||
          row.householdSizes === null
        ) {
          partialRows.push({
            month,
            code,
            regionId: region.id,
            sourceAreas: sourceAreas.map(({ code }) => {
              const a = age.get(code),
                h = households.get(code),
                s = householdSizes.get(code);
              return {
                code,
                ageTotal: a?.total ?? null,
                ageSum: a?.ages.reduce((sum, count) => sum + count, 0) ?? null,
                householdTotal: h?.total ?? null,
                householdSizeTotal: s?.total ?? null,
                householdSizeSum:
                  s?.householdSizes?.reduce((sum, count) => sum + count, 0) ??
                  null,
              };
            }),
            ageConflict: row.ageConflict ?? false,
            householdSizeConflict: row.householdSizeConflict ?? false,
            hasAges: row.ages !== null,
            hasHouseholds: row.households !== null,
            hasHouseholdSizes: row.householdSizes !== null,
          });
        }
      }
      (dataset.rows[code] ??= []).push(row);
      if (!row) missing.push(code);
    }
    coverage.push({
      month,
      regionId: region.id,
      matched,
      withAge,
      withHouseholds,
      withHouseholdSizes,
      ...(matchedViaCodeChange ? { matchedViaCodeChange } : {}),
      total: region.features.length,
      missing,
    });
  }
  console.log(
    `${month}: ${age.size} age rows, ${households.size} household rows, ${householdSizes.size} household-size rows`,
  );
}
const assets = [];
for (const [id, dataset] of datasets) {
  const filename = `${id}.json`;
  const bytes = JSON.stringify(dataset) + "\n";
  await writeFile(new URL(filename, output), bytes);
  assets.push({
    regionId: id,
    filename,
    bytes: Buffer.byteLength(bytes),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
}
await writeFile(
  new URL("source.json", output),
  JSON.stringify(
    {
      version: 1,
      months,
      boundaryVersion: boundarySource.version,
      source: "행정안전부 주민등록 인구통계",
      urls: [
        "https://jumin.mois.go.kr/ageStatMonth.do",
        "https://jumin.mois.go.kr/statMonth.do",
        "https://jumin.mois.go.kr/etcStatHouseholds.do",
      ],
      registration: "전체(거주자·거주불명자·재외국민), 외국인 제외",
      join: "Exact 10-digit administrative code and normalized full name. Use documented equivalent areas before or after the boundary date. Sum all component rows when the same territory spans multiple reporting areas.",
      codeTransitions: Object.fromEntries(
        Object.entries(codeTransitions).map(
          ([
            region,
            { effectiveDate, fromMonth, throughMonth, source, attachment, sha256, attachments },
          ]) => [
            region,
            { effectiveDate, fromMonth, throughMonth, source, attachment, sha256, attachments },
          ],
        ),
      ),
      ageBands: [
        "0~9",
        "10~19",
        "20~29",
        "30~39",
        "40~49",
        "50~59",
        "60~69",
        "70~79",
        "80~89",
        "90~99",
        "100+",
      ],
      householdSizeBands: ["1인", "2인", "3인", "4인", "5인+"],
      sources,
      assets,
      coverage,
      partialRows,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Published ${assets.length} regions, ${months.length} months`);
