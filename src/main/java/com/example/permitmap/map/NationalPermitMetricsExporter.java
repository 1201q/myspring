package com.example.permitmap.map;

import com.example.permitmap.PermitMapApplication;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.Charset;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.locationtech.proj4j.CRSFactory;
import org.locationtech.proj4j.CoordinateTransform;
import org.locationtech.proj4j.CoordinateTransformFactory;
import org.locationtech.proj4j.ProjCoordinate;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import tools.jackson.databind.json.JsonMapper;

/**
 * Exports pre-aggregated dong × leaf-category permit ledger metrics for all 16 regions into
 * frontend/public/data/permit-metrics/. Supports both offline CSV audit snapshots (--source=csv)
 * and live PostgreSQL snapshots (--source=db).
 */
public final class NationalPermitMetricsExporter {
  private static final Charset CP949 = Charset.forName("MS949");
  private static final JsonMapper JSON = JsonMapper.builder().build();
  /** Same EPSG:5174 + EPSG:5191 definition as KoreanCoordinateConverter, with nationwide Korea bounds. */
  private static final String EPSG_5174_PARAMS =
      "+proj=tmerc +lat_0=38 +lon_0=127.002890277778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel"
          + " +towgs84=-114.61998513899744,475.96296987030655,675.0183286857791,1.162,-2.347,-1.592,6.342"
          + " +units=m +no_defs";

  private static CoordinateTransform createNational5174Transform() {
    var factory = new CRSFactory();
    var source = factory.createFromParameters("EPSG:5174-national", EPSG_5174_PARAMS);
    var target = factory.createFromParameters("EPSG:4326", "+proj=longlat +datum=WGS84 +no_defs");
    return new CoordinateTransformFactory().createTransform(source, target);
  }

  public static void main(String[] args) throws Exception {
    String source = "csv";
    Path csvDir = Path.of("data/national-audit");
    Path dongDir = Path.of("frontend/public/data/dongs");
    Path outDir = Path.of("frontend/public/data/permit-metrics");

    for (String arg : args) {
      if (arg.startsWith("--source=")) source = arg.substring("--source=".length());
      else if (arg.startsWith("--csv-dir=")) csvDir = Path.of(arg.substring("--csv-dir=".length()));
      else if (arg.startsWith("--dong-dir=")) dongDir = Path.of(arg.substring("--dong-dir=".length()));
      else if (arg.startsWith("--out-dir=")) outDir = Path.of(arg.substring("--out-dir=".length()));
    }

    long started = System.currentTimeMillis();
    if ("db".equals(source)) {
      var application = new SpringApplication(PermitMapApplication.class);
      application.setWebApplicationType(WebApplicationType.NONE);
      try (var context = application.run("--spring.profiles.active=postgres")) {
        var jdbc = context.getBean(JdbcTemplate.class);
        exportFromDatabase(jdbc, dongDir, outDir);
      }
    } else if ("csv".equals(source)) {
      exportFromCsv(csvDir, dongDir, outDir);
    } else {
      throw new IllegalArgumentException("Unsupported --source=" + source + " (use csv or db)");
    }
    long elapsed = (System.currentTimeMillis() - started) / 1000;
    System.out.println("Permit metrics export completed in " + elapsed + "s -> " + outDir.toAbsolutePath());
  }

  public static void exportFromCsv(Path csvDir, Path dongDir, Path outDir) throws Exception {
    var locators = loadLocators(dongDir);
    LocalDate asOf = resolveCsvAsOf(csvDir);
    int leafCount = PermitSubCategoryCatalog.LEAF_CATEGORIES.size();

    var categories = MapQueryService.CATEGORIES;
    int threads = Math.min(Math.max(1, Runtime.getRuntime().availableProcessors()), 6);
    var pool = Executors.newFixedThreadPool(threads);
    try {
      var futures = new ArrayList<Future<CategoryScanResult>>();
      for (var category : categories) {
        futures.add(pool.submit(() -> scanCategoryCsv(category.id(), csvDir, locators, asOf, leafCount, null)));
      }
      var merged = new LinkedHashMap<String, PermitMetricsAccumulator>();
      for (var region : NationalPlaybackService.REGIONS) {
        merged.put(
            region.id(),
            new PermitMetricsAccumulator(asOf, locators.get(region.id()).dongs().size(), leafCount));
      }
      long unknownAddress = 0;
      long missingCoord = 0;
      long invalidCoord = 0;
      for (var future : futures) {
        var partial = future.get();
        unknownAddress += partial.unknownAddress;
        missingCoord += partial.missingCoord;
        invalidCoord += partial.invalidCoord;
        for (var entry : partial.accumulators.entrySet()) {
          merged.get(entry.getKey()).mergeFrom(entry.getValue());
        }
      }
      writeOutput(
          outDir,
          locators,
          merged,
          asOf,
          "csv",
          new GlobalAudit(unknownAddress, missingCoord, invalidCoord));
    } finally {
      pool.shutdown();
    }
  }

  public static void exportFromDatabase(JdbcTemplate jdbc, Path dongDir, Path outDir)
      throws Exception {
    var locators = loadLocators(dongDir);
    var catIds = MapQueryService.CATEGORIES.stream().map(MapQueryService.Category::id).toList();
    String placeholders = String.join(",", Collections.nCopies(catIds.size(), "?"));
    var args = new ArrayList<Object>(catIds.size() + 1);
    args.add(catIds.size());
    args.addAll(catIds);
    LocalDate asOf =
        jdbc.queryForObject(
            "SELECT CASE WHEN count(*)=? THEN min(source_as_of) END FROM ("
                + "SELECT max(source_as_of) AS source_as_of FROM permit_import_run"
                + " WHERE status='COMPLETED' AND category_id IN ("
                + placeholders
                + ") GROUP BY category_id) latest",
            LocalDate.class,
            args.toArray());
    if (asOf == null) asOf = LocalDate.now(ZoneId.of("Asia/Seoul"));

    int leafCount = PermitSubCategoryCatalog.LEAF_CATEGORIES.size();
    var accumulators = new LinkedHashMap<String, PermitMetricsAccumulator>();
    for (var region : NationalPlaybackService.REGIONS) {
      accumulators.put(
          region.id(),
          new PermitMetricsAccumulator(asOf, locators.get(region.id()).dongs().size(), leafCount));
    }
    long[] globalAudit = new long[3]; // unknownAddress, missingCoord, invalidCoord

    jdbc.query(
        connection -> {
          connection.setAutoCommit(false);
          var statement =
              connection.prepareStatement(
                  """
                  SELECT p.category_id,p.name,p.business_type,p.permitted_on,p.closed_on,p.raw_status_name,
                      p.road_address,p.lot_address,
                      ST_X(ST_Transform(t.geom,4326)) AS longitude,ST_Y(ST_Transform(t.geom,4326)) AS latitude
                  FROM national_permit_published p
                  LEFT JOIN national_permit_map_tile_point t ON t.id=p.id
                  ORDER BY p.id
                  """);
          statement.setFetchSize(10000);
          statement.setQueryTimeout(1800);
          return statement;
        },
        (ResultSetExtractor<Void>)
            rs -> {
              while (rs.next()) {
                String categoryId = rs.getString("category_id");
                String name = rs.getString("name");
                var resolution =
                    PermitSubCategoryCatalog.resolve(
                        categoryId, rs.getString("business_type"), name);
                if (resolution == null) continue;
                String regionId =
                    NationalPlaybackService.classifyAddress(
                        rs.getString("road_address"), rs.getString("lot_address"));
                if (regionId == null) {
                  globalAudit[0]++;
                  continue;
                }
                int dongIndex = -1;
                double lon = rs.getDouble("longitude");
                boolean lonNull = rs.wasNull();
                double lat = rs.getDouble("latitude");
                boolean latNull = rs.wasNull();
                if (lonNull || latNull) {
                  globalAudit[1]++;
                } else {
                  var region = NationalPlaybackService.requireRegion(regionId);
                  if (!NationalPlaybackService.inside(lon, lat, region.bbox())) {
                    globalAudit[2]++;
                  } else {
                    dongIndex = locators.get(regionId).locate(lon, lat);
                  }
                }
                accumulators
                    .get(regionId)
                    .record(
                        dongIndex,
                        resolution.leaf().code(),
                        rs.getObject("permitted_on", LocalDate.class),
                        rs.getObject("closed_on", LocalDate.class),
                        rs.getString("raw_status_name"),
                        name,
                        resolution.brandReclassified());
              }
              return null;
            });

    writeOutput(
        outDir,
        locators,
        accumulators,
        asOf,
        "database",
        new GlobalAudit(globalAudit[0], globalAudit[1], globalAudit[2]));
  }

  static Map<String, DongPolygonLocator> loadLocators(Path dongDir) throws IOException {
    var result = new LinkedHashMap<String, DongPolygonLocator>();
    for (var region : NationalPlaybackService.REGIONS) {
      Path file = dongDir.resolve(region.id() + "-20261001.geojson");
      result.put(region.id(), DongPolygonLocator.load(region.id(), file));
    }
    return result;
  }

  static LocalDate resolveCsvAsOf(Path csvDir) throws IOException {
    LocalDate earliest = null;
    for (var category : MapQueryService.CATEGORIES) {
      Path meta = csvDir.resolve(category.id() + ".download.json");
      if (!Files.exists(meta)) continue;
      var root = JSON.readTree(meta.toFile());
      String downloadedAt = root.path("downloaded_at").asString("");
      if (!downloadedAt.isBlank()) {
        LocalDate date = Instant.parse(downloadedAt).atZone(ZoneId.of("Asia/Seoul")).toLocalDate();
        if (earliest == null || date.isBefore(earliest)) earliest = date;
      }
    }
    return earliest != null ? earliest : LocalDate.now(ZoneId.of("Asia/Seoul"));
  }

  interface ReportSink {
    void accept(String region, String dong, int leaf, LocalDate open, LocalDate close,
        String status, String name, String road, String id);
  }

  static CategoryScanResult scanCategoryCsv(
      String categoryId,
      Path csvDir,
      Map<String, DongPolygonLocator> locators,
      LocalDate asOf,
      int leafCount, ReportSink sink)
      throws IOException {
    var transform = createNational5174Transform();
    var srcCoord = new ProjCoordinate();
    var dstCoord = new ProjCoordinate();
    var accumulators = new LinkedHashMap<String, PermitMetricsAccumulator>();
    var bboxes = new HashMap<String, double[]>();
    for (var region : NationalPlaybackService.REGIONS) {
      if (sink == null) {
        accumulators.put(
            region.id(),
            new PermitMetricsAccumulator(asOf, locators.get(region.id()).dongs().size(), leafCount));
      }
      bboxes.put(region.id(), region.bbox());
    }

    Path csvPath = csvDir.resolve(categoryId + ".csv");
    long unknownAddress = 0;
    long missingCoord = 0;
    long invalidCoord = 0;

    var format =
        CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).setIgnoreEmptyLines(true).get();
    try (var reader = Files.newBufferedReader(csvPath, CP949);
        var parser = CSVParser.builder().setReader(reader).setFormat(format).get()) {
      var headers = parser.getHeaderMap();
      int idxName = headerIndex(headers, "사업장명");
      int idxId = headerIndex(headers, "관리번호");
      int idxPermitted = headerIndex(headers, "인허가일자");
      int idxClosed = headerIndex(headers, "폐업일자");
      int idxStatus = headerIndex(headers, "영업상태명");
      int idxBusinessType = headerIndex(headers, "업태구분명");
      int idxRoad = headerIndex(headers, "도로명주소");
      int idxLot = headerIndex(headers, "지번주소");
      int idxX = headerIndex(headers, "좌표정보(X)");
      int idxY = headerIndex(headers, "좌표정보(Y)");

      for (var record : parser) {
        String road = getCell(record, idxRoad);
        String lot = getCell(record, idxLot);
        String regionId = NationalPlaybackService.classifyAddress(road, lot);
        if (regionId == null) {
          unknownAddress++;
          continue;
        }
        String name = getCell(record, idxName);
        String rawBt = getCell(record, idxBusinessType);
        var resolution = PermitSubCategoryCatalog.resolve(categoryId, rawBt, name);
        if (resolution == null) continue;

        LocalDate permittedOn = parseDate(getCell(record, idxPermitted), asOf);
        LocalDate closedOn = parseDate(getCell(record, idxClosed), asOf);
        if (closedOn != null && permittedOn != null && closedOn.isBefore(permittedOn)) {
          closedOn = null;
        }
        String status = getCell(record, idxStatus);

        int dongIndex = -1;
        String rawX = getCell(record, idxX);
        String rawY = getCell(record, idxY);
        if (rawX.isEmpty() || rawY.isEmpty()) {
          missingCoord++;
        } else {
          BigDecimal bx = parseCoord(rawX);
          BigDecimal by = parseCoord(rawY);
          if (bx == null || by == null || (bx.signum() == 0 && by.signum() == 0)) {
            missingCoord++;
          } else {
            double sx = bx.doubleValue();
            double sy = by.doubleValue();
            if (sx < -200_000 || sx > 700_000 || sy < -200_000 || sy > 700_000) {
              invalidCoord++;
            } else {
              srcCoord.x = sx;
              srcCoord.y = sy;
              transform.transform(srcCoord, dstCoord);
              double lon = dstCoord.x;
              double lat = dstCoord.y;
              if (!Double.isFinite(lon)
                  || !Double.isFinite(lat)
                  || lon < 124
                  || lon > 132
                  || lat < 32
                  || lat > 39.5
                  || !NationalPlaybackService.inside(lon, lat, bboxes.get(regionId))) {
                invalidCoord++;
              } else {
                dongIndex = locators.get(regionId).locate(lon, lat);
              }
            }
          }
        }
        if (sink != null) {
          if (dongIndex >= 0) {
            sink.accept(regionId, locators.get(regionId).dongs().get(dongIndex).code(),
                resolution.leaf().code(), permittedOn, closedOn, status, name, road, getCell(record, idxId));
          }
          continue;
        }
        accumulators
            .get(regionId)
            .record(
                dongIndex,
                resolution.leaf().code(),
                permittedOn,
                closedOn,
                status,
                name,
                resolution.brandReclassified());
      }
    }
    System.out.println("  scanned " + categoryId);
    return new CategoryScanResult(accumulators, unknownAddress, missingCoord, invalidCoord);
  }

  private static int headerIndex(Map<String, Integer> headers, String name) {
    Integer idx = headers.get(name);
    if (idx != null) return idx;
    for (var entry : headers.entrySet()) {
      if (entry.getKey().replace("\uFEFF", "").strip().equals(name)) return entry.getValue();
    }
    return -1;
  }

  private static String getCell(org.apache.commons.csv.CSVRecord record, int index) {
    if (index < 0 || index >= record.size()) return "";
    String v = record.get(index);
    return v == null ? "" : v.strip();
  }

  static LocalDate parseDate(String raw, LocalDate asOf) {
    if (raw == null || raw.isBlank()) return null;
    try {
      String text =
          raw.length() == 8 && raw.chars().allMatch(Character::isDigit)
              ? raw.substring(0, 4) + "-" + raw.substring(4, 6) + "-" + raw.substring(6)
              : raw;
      if (text.length() != 10 || text.charAt(4) != '-' || text.charAt(7) != '-') return null;
      LocalDate date = LocalDate.parse(text);
      if (date.isAfter(asOf) || date.getYear() < 1950) return null;
      return date;
    } catch (RuntimeException ignored) {
      return null;
    }
  }

  private static BigDecimal parseCoord(String raw) {
    try {
      BigDecimal value = new BigDecimal(raw);
      if (value.precision() - value.scale() > 18) return null;
      return value;
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  private static void writeOutput(
      Path outDir,
      Map<String, DongPolygonLocator> locators,
      Map<String, PermitMetricsAccumulator> accumulators,
      LocalDate asOf,
      String sourceKind,
      GlobalAudit globalAudit)
      throws Exception {
    Files.createDirectories(outDir);
    var leaves =
        PermitSubCategoryCatalog.LEAF_CATEGORIES.stream()
            .map(
                l -> {
                  var m = new LinkedHashMap<String, Object>();
                  m.put("code", l.code());
                  m.put("id", l.id());
                  m.put("name", l.name());
                  m.put("categoryId", l.categoryId());
                  if (l.parentId() != null) m.put("parentId", l.parentId());
                  return m;
                })
            .toList();

    var assets = new ArrayList<Map<String, Object>>();
    String boundaryVersion = "";

    for (var region : NationalPlaybackService.REGIONS) {
      String regionId = region.id();
      var locator = locators.get(regionId);
      var acc = accumulators.get(regionId);
      if (boundaryVersion.isEmpty()) boundaryVersion = locator.boundaryVersion();

      var dongsMap = new LinkedHashMap<String, Map<String, long[]>>();
      for (var dong : locator.dongs()) {
        var leafMap = new LinkedHashMap<String, long[]>();
        for (int leaf = 0; leaf < acc.leafCount(); leaf++) {
          if (acc.hasAnyValue(dong.index(), leaf)) {
            leafMap.put(String.valueOf(leaf), acc.tuple(dong.index(), leaf));
          }
        }
        dongsMap.put(dong.code(), leafMap);
      }

      var unassignedMap = new LinkedHashMap<String, long[]>();
      int unassignedSlot = acc.dongCount();
      for (int leaf = 0; leaf < acc.leafCount(); leaf++) {
        if (acc.hasAnyValue(unassignedSlot, leaf)) {
          unassignedMap.put(String.valueOf(leaf), acc.tuple(unassignedSlot, leaf));
        }
      }

      var payload = new LinkedHashMap<String, Object>();
      payload.put("version", 1);
      payload.put("rulesVersion", "2026-12-16.v1");
      payload.put("regionId", regionId);
      payload.put("boundaryVersion", locator.boundaryVersion());
      payload.put("sourceAsOf", asOf.toString());
      payload.put("windowMonths", PermitMetricsAccumulator.WINDOW_MONTHS);
      payload.put("cohortWindowYears", PermitMetricsAccumulator.COHORT_WINDOW_YEARS);
      payload.put(
          "fields",
          List.of(
              "active",
              "open12m",
              "close12m",
              "c1",
              "s1",
              "c3",
              "s3",
              "c5",
              "s5",
              "tenureSumMonths",
              "tenureCount",
              "temp12m"));
      payload.put("leaves", leaves);
      payload.put("dongs", dongsMap);
      payload.put("unassigned", unassignedMap);
      payload.put("audit", acc.audit());

      String filename = regionId + ".json";
      byte[] bytes = JSON.writeValueAsBytes(payload);
      Files.write(outDir.resolve(filename), bytes);
      String sha = sha256(bytes);

      var asset = new LinkedHashMap<String, Object>();
      asset.put("regionId", regionId);
      asset.put("filename", filename);
      asset.put("dongCount", locator.dongs().size());
      asset.put("activeTotal", acc.totalActive());
      asset.put("assignedRows", acc.audit().assignedRows());
      asset.put("unassignedRows", acc.audit().unassignedRows());
      asset.put("sha256", sha);
      assets.add(asset);
    }

    var sourceManifest = new LinkedHashMap<String, Object>();
    sourceManifest.put("version", 1);
    sourceManifest.put("rulesVersion", "2026-12-16.v1");
    sourceManifest.put("sourceKind", sourceKind);
    sourceManifest.put("sourceAsOf", asOf.toString());
    sourceManifest.put("boundaryVersion", boundaryVersion);
    sourceManifest.put("windowMonths", PermitMetricsAccumulator.WINDOW_MONTHS);
    sourceManifest.put("cohortWindowYears", PermitMetricsAccumulator.COHORT_WINDOW_YEARS);
    sourceManifest.put("leafCount", leaves.size());
    sourceManifest.put("globalAudit", globalAudit);
    sourceManifest.put("assets", assets);
    Files.writeString(
        outDir.resolve("source.json"),
        JSON.writerWithDefaultPrettyPrinter().writeValueAsString(sourceManifest) + "\n");
  }

  private static String sha256(byte[] bytes) throws Exception {
    return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
  }

  record CategoryScanResult(
      Map<String, PermitMetricsAccumulator> accumulators,
      long unknownAddress,
      long missingCoord,
      long invalidCoord) {}

  private record GlobalAudit(long unknownAddressRows, long missingCoordRows, long invalidCoordRows) {}
}
