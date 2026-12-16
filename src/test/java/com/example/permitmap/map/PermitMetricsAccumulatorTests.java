package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PermitMetricsAccumulatorTests {
  @Test
  void computes_stock_trailing12m_right_censored_survival_cohorts_and_tenure() {
    LocalDate asOf = LocalDate.of(2026, 11, 4);
    var acc = new PermitMetricsAccumulator(asOf, 2, 3);

    // 1. Pre-1990 active store: counts in Stock + tenure, NOT in recent 5y survival cohorts or 12m open
    acc.record(0, 0, LocalDate.of(1985, 5, 1), null, "영업/정상");

    // 2. Opened 6 months ago, active: counts in Stock, open12m, tenure; right-censored out of 1/3/5y cohorts
    acc.record(0, 0, LocalDate.of(2026, 5, 4), null, "영업/정상");

    // 3. Opened 2 years ago, active: counts in Stock, tenure, 1y cohort (survived); right-censored out of 3/5y
    acc.record(0, 0, LocalDate.of(2024, 11, 4), null, "영업/정상");

    // 4. Opened 2 years ago, closed after 10 months: NOT active, 1y cohort (did NOT survive)
    acc.record(0, 0, LocalDate.of(2024, 11, 4), LocalDate.of(2025, 9, 4), "폐업");

    // 5. Opened 4 years ago, closed 6 months ago (survived 3.5 years): NOT active, close12m, 1y survived, 3y survived
    acc.record(0, 0, LocalDate.of(2022, 11, 4), LocalDate.of(2026, 5, 4), "폐업");

    // 6. Opened 6 years ago (2020-11-04), closed at exact 5-year mark (2025-11-04):
    //    In 3y cohort (2018-11-05..2023-11-04) -> survived; in 5y cohort (2016-11-05..2021-11-04) -> survived;
    //    NOT in 1y cohort (2020-11-05..2025-11-04 -> 2020-11-04 is excluded!).
    //    closedOn == trailingStart (2025-11-04) is NOT after trailingStart -> not in close12m.
    acc.record(0, 0, LocalDate.of(2020, 11, 4), LocalDate.of(2025, 11, 4), "폐업");

    // 7. Closed status with missing close date: MUST NOT count as active or in survival cohorts!
    acc.record(0, 0, LocalDate.of(2022, 1, 1), null, "폐업");

    // 8. Unassigned dong (-1) still accumulates into unassigned slot (dongCount == 2)
    acc.record(-1, 1, LocalDate.of(2025, 12, 1), null, "영업/정상");

    long[] t = acc.tuple(0, 0);
    // [active, open12m, close12m, c1, s1, c3, s3, c5, s5, tenureSumMonths, tenureCount]
    assertEquals(3, t[0], "active stock");
    assertEquals(1, t[1], "open12m");
    assertEquals(1, t[2], "close12m");
    assertEquals(3, t[3], "1y cohort (#3, #4, #5)");
    assertEquals(2, t[4], "1y survived (#3, #5)");
    assertEquals(2, t[5], "3y cohort (#5, #6)");
    assertEquals(2, t[6], "3y survived (#5, #6)");
    assertEquals(1, t[7], "5y cohort (#6)");
    assertEquals(1, t[8], "5y survived (#6)");
    assertEquals(3, t[10], "tenureCount");
    // #1: 498m, #2: 6m, #3: 24m -> 528m
    assertEquals(498 + 6 + 24, t[9], "tenureSumMonths");

    assertEquals(1, acc.tuple(2, 1)[0], "unassigned active");
    assertEquals(1, acc.audit().closedDateUnknownRows());
    assertEquals(1, acc.audit().pre1990ActiveRows());
    assertEquals(7, acc.audit().assignedRows());
    assertEquals(1, acc.audit().unassignedRows());
  }

  @Test
  void excludes_same_day_cancels_and_temporary_permits_while_tracking_temp12m() {
    LocalDate asOf = LocalDate.of(2026, 11, 4);
    var acc = new PermitMetricsAccumulator(asOf, 1, 2);

    // 1. 0-day clerical cancellation -> excluded from everything
    acc.record(0, 0, LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 1), "폐업", "오신고식당", false);

    // 2. 4-day festival booth (like Gunsan 2026-10-29 ~ 2026-11-01) -> excluded from open12m/close12m/cohorts, counted in temp12m
    acc.record(0, 0, LocalDate.of(2026, 10, 29), LocalDate.of(2026, 11, 1), "폐업", "고군산", false);

    // 3. Explicit (한시적) still active -> excluded from Stock & cohorts, counted in temp12m
    acc.record(0, 0, LocalDate.of(2026, 10, 20), null, "영업/정상", "오볼리토(한시적)", false);

    // 4. Active shop opened 10 days ago with normal name -> NOT temporary! Counts in Stock + open12m
    acc.record(0, 0, LocalDate.of(2026, 10, 25), null, "영업/정상", "축제김밥", false);

    // 5. 46-day closed store (just over 45d threshold) -> normal closed store, counts in open12m + close12m
    acc.record(0, 0, LocalDate.of(2026, 8, 1), LocalDate.of(2026, 9, 16), "폐업", "짧은식당", true);

    long[] t = acc.tuple(0, 0);
    assertEquals(1, t[0], "only normal active store (#4) counts in Stock");
    assertEquals(2, t[1], "open12m includes #4 and #5, excludes 0d and temporary");
    assertEquals(1, t[2], "close12m includes #5 only");
    assertEquals(2, t[11], "temp12m tracks recent temporary permits (#2, #3)");
    assertEquals(1, acc.audit().sameDayCancelRows());
    assertEquals(2, acc.audit().temporaryRows());
    assertEquals(1, acc.audit().brandReclassifiedRows());
  }

  @Test
  void polygon_locator_matches_holes_islands_and_shared_edges(@TempDir Path dir) throws Exception {
    String geojson =
        """
        {
          "type": "FeatureCollection",
          "features": [
            {
              "type": "Feature",
              "properties": { "code": "1101053000", "name": "A동", "fullName": "서울 종로구 A동", "boundaryVersion": "20261001" },
              "geometry": {
                "type": "Polygon",
                "coordinates": [
                  [[0,0],[1,0],[1,1],[0,1],[0,0]],
                  [[0.2,0.2],[0.4,0.2],[0.4,0.4],[0.2,0.4],[0.2,0.2]]
                ]
              }
            },
            {
              "type": "Feature",
              "properties": { "code": "1101054000", "name": "B동", "fullName": "서울 종로구 B동", "boundaryVersion": "20261001" },
              "geometry": {
                "type": "MultiPolygon",
                "coordinates": [
                  [[[1,0],[2,0],[2,1],[1,1],[1,0]]],
                  [[[3,0],[4,0],[4,1],[3,1],[3,0]]]
                ]
              }
            }
          ]
        }
        """;
    Path file = dir.resolve("test.geojson");
    Files.writeString(file, geojson);
    var locator = DongPolygonLocator.load("test", file);
    assertEquals("20261001", locator.boundaryVersion());
    assertEquals(0, locator.locate(0.1, 0.1));
    assertEquals(-1, locator.locate(0.3, 0.3)); // hole
    assertEquals(1, locator.locate(1.5, 0.5));
    assertEquals(1, locator.locate(3.5, 0.5));
    assertEquals(0, locator.locate(1.0, 0.5)); // shared border -> first dong
    assertEquals(-1, locator.locate(5.0, 5.0));
    assertEquals(-1, locator.locate(Double.NaN, 0.5));
  }
}
