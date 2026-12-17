import assert from "node:assert/strict";

// Source typography differs, but administrative codes must still match exactly.
export function canonicalAreaName(value) {
  return value
    .replace(/^세종특별자치시\s+세종시\s+/, "세종특별자치시 ")
    .replace(/[·ㆍ.,]/g, "")
    .replace(/\s+/g, "");
}

export function areaNamesMatch(source, boundary) {
  const a = canonicalAreaName(source),
    b = canonicalAreaName(boundary);
  return a === b || a.replace(/제(?=\d+동$)/, "") === b;
}

export function populationSourceBoundaries(boundary, transitions) {
  let areas = [boundary];
  for (const { areas: changedAreas } of transitions) {
    areas = areas.flatMap((area) => {
      const change = changedAreas[area.code];
      return change && areaNamesMatch(change.name, area.fullName)
        ? change.sources.map(([code, fullName]) => ({ code, fullName }))
        : [area];
    });
  }
  return areas;
}

export function combinePopulationRows(rows) {
  if (!rows.length || rows.some((row) => row === null)) return null;
  if (rows.length === 1) return rows[0];
  const population = rows.reduce((sum, row) => sum + row.population, 0);
  const households = rows.every((row) => row.households !== null)
    ? rows.reduce((sum, row) => sum + row.households, 0)
    : null;
  const ages = rows.every((row) => row.ages)
    ? rows[0].ages.map((_, i) =>
        rows.reduce((sum, row) => sum + row.ages[i], 0),
      )
    : null;
  const householdSizes = rows.every((row) => row.householdSizes)
    ? rows[0].householdSizes.map((_, i) =>
        rows.reduce((sum, row) => sum + row.householdSizes[i], 0),
      )
    : null;
  const ageSources = rows.filter(
    (row) => row.populationSource === "age",
  ).length;
  return {
    population,
    households,
    ages,
    householdSizes,
    aggregated: true,
    ...(rows.some((row) => row.ageConflict) ? { ageConflict: true } : {}),
    ...(rows.some((row) => row.householdSizeConflict)
      ? { householdSizeConflict: true }
      : {}),
    ...(ageSources
      ? { populationSource: ageSources === rows.length ? "age" : "mixed" }
      : {}),
  };
}

export function monthKeys(from, to) {
  const index = (value) => {
    assert.match(value, /^\d{4}-(0[1-9]|1[0-2])$/);
    const [year, month] = value.split("-").map(Number);
    return year * 12 + month - 1;
  };
  const start = index(from),
    end = index(to);
  assert.ok(start <= end && end - start < 1200, "Invalid month range");
  return Array.from(
    { length: end - start + 1 },
    (_, i) =>
      `${Math.floor((start + i) / 12)}-${String(((start + i) % 12) + 1).padStart(2, "0")}`,
  );
}

export function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(cell.replace(/\r$/, ""));
      cell = "";
      if (c === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  assert.ok(!quoted, "Unclosed CSV quote");
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

export function sourceRows(
  table,
  month,
  kind,
  { strictAgeSum = true, batch = false } = {},
) {
  const [header, ...rows] = table;
  const [year, mm] = month.split("-");
  const prefix = `${year}년${mm}월_`;
  const column = (name) => {
    const i = header.indexOf(prefix + name);
    assert.ok(i >= 0, `Missing column: ${prefix + name}`);
    return i;
  };
  const totalColumn = column(
    kind === "age"
      ? "계_총인구수"
      : kind === "householdSizes"
        ? "전체세대"
        : "총인구수",
  );
  const fields =
    kind === "age"
      ? Array.from({ length: 11 }, (_, i) =>
          column(i === 10 ? "계_100세 이상" : `계_${i * 10}~${i * 10 + 9}세`),
        )
      : kind === "householdSizes"
        ? Array.from({ length: 10 }, (_, i) =>
            column(i === 9 ? "10인이상세대" : `${i + 1}인세대`),
          )
        : [column("세대수")];
  const number = (raw, allowNegative = false) => {
    assert.ok(raw?.trim(), "Blank numeric value");
    const value = Number(raw.replaceAll(",", "").trim());
    assert.ok(
      Number.isSafeInteger(value) && (allowNegative || value >= 0),
      `Invalid count: ${raw}`,
    );
    return value;
  };
  const result = new Map();
  for (const row of rows) {
    assert.equal(row.length, header.length, "CSV column count mismatch");
    if (batch && [totalColumn, ...fields].every((i) => !row[i].trim()))
      continue;
    const match = row[0].match(/^(.*?)\((\d{10})\)$/);
    assert.ok(match, `Invalid administrative area: ${row[0]}`);
    const [, rawName, code] = match;
    assert.ok(!result.has(code), `Duplicate code: ${code}`);
    const allowNegative = kind === "householdSizes";
    const total = number(row[totalColumn], allowNegative);
    const values = fields.map((i) => number(row[i], allowNegative));
    if (kind === "age" && strictAgeSum)
      assert.equal(
        values.reduce((a, b) => a + b, 0),
        total,
        `Age sum mismatch: ${code}`,
      );
    const invalidHouseholdSizes =
      kind === "householdSizes" &&
      (total < 0 || values.some((value) => value < 0));
    const householdSizes =
      kind === "householdSizes"
        ? invalidHouseholdSizes
          ? null
          : [
              values[0],
              values[1],
              values[2],
              values[3],
              values.slice(4).reduce((a, b) => a + b, 0),
            ]
        : null;
    result.set(code, {
      name: rawName.trim().replace(/\s+/g, " "),
      total,
      ...(kind === "age"
        ? { ages: values }
        : kind === "householdSizes"
          ? { householdSizes }
          : { households: values[0] }),
    });
  }
  assert.ok(result.size > 0, "Empty source");
  return result;
}

export function matchPopulationRow(
  boundaryName,
  age,
  households,
  householdSizes = null,
) {
  const ageRow = age && areaNamesMatch(age.name, boundaryName) ? age : null;
  const householdRow =
    households && areaNamesMatch(households.name, boundaryName)
      ? households
      : null;
  const householdSizeRow =
    householdSizes && areaNamesMatch(householdSizes.name, boundaryName)
      ? householdSizes
      : null;
  if (!ageRow && !householdRow) return null;

  const population = householdRow?.total ?? ageRow.total;
  const householdCount = householdRow?.households ?? null;
  const ageConflict =
    ageRow &&
    (ageRow.total !== population ||
      ageRow.ages.reduce((sum, count) => sum + count, 0) !== ageRow.total);
  const householdSizeConflict =
    householdSizeRow &&
    (householdCount === null ||
      householdSizeRow.householdSizes === null ||
      householdSizeRow.total !== householdCount ||
      householdSizeRow.householdSizes.reduce((sum, count) => sum + count, 0) !==
        householdSizeRow.total);
  return {
    population,
    households: householdCount,
    ages: ageConflict ? null : (ageRow?.ages ?? null),
    householdSizes: householdSizeConflict
      ? null
      : (householdSizeRow?.householdSizes ?? null),
    ...(ageConflict ? { ageConflict: true } : {}),
    ...(householdSizeConflict ? { householdSizeConflict: true } : {}),
    ...(!householdRow ? { populationSource: "age" } : {}),
  };
}
