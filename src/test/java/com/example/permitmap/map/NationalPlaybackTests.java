package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.nio.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class NationalPlaybackTests {
  @TempDir Path directory;

  @Test
  void filesystem_export_lock_prevents_another_export_from_querying_database() throws Exception {
    var jdbc = mock(JdbcTemplate.class);
    var service = new NationalPlaybackService(jdbc, directory.toString());
    try (var owner =
            FileChannel.open(
                directory.resolve(".export.lock"),
                StandardOpenOption.CREATE,
                StandardOpenOption.WRITE);
        var ignored = owner.lock()) {
      assertThrows(NationalPlaybackService.ExportAlreadyRunningException.class, service::refresh);
      verifyNoInteractions(jdbc);
    }
    // A stale lock file is harmless after the owner releases the OS lock.
    assertTrue(Files.exists(directory.resolve(".export.lock")));
    assertEquals(16, service.refresh().size());
    verify(jdbc, times(1))
        .query(any(PreparedStatementCreator.class), any(ResultSetExtractor.class));
  }

  @Test
  void assigns_current_and_former_province_names_without_substring_collisions() {
    assertEquals("gangwon", NationalPlaybackService.classifyAddress(" 강원특별자치도 춘천시", null));
    assertEquals("gangwon", NationalPlaybackService.classifyAddress("강원도 강릉시", null));
    assertEquals("jeonbuk", NationalPlaybackService.classifyAddress("전북특별자치도 전주시", null));
    assertEquals("jeonbuk", NationalPlaybackService.classifyAddress("전라북도 전주시", null));
    assertEquals("sejong", NationalPlaybackService.classifyAddress("세종특별자치시 한누리대로", null));
    assertEquals("sejong", NationalPlaybackService.classifyAddress("세종시 한누리대로", null));
    assertEquals("gyeongbuk", NationalPlaybackService.classifyAddress("경북 포항시", null));
    assertEquals(
        "jeonnamgwangju", NationalPlaybackService.classifyAddress("전남광주통합특별시 서구 내방로 111", null));
    assertEquals(
        "jeonnamgwangju", NationalPlaybackService.classifyAddress("전남광주통합특별시 강진군 탐진로 5", null));
    assertEquals("jeonnamgwangju", NationalPlaybackService.classifyAddress("광주광역시 서구", null));
    assertEquals("jeonnamgwangju", NationalPlaybackService.classifyAddress("전라남도 강진군", null));
    assertEquals("gyeonggi", NationalPlaybackService.classifyAddress("경기도 광주시", null));
    assertEquals("seoul", NationalPlaybackService.classifyAddress(" \t", "서울특별시 구로구"));
    assertEquals("busan", NationalPlaybackService.classifyAddress("부산광역시 중구", "서울특별시 중구"));
    assertNull(NationalPlaybackService.classifyAddress("서울로123", "서울특별시 중구"));
    assertNull(NationalPlaybackService.classifyAddress(null, null));
    assertFalse(
        NationalPlaybackService.inside(
            Double.NaN, 37, NationalPlaybackService.requireRegion("seoul").bbox()));
    assertThrows(
        IllegalArgumentException.class, () -> NationalPlaybackService.requireRegion("../seoul"));
    assertEquals(
        16,
        NationalPlaybackService.REGIONS.stream()
            .map(NationalPlaybackService.Region::id)
            .distinct()
            .count());
  }

  @Test
  void partitions_one_cursor_into_matching_histograms_and_persists_exclusion_audit()
      throws Exception {
    var jdbc = mock(JdbcTemplate.class);
    var sourceAsOf = LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).minusMonths(2).withDayOfMonth(5);
    when(jdbc.queryForObject(anyString(), eq(LocalDate.class), any(Object[].class)))
        .thenReturn(sourceAsOf);
    var rs = mock(ResultSet.class);
    when(rs.next()).thenReturn(true, true, true, true, true, true, true, true, false);
    when(rs.getLong("id")).thenReturn(1L, 2L, 3L, 4L, 5L);
    when(rs.getString("road_address"))
        .thenReturn(
            "서울특별시 구로구",
            "부산광역시 중구",
            "강원도 춘천시",
            "해외 주소",
            "서울특별시 중구",
            "서울특별시 중구",
            "전남광주통합특별시 서구",
            "전라남도 강진군");
    when(rs.getString("category_id"))
        .thenReturn(
            "general_restaurants",
            "general_restaurants",
            "general_restaurants",
            "unsupported",
            "general_restaurants",
            "general_restaurants");
    when(rs.getString("business_type"))
        .thenReturn("한식", "한식", "한식", "기타", "한식", "한식");
    when(rs.getDouble("longitude")).thenReturn(127d, 129.05, 127.7, 140d, 127d, 126.85, 126.77);
    when(rs.getDouble("latitude")).thenReturn(37.5, 35.1, 37.9, 37.5, 37.5, 35.15, 34.65);
    when(rs.getObject("permitted_on", LocalDate.class)).thenReturn(LocalDate.of(2000, 1, 1));
    when(rs.getObject("closed_on", LocalDate.class)).thenReturn(LocalDate.of(2000, 6, 1));
    doAnswer(
            call -> {
              ((ResultSetExtractor<?>) call.getArgument(1)).extractData(rs);
              return null;
            })
        .when(jdbc)
        .query(any(PreparedStatementCreator.class), any(ResultSetExtractor.class));
    var service = new NationalPlaybackService(jdbc, directory.toString());
    var manifests = service.refresh();
    assertEquals(16, manifests.size());
    assertEquals(10, manifests.stream().mapToLong(NationalPlaybackService.Manifest::count).sum());
    var summary = manifests.getFirst().exportSummary();
    assertEquals(new NationalPlaybackService.ExportSummary(16, 2, 2, 2, 10), summary);
    for (var manifest : manifests) {
      assertEquals(30, manifest.categories().size());
      assertEquals("general_restaurants", manifest.categories().getFirst().parentId());
      assertEquals("general_restaurants_korean", manifest.categories().getFirst().id());
      assertEquals(sourceAsOf.toString(), manifest.sourceAsOf());
      assertEquals(manifest.maxMonth() - 3, manifest.completeThroughMonth());
      assertEquals(summary, manifest.exportSummary());
      assertEquals(manifest.count(), Arrays.stream(manifest.monthlyCounts()).sum());
      if (Set.of("seoul", "busan", "gangwon").contains(manifest.regionId())) {
        assertEquals(2, manifest.count());
        assertEquals(1, manifest.opens());
        assertEquals(1, manifest.closes());
        int stride = manifest.categories().size();
        assertEquals(1, manifest.monthlyCounts()[120 * 2 * stride]);
        assertEquals(1, manifest.monthlyCounts()[(125 * 2 + 1) * stride]);
        var bytes =
            ByteBuffer.wrap(
                    Files.readAllBytes(service.binaryPath(manifest.regionId(), manifest.version())))
                .order(ByteOrder.LITTLE_ENDIAN);
        assertEquals(32, bytes.remaining());
        bytes.position(8);
        assertEquals(120, bytes.getShort());
        assertEquals(0, bytes.get());
        assertEquals(0, bytes.get());
        bytes.position(24);
        assertEquals(125, bytes.getShort());
        assertEquals(1, bytes.get());
      } else if (manifest.regionId().equals("jeonnamgwangju")) {
        assertEquals(4, manifest.count());
        assertEquals(2, manifest.opens());
        assertEquals(2, manifest.closes());
        int stride = manifest.categories().size();
        assertEquals(2, manifest.monthlyCounts()[120 * 2 * stride]);
        assertEquals(2, manifest.monthlyCounts()[(125 * 2 + 1) * stride]);
      } else assertEquals(0, manifest.count());
    }
    verify(jdbc, times(1))
        .query(any(PreparedStatementCreator.class), any(ResultSetExtractor.class));
    var noDatabase = mock(JdbcTemplate.class);
    var reopened = new NationalPlaybackService(noDatabase, directory.toString());
    for (var manifest : manifests)
      assertEquals(manifest.version(), reopened.manifest(manifest.regionId()).version());
    verifyNoInteractions(noDatabase);
    assertThrows(
        IllegalArgumentException.class, () -> service.binaryPath("seoul", "../manifest.json"));
  }

  @Test
  void sets_bit1_temporary_flag_in_binary_for_short_term_permits() throws Exception {
    var out = new java.io.ByteArrayOutputStream();
    SeoulPlaybackService.writeEvent(out, 10L, 127f, 37.5f, 120, 0, 3, true);
    SeoulPlaybackService.writeEvent(out, 10L, 127f, 37.5f, 121, 1, 3, true);
    var buf = ByteBuffer.wrap(out.toByteArray()).order(ByteOrder.LITTLE_ENDIAN);
    assertEquals(32, buf.remaining());
    assertEquals(2, buf.get(10)); // OPEN | TEMP
    assertEquals(3, buf.get(11));
    assertEquals(3, buf.get(26)); // CLOSE | TEMP
  }

  @Test
  void catalog_needs_no_database_and_missing_snapshot_returns_retryable_response()
      throws Exception {
    var service = mock(NationalPlaybackService.class);
    var mvc = MockMvcBuilders.standaloneSetup(new NationalPlaybackController(service)).build();
    mvc.perform(get("/api/v1/map/playback/national/regions"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.regions.length()").value(16))
        .andExpect(jsonPath("$.regions[0].id").value("seoul"));
    verifyNoInteractions(service);
    mvc.perform(get("/api/v1/map/playback/national/seoul/manifest.json"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(header().string("Retry-After", "2"));
    when(service.manifest("unknown")).thenThrow(new IllegalArgumentException());
    mvc.perform(get("/api/v1/map/playback/national/unknown/manifest.json"))
        .andExpect(status().isNotFound());
  }

  @Test
  void exports_recent_tier_binary_and_rewrites_urls_when_public_r2_base_is_configured()
      throws Exception {
    var jdbc = mock(JdbcTemplate.class);
    var now = LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
    var recentDate = now.minusMonths(2).withDayOfMonth(10);
    var oldDate = LocalDate.of(2005, 5, 10);
    when(jdbc.queryForObject(anyString(), eq(LocalDate.class), any(Object[].class)))
        .thenReturn(now.withDayOfMonth(1));
    var rs = mock(ResultSet.class);
    when(rs.next()).thenReturn(true, true, false);
    when(rs.getLong("id")).thenReturn(101L, 102L);
    when(rs.getString("road_address")).thenReturn("서울특별시 강남구 테헤란로 1", "서울특별시 강남구 테헤란로 2");
    when(rs.getString("category_id")).thenReturn("general_restaurants", "general_restaurants");
    when(rs.getString("business_type")).thenReturn("한식", "한식");
    when(rs.getDouble("longitude")).thenReturn(127.03, 127.04);
    when(rs.getDouble("latitude")).thenReturn(37.50, 37.51);
    when(rs.getObject("permitted_on", LocalDate.class)).thenReturn(oldDate, recentDate);
    when(rs.getObject("closed_on", LocalDate.class)).thenReturn(null, (LocalDate) null);
    doAnswer(
            call -> {
              ((ResultSetExtractor<?>) call.getArgument(1)).extractData(rs);
              return null;
            })
        .when(jdbc)
        .query(any(PreparedStatementCreator.class), any(ResultSetExtractor.class));

    var service = new NationalPlaybackService(jdbc, directory.toString());
    var manifests = service.refresh();
    var seoul = manifests.stream().filter(m -> m.regionId().equals("seoul")).findFirst().orElseThrow();
    assertEquals(2, seoul.count());
    assertEquals(1L, seoul.recentCount());
    assertNotNull(seoul.recentMinMonth());
    assertTrue(seoul.recentBinaryUrl().contains("/events-recent.bin?v=" + seoul.version()));
    assertEquals(16, Files.size(service.recentBinaryPath("seoul", seoul.version())));

    // Verify controller serves recent binary with immutable cache
    var mvc = MockMvcBuilders.standaloneSetup(new NationalPlaybackController(service)).build();
    mvc.perform(get("/api/v1/map/playback/national/seoul/events-recent.bin").param("v", seoul.version()))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("immutable")));

    // Verify R2 public base URL rewriting on reload (even without upload keys)
    var r2View = new PlaybackR2Publisher("", "", "", "", "https://data.dongne.town/data/playback/national/");
    var reopened = new NationalPlaybackService(mock(JdbcTemplate.class), directory.toString(), r2View);
    var r2Manifest = reopened.manifest("seoul");
    assertEquals(
        "https://data.dongne.town/data/playback/national/seoul/events-" + seoul.version() + ".bin",
        r2Manifest.binaryUrl());
    assertEquals(
        "https://data.dongne.town/data/playback/national/seoul/events-recent-" + seoul.version() + ".bin",
        r2Manifest.recentBinaryUrl());
    assertEquals(1L, r2Manifest.recentCount());
  }
}
