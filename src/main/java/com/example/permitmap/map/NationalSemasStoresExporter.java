package com.example.permitmap.map;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import tools.jackson.databind.json.JsonMapper;

/**
 * Pre-aggregates nationwide SEMAS (소상공인시장진흥공단 상가(상권)정보) quarterly CSV snapshots
 * into per-region administrative dong JSON files under frontend/public/data/semas-stores/.
 *
 * <p>Deliberately kept completely separate from LOCALDATA permit time-series so non-permitted
 * sectors (apparel, retail, education, real estate, professional services) complement the dong
 * commercial report without double-counting permit metrics.
 */
public final class NationalSemasStoresExporter {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final Pattern AS_OF_PATTERN = Pattern.compile("(\\d{6})(?:\\.csv)?$");

  public record MajorCategory(int code, String id, String name) {}

  public static final List<MajorCategory> MAJOR_CATEGORIES =
      List.of(
          new MajorCategory(0, "I2", "음식"),
          new MajorCategory(1, "G2", "소매"),
          new MajorCategory(2, "M1", "과학·기술"),
          new MajorCategory(3, "S2", "수리·개인"),
          new MajorCategory(4, "P1", "교육"),
          new MajorCategory(5, "N1", "시설관리·임대"),
          new MajorCategory(6, "L1", "부동산"),
          new MajorCategory(7, "R1", "예술·스포츠"),
          new MajorCategory(8, "Q1", "보건의료"),
          new MajorCategory(9, "I1", "숙박"));

  private static final Map<String, Integer> MAJOR_INDEX;
  private static final Map<String, String> REGION_TOKEN_MAP =
      Map.ofEntries(
          Map.entry("서울", "seoul"),
          Map.entry("부산", "busan"),
          Map.entry("대구", "daegu"),
          Map.entry("인천", "incheon"),
          Map.entry("전남광주", "jeonnamgwangju"),
          Map.entry("광주", "jeonnamgwangju"),
          Map.entry("전남", "jeonnamgwangju"),
          Map.entry("대전", "daejeon"),
          Map.entry("울산", "ulsan"),
          Map.entry("세종", "sejong"),
          Map.entry("경기", "gyeonggi"),
          Map.entry("강원", "gangwon"),
          Map.entry("충북", "chungbuk"),
          Map.entry("충남", "chungnam"),
          Map.entry("전북", "jeonbuk"),
          Map.entry("경북", "gyeongbuk"),
          Map.entry("경남", "gyeongnam"),
          Map.entry("제주", "jeju"));

  static {
    var map = new HashMap<String, Integer>();
    for (var m : MAJOR_CATEGORIES) map.put(m.id(), m.code());
    MAJOR_INDEX = Map.copyOf(map);
  }

  public static final int MAJOR_COUNT = MAJOR_CATEGORIES.size();
  /** Retail breakdown slots: [apparel (G209), grocery (G204+G205), otherRetail (other G2)]. */
  public static final int RETAIL_SUB_COUNT = 3;

  public static void main(String[] args) throws Exception {
    Path csvDir = Path.of("data/semas-stores");
    Path dongDir = Path.of("frontend/public/data/dongs");
    Path outDir = Path.of("frontend/public/data/semas-stores");
    String asOfOverride = null;

    for (String arg : args) {
      if (arg.startsWith("--csv-dir=")) csvDir = Path.of(arg.substring("--csv-dir=".length()));
      else if (arg.startsWith("--dong-dir="))
        dongDir = Path.of(arg.substring("--dong-dir=".length()));
      else if (arg.startsWith("--out-dir=")) outDir = Path.of(arg.substring("--out-dir=".length()));
      else if (arg.startsWith("--as-of=")) asOfOverride = arg.substring("--as-of=".length());
    }

    long started = System.currentTimeMillis();
    export(csvDir, dongDir, outDir, asOfOverride);
    long elapsed = (System.currentTimeMillis() - started) / 1000;
    System.out.printf("SEMAS stores export completed in %ds -> %s%n", elapsed, outDir.toAbsolutePath());
  }

  public static void export(Path csvDir, Path dongDir, Path outDir, String asOfOverride)
      throws Exception {
    if (!Files.isDirectory(csvDir)) {
      throw new IllegalArgumentException("SEMAS CSV directory not found: " + csvDir);
    }

    Map<String, List<Path>> csvsByRegion = new LinkedHashMap<>();
    String detectedMonth = null;
    try (var stream = Files.list(csvDir)) {
      var files =
          stream
              .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".csv"))
              .sorted()
              .toList();
      for (Path file : files) {
        String name = file.getFileName().toString();
        String regionId = resolveRegionIdFromFilename(name);
        if (regionId == null) continue;
        csvsByRegion.computeIfAbsent(regionId, k -> new ArrayList<>()).add(file);
        if (detectedMonth == null) {
          var m = AS_OF_PATTERN.matcher(name);
          if (m.find()) {
            String yyyymm = m.group(1);
            detectedMonth = yyyymm.substring(0, 4) + "-" + yyyymm.substring(4, 6);
          }
        }
      }
    }

    if (csvsByRegion.isEmpty()) {
      throw new IllegalStateException("No SEMAS regional CSV files found in " + csvDir);
    }

    final String asOfMonth =
        asOfOverride != null && !asOfOverride.isBlank()
            ? asOfOverride
            : (detectedMonth != null ? detectedMonth : "unknown");

    Files.createDirectories(outDir);
    int threads = Math.min(Runtime.getRuntime().availableProcessors(), 8);
    ExecutorService pool = Executors.newFixedThreadPool(Math.max(1, threads));
    List<Future<RegionExportResult>> futures = new ArrayList<>();

    for (var region : NationalPlaybackService.REGIONS) {
      String regionId = region.id();
      List<Path> regionCsvs = csvsByRegion.getOrDefault(regionId, List.of());
      futures.add(
          pool.submit(() -> exportRegion(regionId, regionCsvs, dongDir, outDir, asOfMonth)));
    }

    List<Map<String, Object>> manifestAssets = new ArrayList<>();
    long grandTotal = 0;
    long grandAssigned = 0;
    try {
      for (var future : futures) {
        RegionExportResult res = future.get();
        grandTotal += res.scannedRows();
        grandAssigned += res.assignedRows();
        manifestAssets.add(res.assetEntry());
        System.out.printf(
            "  exported %-15s total=%,d assigned=%,d unassigned=%,d%n",
            res.regionId(),
            res.scannedRows(),
            res.assignedRows(),
            res.unassignedRows());
      }
    } finally {
      pool.shutdown();
    }

    Map<String, Object> source = new LinkedHashMap<>();
    source.put("version", 1);
    source.put("source", "소상공인시장진흥공단 상가(상권)정보");
    source.put("sourceUrl", "https://www.data.go.kr/data/15083033/fileData.do");
    source.put("asOfMonth", asOfMonth);
    source.put("generatedAt", Instant.now().toString());
    source.put("totalRows", grandTotal);
    source.put("assignedRows", grandAssigned);
    source.put("majors", MAJOR_CATEGORIES);
    source.put("retailSubs", List.of("의류·신발", "종합·식료품", "화장품·가전·잡화 등"));
    source.put("assets", manifestAssets);
    Files.write(outDir.resolve("source.json"), JSON.writerWithDefaultPrettyPrinter().writeValueAsBytes(source));
  }

  private record RegionExportResult(
      String regionId,
      long scannedRows,
      long assignedRows,
      long unassignedRows,
      Map<String, Object> assetEntry) {}

  private static RegionExportResult exportRegion(
      String regionId, List<Path> csvFiles, Path dongDir, Path outDir, String asOfMonth)
      throws Exception {
    Path geojson = dongDir.resolve(regionId + "-20261001.geojson");
    DongPolygonLocator locator = DongPolygonLocator.load(regionId, geojson);
    int dongCount = locator.dongs().size();

    // Per-dong counts: total (1) + majors (10) + retail subs (3) = 14 slots; slot dongCount is unassigned.
    int stride = 1 + MAJOR_COUNT + RETAIL_SUB_COUNT;
    int[] counts = new int[(dongCount + 1) * stride];
    long scanned = 0;
    long assigned = 0;
    long unassigned = 0;
    long invalidCoord = 0;

    for (Path csvPath : csvFiles) {
      try (var reader =
              new BufferedReader(
                  new InputStreamReader(Files.newInputStream(csvPath), StandardCharsets.UTF_8),
                  131072);
          var parser = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).build().parse(reader)) {
        var headerMap = parser.getHeaderMap();
        String majorCol = findColumn(headerMap, "상권업종대분류코드");
        String midCol = findColumn(headerMap, "상권업종중분류코드");
        String lngCol = findColumn(headerMap, "경도");
        String latCol = findColumn(headerMap, "위도");

        for (var rec : parser) {
          scanned++;
          double lng = parseDouble(rec.get(lngCol));
          double lat = parseDouble(rec.get(latCol));
          int dongIdx = -1;
          if (Double.isFinite(lng) && Double.isFinite(lat)) {
            dongIdx = locator.locate(lng, lat);
          } else {
            invalidCoord++;
          }
          if (dongIdx >= 0) assigned++;
          else unassigned++;

          int slot = dongIdx >= 0 ? dongIdx : dongCount;
          int base = slot * stride;
          counts[base]++; // total

          String majorCode = safeTrim(rec.get(majorCol));
          Integer mIdx = MAJOR_INDEX.get(majorCode);
          if (mIdx != null) {
            counts[base + 1 + mIdx]++;
            if ("G2".equals(majorCode)) {
              String midCode = safeTrim(rec.get(midCol));
              counts[base + 1 + MAJOR_COUNT + retailSubIndex(midCode)]++;
            }
          }
        }
      }
    }

    Map<String, Object> dongsMap = new LinkedHashMap<>(dongCount * 2);
    for (int i = 0; i < dongCount; i++) {
      var feature = locator.dongs().get(i);
      int base = i * stride;
      dongsMap.put(feature.code(), compactEntry(counts, base));
    }

    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("version", 1);
    payload.put("regionId", regionId);
    payload.put("boundaryVersion", locator.boundaryVersion());
    payload.put("asOfMonth", asOfMonth);
    payload.put("majors", MAJOR_CATEGORIES);
    payload.put("retailSubs", List.of("의류·신발", "종합·식료품", "화장품·가전·잡화 등"));
    payload.put("dongs", dongsMap);
    payload.put("unassigned", compactEntry(counts, dongCount * stride));
    payload.put(
        "audit",
        Map.of(
            "scannedRows", scanned,
            "assignedRows", assigned,
            "unassignedRows", unassigned,
            "invalidCoordRows", invalidCoord));

    byte[] bytes = JSON.writeValueAsBytes(payload);
    Path target = outDir.resolve(regionId + ".json");
    Files.write(target, bytes);

    Map<String, Object> asset = new LinkedHashMap<>();
    asset.put("regionId", regionId);
    asset.put("file", regionId + ".json");
    asset.put("bytes", bytes.length);
    asset.put("sha256", sha256Hex(bytes));
    asset.put("dongs", dongCount);
    asset.put("scannedRows", scanned);
    asset.put("assignedRows", assigned);
    return new RegionExportResult(regionId, scanned, assigned, unassigned, asset);
  }

  static int retailSubIndex(String midCode) {
    if ("G209".equals(midCode)) return 0; // 의류·신발
    if ("G204".equals(midCode) || "G205".equals(midCode)) return 1; // 종합소매·식료품
    return 2; // 화장품·가전·잡화 등 기타 소매
  }

  static String resolveRegionIdFromFilename(String filename) {
    for (var entry : REGION_TOKEN_MAP.entrySet()) {
      if (filename.contains("_" + entry.getKey() + "_")) {
        return entry.getValue();
      }
    }
    return null;
  }

  private static Map<String, Object> compactEntry(int[] counts, int base) {
    int[] majors = new int[MAJOR_COUNT];
    System.arraycopy(counts, base + 1, majors, 0, MAJOR_COUNT);
    int[] retail = new int[RETAIL_SUB_COUNT];
    System.arraycopy(counts, base + 1 + MAJOR_COUNT, retail, 0, RETAIL_SUB_COUNT);
    Map<String, Object> entry = new LinkedHashMap<>();
    entry.put("t", counts[base]);
    entry.put("m", majors);
    entry.put("r", retail);
    return entry;
  }

  private static String findColumn(Map<String, Integer> headerMap, String target) {
    for (String key : headerMap.keySet()) {
      String cleaned = key.replace("\uFEFF", "").trim();
      if (cleaned.equals(target)) return key;
    }
    throw new IllegalArgumentException("Missing expected SEMAS CSV column: " + target);
  }

  private static String safeTrim(String value) {
    return value == null ? "" : value.trim();
  }

  private static double parseDouble(String raw) {
    if (raw == null || raw.isBlank()) return Double.NaN;
    try {
      return Double.parseDouble(raw.trim());
    } catch (NumberFormatException ignored) {
      return Double.NaN;
    }
  }

  private static String sha256Hex(byte[] bytes) throws Exception {
    byte[] hash = MessageDigest.getInstance("SHA-256").digest(bytes);
    StringBuilder sb = new StringBuilder(hash.length * 2);
    for (byte b : hash) sb.append(String.format("%02x", b));
    return sb.toString();
  }
}
