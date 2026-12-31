package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class SiteHistoryAnalyzerTests {
  private static final LocalDate TODAY = LocalDate.of(2026, 12, 31);

  private static MapQueryService.Item item(
      long id,
      String categoryId,
      String name,
      String businessType,
      String roadAddress,
      String lotAddress,
      LocalDate permittedAt,
      LocalDate closedAt,
      double lon,
      double lat) {
    return new MapQueryService.Item(
        id,
        categoryId,
        name,
        businessType,
        roadAddress,
        lotAddress,
        permittedAt,
        closedAt,
        lon,
        lat,
        "CONVERTED",
        null);
  }

  @Test
  void parses_building_keys_and_floor_room_units() {
    var a =
        SiteHistoryAnalyzer.parseAddress(
            "서울특별시 강남구 테헤란로 152, 1층 101호 (역삼동, 강남파이낸스센터)",
            "서울특별시 강남구 역삼동 737번지 1층 101호");
    var b =
        SiteHistoryAnalyzer.parseAddress(
            "서울 강남구 테헤란로 152 지하1층 B102호",
            "서울 강남구 역삼동 737");

    assertEquals("서울강남구테헤란로152", a.roadBuildingKey());
    assertEquals("서울강남구역삼동737", a.lotBuildingKey());
    assertEquals("1F", a.unit().floor());
    assertEquals("101호", a.unit().room());
    assertEquals("1층 101호", a.unit().label());

    assertEquals(a.roadBuildingKey(), b.roadBuildingKey());
    assertEquals("B1", b.unit().floor());
    assertEquals("B102호", b.unit().room());
    assertEquals("지하1층 B102호", b.unit().label());
    assertEquals(SiteHistoryAnalyzer.UnitMatch.DIFFERENT_UNIT, SiteHistoryAnalyzer.matchUnit(a.unit(), b.unit()));
  }

  @Test
  void filters_out_adjacent_building_and_lifecycle_noise() {
    var target =
        item(
            10,
            "rest_cafes",
            "봄카페",
            "커피숍",
            "서울특별시 마포구 양화로 45, 1층 101호",
            "서울특별시 마포구 합정동 392-1 1층 101호",
            LocalDate.of(2024, 6, 1),
            null,
            126.9135,
            37.5495);
    var prevSameUnit =
        item(
            9,
            "general_restaurants",
            "합정치킨",
            "호프/통닭",
            "서울특별시 마포구 양화로 45, 1층 101호",
            "서울특별시 마포구 합정동 392-1",
            LocalDate.of(2021, 1, 1),
            LocalDate.of(2024, 4, 15),
            126.91352,
            37.54951);
    var temporaryPopup =
        item(
            8,
            "rest_cafes",
            "합정 팝업(한시)",
            "커피숍",
            "서울특별시 마포구 양화로 45, 1층 101호",
            null,
            LocalDate.of(2024, 5, 1),
            LocalDate.of(2024, 5, 20),
            126.9135,
            37.5495);
    var sameDayCancel =
        item(
            7,
            "general_restaurants",
            "정정식당",
            "한식",
            "서울특별시 마포구 양화로 45, 1층 101호",
            null,
            LocalDate.of(2024, 5, 25),
            LocalDate.of(2024, 5, 25),
            126.9135,
            37.5495);
    var adjacentBuilding =
        item(
            6,
            "general_restaurants",
            "옆건물식당",
            "한식",
            "서울특별시 마포구 양화로 47, 1층 101호",
            "서울특별시 마포구 합정동 392-2",
            LocalDate.of(2020, 1, 1),
            LocalDate.of(2024, 5, 10),
            126.91355,
            37.54952);

    var history =
        SiteHistoryAnalyzer.analyze(
            target, List.of(target, prevSameUnit, temporaryPopup, sameDayCancel, adjacentBuilding), TODAY);

    assertEquals(2, history.summary().totalCount());
    assertEquals(1, history.summary().activeCount());
    assertEquals(1, history.summary().closedCount());
    assertEquals(2, history.summary().excludedNoiseCount());
    assertNotNull(history.previousBusiness());
    assertEquals(9L, history.previousBusiness().id());
    assertEquals("SAME_UNIT", history.previousBusiness().matchScope());
    assertFalse(history.previousBusiness().possibleTransfer());
    assertNotNull(history.unitSummary());
    assertEquals("1층 101호", history.unitSummary().unitLabel());
    assertEquals(2, history.unitSummary().totalCount());
  }

  @Test
  void prefers_recent_building_closure_over_stale_unit_match_and_detects_possible_transfer() {
    var target =
        item(
            20,
            "rest_cafes",
            "마포커피",
            "커피숍",
            "서울특별시 마포구 독막로 10, 1층 101호",
            null,
            LocalDate.of(2025, 3, 1),
            null,
            126.92,
            37.548);
    var staleSameUnit =
        item(
            18,
            "bakeries",
            "옛날마카롱",
            "제과점영업",
            "서울특별시 마포구 독막로 10, 1층 101호",
            null,
            LocalDate.of(2020, 1, 1),
            LocalDate.of(2022, 6, 1),
            126.92,
            37.548);
    var recentNoUnit =
        item(
            19,
            "rest_cafes",
            "마포커피",
            "커피숍",
            "서울특별시 마포구 독막로 10",
            null,
            LocalDate.of(2022, 8, 1),
            LocalDate.of(2025, 2, 20),
            126.92,
            37.548);

    var history =
        SiteHistoryAnalyzer.analyze(target, List.of(target, staleSameUnit, recentNoUnit), TODAY);

    assertNotNull(history.previousBusiness());
    assertEquals(19L, history.previousBusiness().id());
    assertEquals("SAME_BUILDING", history.previousBusiness().matchScope());
    assertTrue(history.previousBusiness().possibleTransfer());
  }
}
