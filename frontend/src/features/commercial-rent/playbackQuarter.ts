import { monthIndex } from "../playback/playbackSeries.ts";

const PERIODS = [
  {
    start: [2019, 1],
    end: [2019, 4],
    rent: { complex: "A_2024_00268", small: "A_2024_00267", large: "A_2024_00266" },
    vacancy: { complex: null, small: "A_2024_00246", large: "A_2024_00245" },
  },
  {
    start: [2020, 1],
    end: [2020, 4],
    rent: { complex: "A_2024_00272", small: "A_2024_00271", large: "A_2024_00270" },
    vacancy: { complex: null, small: "A_2024_00249", large: "A_2024_00248" },
  },
  {
    start: [2021, 1],
    end: [2021, 4],
    rent: { complex: "A_2024_00276", small: "A_2024_00275", large: "A_2024_00274" },
    vacancy: { complex: null, small: "A_2024_00252", large: "A_2024_00251" },
  },
  {
    start: [2022, 1],
    end: [2024, 2],
    rent: { complex: "A_2024_00280", small: "A_2024_00279", large: "A_2024_00278" },
    vacancy: { complex: "A_2024_00256", small: "A_2024_00255", large: "A_2024_00254" },
  },
  {
    start: [2024, 3],
    end: [2026, 2],
    rent: { complex: "T244913134948657", small: "T248223134698125", large: "T244363134858603" },
    vacancy: { complex: "T243283134931290", small: "T241833134686576", large: "T249633134845544" },
  },
] as const;
export const QUARTERS = PERIODS.flatMap((period) => {
  const [startYear, startQuarter] = period.start;
  const [endYear, endQuarter] = period.end;
  const length = (endYear - startYear) * 4 + endQuarter - startQuarter + 1;
  return Array.from({ length }, (_, index) => {
    const offset = startQuarter - 1 + index;
    const year = startYear + Math.floor(offset / 4);
    const number = (offset % 4) + 1;
    return {
      id: `${year}q${number}` as const,
      label: `${year}년 ${number}분기`,
      start: monthIndex(year, number * 3 - 2),
      period,
    };
  });
});

/** Survey quarters start on the first month of each calendar quarter. */
export function playbackQuarter(month: number | null) {
  if (month === null) return null;
  const index = QUARTERS.findLastIndex(({ start }) => start <= month);
  if (index < 0) return null;
  return { index, latest: month >= QUARTERS[index].start + 3 };
}
