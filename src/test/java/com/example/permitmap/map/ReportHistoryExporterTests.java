package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class ReportHistoryExporterTests {
  private final ReportHistoryExporter exporter = new ReportHistoryExporter(LocalDate.of(2026,12,9));
  private final ReportHistoryExporter.Cell cell = exporter.cell("seoul","1111060000",0);
  private void add(String start, String end, String id, String road) {
    exporter.accept("seoul","1111060000",0,LocalDate.parse(start),end==null?null:LocalDate.parse(end),
        end==null?"영업/정상":"폐업","",road,id);
  }

  @Test void anniversarySurvivesButClosingMonthEndDoesNot() {
    add("2019-11-30","2024-11-30","a","");
    add("2019-11-30","2019-12-10","b","");
    add("2019-11-30","2019-11-30","c","");
    add("1980-01-01",null,"d","");
    exporter.accept("seoul","1111060000",0,LocalDate.of(2019,1,1),null,"폐업","","","");
    assertArrayEquals(new int[]{1,1,1,1,1,1},cell.cohort);
    assertEquals(2,cell.stock[95]);
    assertEquals(1,cell.stock[96]);
    assertEquals(1,cell.active);
    assertEquals(1,cell.missingDates);
    assertEquals(1,cell.closed.get(60));
  }

  @Test void addressWindowAndIncompleteUnits() {
    add("2018-01-01","2023-01-01","a","테스트로 1 2층 201호");
    add("2024-01-01",null,"b","테스트로 1 2층 201호");
    add("2018-01-01","2023-01-01","c","테스트로 1");
    add("2018-01-01","2026-01-01","d","");
    exporter.match();
    assertEquals(2,cell.eligible);
    assertEquals(1,cell.incomplete);
    assertEquals(1,cell.same);
    assertEquals(1,cell.gaps.get(365));
  }

  @Test void rejectsSharedSuccessorTiesAndSameId() {
    String road="테스트로 1 2층 201호";
    add("2018-01-01","2023-01-01","a",road);
    add("2019-01-01","2023-01-02","b",road);
    add("2023-05-01",null,"c",road);
    add("2018-01-01","2023-01-01","d",road+"A");
    add("2023-02-01",null,"e",road+"A");
    add("2023-02-01",null,"f",road+"A");
    add("2018-01-01","2023-01-01","g",road+"B");
    add("2023-05-01",null,"g",road+"B");
    exporter.match();
    assertEquals(3,cell.ambiguous);
    assertEquals(0,cell.same);
  }
}
