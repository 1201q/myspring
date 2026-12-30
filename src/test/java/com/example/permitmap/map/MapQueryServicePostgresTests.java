package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest
@EnabledIfSystemProperty(
    named = "spring.datasource.driver-class-name",
    matches = "org.postgresql.Driver")
class MapQueryServicePostgresTests {

  private static final String RUN_ID = "run-search-pg-test";
  private static final String CATEGORY_ID = "rest_cafes";
  private static final String HASH = "a".repeat(64);

  @Autowired JdbcTemplate jdbc;
  @Autowired MapQueryService mapQueryService;

  private int seq = 0;

  @BeforeEach
  void reset() {
    String url =
        jdbc.execute(
            (org.springframework.jdbc.core.ConnectionCallback<String>)
                connection -> connection.getMetaData().getURL());
    if (url == null
        || !url.matches("jdbc:postgresql://127\\.0\\.0\\.1:15432/permit_map_verify_[a-z0-9_]+"))
      throw new IllegalStateException("Destructive test setup refuses a live database");
    String db = jdbc.queryForObject("SELECT current_database()", String.class);
    if (db == null || !db.matches("permit_map_verify_[a-z0-9_]+"))
      throw new IllegalStateException("Actual PostgreSQL database is not disposable");

    jdbc.update("DELETE FROM national_permit_location");
    jdbc.update("DELETE FROM permit_current_publication");
    jdbc.update("DELETE FROM national_permit_history");
    jdbc.update("DELETE FROM national_permit_current");
    jdbc.execute(
        "TRUNCATE permit_current_publication,permit_event,national_permit,national_permit_version,permit_import_stage,permit_import_run,permit_category RESTART IDENTITY");

    jdbc.update(
        "INSERT INTO permit_category(service_id,name,source_group,close_date_supported) VALUES(?,?,?,true)",
        CATEGORY_ID,
        "휴게음식점",
        "food");
    jdbc.update(
        """
        INSERT INTO permit_import_run(
          id,category_id,source_sha256,contract_hash,source_file,source_as_of,started_at,finished_at,status
        ) VALUES(?,?,?,?,?,DATE '2025-06-01',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'COMPLETED')
        """,
        RUN_ID,
        CATEGORY_ID,
        HASH,
        HASH,
        "fixture.csv");
    seq = 0;
  }

  @Test
  void hybrid_two_char_prefix_three_char_trgm_normalization_and_like_escape() {
    insertShop("스타벅스 강남점", null, 127.0276, 37.4979);
    insertShop("더스타벅스 역삼점", null, 127.0365, 37.5006);
    insertShop("Star Coffee", null, 127.0280, 37.4980);
    insertShop("100% 커피", null, 127.0290, 37.4985);
    insertShop("1000 커피", null, 127.0295, 37.4988);
    insertShop("a_b 카페", null, 127.0300, 37.4990);
    insertShop("axb 카페", null, 127.0305, 37.4992);
    refreshSearchDoc();

    // 2-char query uses prefix matching only: excludes substring-only "더스타벅스 역삼점".
    var twoChar = mapQueryService.search("스타", false, null, null, null, 20, null);
    assertEquals(List.of("스타벅스 강남점"), names(twoChar));

    // 3+ char query uses pg_trgm substring matching: includes "더스타벅스 역삼점".
    var threeChar = mapQueryService.search("스타벅", false, null, null, null, 20, null);
    assertEquals(List.of("스타벅스 강남점", "더스타벅스 역삼점"), names(threeChar));

    // Whitespace and case are normalized against name_norm.
    var normalized = mapQueryService.search("  ST  AR ", false, null, null, null, 20, null);
    assertEquals(List.of("Star Coffee"), names(normalized));

    // LIKE wildcards (% and _) must be escaped and match literally.
    var percent = mapQueryService.search("100%", false, null, null, null, 20, null);
    assertEquals(List.of("100% 커피"), names(percent));
    var underscore = mapQueryService.search("a_b", false, null, null, null, 20, null);
    assertEquals(List.of("a_b 카페"), names(underscore));
  }

  @Test
  void ranks_open_before_closed_then_match_tier_distance_and_id() {
    // Reference point: (127.000, 37.500)
    insertShop("더스타벅스", null, 127.001, 37.500); // open, substring (rank 2), very close
    insertShop("스타벅스 멀리", null, 127.200, 37.500); // open, prefix (rank 1), far
    insertShop("스타벅스 가까이", null, 127.005, 37.500); // open, prefix (rank 1), near
    insertShop("스타벅스", null, 127.500, 37.500); // open, exact (rank 0), farthest
    insertShop("스타벅스", LocalDate.of(2024, 12, 31), 127.000, 37.500); // closed, exact, distance 0
    refreshSearchDoc();

    // Default includeClosed=false excludes closed businesses.
    var openOnly = mapQueryService.search("스타벅스", false, null, 127.000, 37.500, 20, null);
    assertEquals(
        List.of("스타벅스", "스타벅스 가까이", "스타벅스 멀리", "더스타벅스"),
        names(openOnly));

    // includeClosed=true keeps all open matches ahead of closed exact matches.
    var withClosed = mapQueryService.search("스타벅스", true, null, 127.000, 37.500, 20, null);
    assertEquals(
        List.of("스타벅스", "스타벅스 가까이", "스타벅스 멀리", "더스타벅스", "스타벅스"),
        names(withClosed));
    assertNull(withClosed.items().get(0).closedAt());
    assertEquals(LocalDate.of(2024, 12, 31), withClosed.items().get(4).closedAt());
  }

  @Test
  void keyset_cursor_paginates_all_matches_without_gaps_or_duplicates_on_distance_ties() {
    // Four open prefix matches at identical coordinates force tie-breaking on id across page edges.
    insertShop("스타벅스", null, 127.000, 37.500);
    insertShop("스타벅스 A점", null, 127.010, 37.500);
    insertShop("스타벅스 B점", null, 127.010, 37.500);
    insertShop("스타벅스 C점", null, 127.010, 37.500);
    insertShop("스타벅스 D점", null, 127.010, 37.500);
    insertShop("더스타벅스 E점", null, 127.020, 37.500);
    insertShop("스타벅스 폐업점", LocalDate.of(2024, 6, 1), 127.000, 37.500);
    refreshSearchDoc();

    var full = mapQueryService.search("스타벅스", true, null, 127.000, 37.500, 50, null);
    assertEquals(7, full.items().size());
    assertFalse(full.hasMore());
    assertNull(full.nextCursor());

    List<Long> pagedIds = new ArrayList<>();
    String cursor = null;
    int pages = 0;
    do {
      var page = mapQueryService.search("스타벅스", true, null, 127.000, 37.500, 2, cursor);
      pages++;
      assertTrue(pages <= 10, "Keyset pagination did not terminate");
      page.items().forEach(item -> pagedIds.add(item.id()));
      cursor = page.nextCursor();
      assertEquals(page.hasMore(), cursor != null);
    } while (cursor != null);

    List<Long> fullIds = full.items().stream().map(MapQueryService.Item::id).toList();
    assertEquals(fullIds, pagedIds);
    assertEquals(fullIds.size(), new LinkedHashSet<>(pagedIds).size());
  }

  @Test
  void bbox_filters_results_using_postgis_envelope() {
    insertShop("스타벅스 서울점", null, 126.9780, 37.5665);
    insertShop("스타벅스 부산점", null, 129.0756, 35.1796);
    refreshSearchDoc();

    String seoulBbox = "126.76,37.41,127.18,37.70";
    var seoulOnly = mapQueryService.search("스타벅스", false, seoulBbox, 126.978, 37.566, 20, null);
    assertEquals(List.of("스타벅스 서울점"), names(seoulOnly));

    var nationwide = mapQueryService.search("스타벅스", false, null, 129.075, 35.179, 20, null);
    assertEquals(List.of("스타벅스 부산점", "스타벅스 서울점"), names(nationwide));
  }

  private long insertShop(String name, LocalDate closedOn, double lng, double lat) {
    int n = ++seq;
    Long id =
        jdbc.queryForObject(
            """
            INSERT INTO national_permit_current(
              category_id,municipality_code,management_number,
              created_run_id,last_seen_run_id,run_id,observed_at,source_as_of,
              name,road_address,business_type,permitted_on,closed_on,
              source_x,source_y,source_crs,raw_json,issues_json,content_hash
            ) VALUES(
              ?,?,?,
              ?,?,?,CURRENT_TIMESTAMP,DATE '2025-06-01',
              ?,?,?,DATE '2020-01-01',?,
              1,1,5174,'{}','[]',?
            ) RETURNING id
            """,
            Long.class,
            CATEGORY_ID,
            "1168000",
            "MGT-" + n,
            RUN_ID,
            RUN_ID,
            RUN_ID,
            name,
            "서울특별시 강남구 테헤란로 " + n,
            "커피숍",
            closedOn,
            HASH);
    assertNotNull(id);
    jdbc.update(
        """
        INSERT INTO national_permit_location(
          permit_id,content_hash,source_crs,source_x,source_y,geom,conversion_method
        ) VALUES(?,?,5174,1,1,ST_SetSRID(ST_MakePoint(?,?),4326),'fixture')
        """,
        id,
        HASH,
        lng,
        lat);
    return id;
  }

  private void refreshSearchDoc() {
    jdbc.execute("REFRESH MATERIALIZED VIEW national_permit_search_doc");
  }

  private static List<String> names(MapQueryService.SearchResult result) {
    return result.items().stream().map(MapQueryService.Item::name).toList();
  }
}
