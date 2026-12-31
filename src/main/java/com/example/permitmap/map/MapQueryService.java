package com.example.permitmap.map;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

@Service
public class MapQueryService {
  public static final List<Category> CATEGORIES = loadCategories();
  private final JdbcTemplate jdbc;

  public MapQueryService(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  private static List<Category> loadCategories() {
    try (var stream = new ClassPathResource("map-categories.json").getInputStream()) {
      var entries = JsonMapper.builder().build().readTree(stream).path("categories");
      var result = new ArrayList<Category>();
      var ids = new HashSet<String>();
      for (var entry : entries) {
        String id = entry.path("id").asString();
        if (entry.path("sourceCrs").asInt() != 5174 || !id.matches("[a-z_]+") || !ids.add(id))
          throw new IllegalStateException("Invalid verified map category");
        result.add(new Category(id, entry.path("name").asString()));
      }
      if (result.isEmpty()) throw new IllegalStateException("Map categories are missing");
      return List.copyOf(result);
    } catch (IOException error) {
      throw new UncheckedIOException(error);
    }
  }

  public byte[] tile(int z, int x, int y, String category, LocalDate date) {
    if (z < 6 || z > 16 || x < 0 || y < 0 || x >= (1 << z) || y >= (1 << z))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "잘못된 타일 좌표입니다.");
    if (category != null && CATEGORIES.stream().noneMatch(c -> c.id().equals(category)))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "좌표계가 확인된 업종을 선택하세요.");
    var args = new ArrayList<Object>(List.of(z, x, y));
    // The compact, indexed serving snapshot is refreshed after data publication.
    String sql =
        """
        WITH bounds AS NOT MATERIALIZED (SELECT ST_TileEnvelope(?,?,?) AS geom), points AS (
          SELECT p.id,p.closed_on,p.geom
          FROM national_permit_map_tile_point p CROSS JOIN bounds b
          WHERE p.geom && ST_Expand(b.geom,(ST_XMax(b.geom)-ST_XMin(b.geom))*
        """;
    // Aggregate cells align with tile boundaries; only individual points need a buffer.
    sql += (z < 15 ? "0" : "64.0/4096") + ")";
    if (z < 15)
      sql +=
          " AND ST_X(p.geom)>=ST_XMin(b.geom) AND ST_X(p.geom)<ST_XMax(b.geom)"
              + " AND ST_Y(p.geom)>=ST_YMin(b.geom) AND ST_Y(p.geom)<ST_YMax(b.geom)";
    if (category != null) {
      sql += " AND p.category_id=?";
      args.add(category);
    }
    if (date != null) {
      sql += " AND p.permitted_on<=? AND (p.closed_on IS NULL OR p.closed_on>?)";
      args.add(date);
      args.add(date);
    }
    if (z < 15) {
      // Globally aligned 32-pixel cells, with no arbitrary row limit.
      double cell = 40075016.68557849 / (1 << z) / 16;
      sql +=
          """
          ), grouped AS (
            SELECT count(*) AS count,ST_SetSRID(ST_MakePoint(avg(ST_X(geom)),avg(ST_Y(geom))),3857) AS geom
            FROM points GROUP BY floor(ST_X(geom)/?),floor(ST_Y(geom)/?)
          ), encoded AS (
            SELECT count,ST_AsMVTGeom(g.geom,b.geom,4096,64,true) AS geom
            FROM grouped g CROSS JOIN bounds b
          ) SELECT ST_AsMVT(encoded.*,'businesses',4096,'geom') FROM encoded
          """;
      args.add(cell);
      args.add(cell);
    } else {
      args.add(date == null ? LocalDate.now(java.time.ZoneId.of("Asia/Seoul")) : date);
      sql +=
          """
          ), encoded AS (
            SELECT p.id::text AS id,1 AS count,
              CASE WHEN p.closed_on<=? THEN 1 ELSE 0 END AS closed,
              ST_AsMVTGeom(p.geom,b.geom,4096,64,true) AS geom
            FROM points p CROSS JOIN bounds b
          ) SELECT ST_AsMVT(encoded.*,'businesses',4096,'geom') FROM encoded
          """;
    }
    final String statement = sql;
    return jdbc.query(
        connection -> {
          var prepared = connection.prepareStatement(statement);
          prepared.setQueryTimeout(z < 15 ? 30 : 10);
          for (int i = 0; i < args.size(); i++) prepared.setObject(i + 1, args.get(i));
          return prepared;
        },
        (org.springframework.jdbc.core.ResultSetExtractor<byte[]>)
            rs -> rs.next() ? rs.getBytes(1) : new byte[0]);
  }

  public Item detail(long id) {
    var items =
        jdbc.query(
            """
            SELECT p.*,ST_X(l.geom) AS longitude,ST_Y(l.geom) AS latitude
            FROM national_permit_current p
            JOIN national_permit_location l ON l.permit_id=p.id AND l.content_hash=p.content_hash
              AND l.source_x=p.source_x AND l.source_y=p.source_y
            LEFT JOIN permit_category_crs c ON c.category_id=p.category_id
            JOIN permit_import_run r ON r.id=p.run_id AND r.status='COMPLETED'
            WHERE p.id=? AND l.source_crs=COALESCE(p.source_crs,c.source_crs)
            """,
            (rs, n) -> mapItem(rs),
            id);
    if (items.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "인허가를 찾을 수 없습니다.");
    return items.getFirst();
  }

  public SiteHistoryAnalyzer.SiteHistory siteHistory(long id) {
    Item target = detail(id);
    double lon = target.longitude();
    double lat = target.latitude();
    double dLon = 0.00018;
    double dLat = 0.00015;
    String sql =
        """
        SELECT p.id,p.category_id,p.name,p.business_type,p.road_address,p.lot_address,
               p.permitted_on,p.closed_on,ST_X(l.geom) AS longitude,ST_Y(l.geom) AS latitude
        FROM national_permit_location l
        JOIN national_permit_current p ON p.id=l.permit_id AND p.content_hash=l.content_hash
          AND p.source_x=l.source_x AND p.source_y=l.source_y
        LEFT JOIN permit_category_crs c ON c.category_id=p.category_id
        JOIN permit_import_run r ON r.id=p.run_id AND r.status='COMPLETED'
        WHERE l.geom && ST_MakeEnvelope(?,?,?,?,4326)
          AND l.source_crs=COALESCE(p.source_crs,c.source_crs)
        ORDER BY l.geom <-> ST_SetSRID(ST_MakePoint(?,?),4326)
        LIMIT 400
        """;
    List<Item> candidates =
        jdbc.query(
            connection -> {
              var prepared = connection.prepareStatement(sql);
              prepared.setQueryTimeout(3);
              prepared.setDouble(1, lon - dLon);
              prepared.setDouble(2, lat - dLat);
              prepared.setDouble(3, lon + dLon);
              prepared.setDouble(4, lat + dLat);
              prepared.setDouble(5, lon);
              prepared.setDouble(6, lat);
              return prepared;
            },
            (rs, n) -> mapItem(rs));
    return SiteHistoryAnalyzer.analyze(
        target, candidates, LocalDate.now(java.time.ZoneId.of("Asia/Seoul")));
  }

  public Result find(String bbox, String category, LocalDate date, int limit) {
    Bounds bounds = Bounds.parse(bbox);
    if (limit < 1 || limit > 500)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "limit은 1~500입니다.");
    if (category != null && CATEGORIES.stream().noneMatch(c -> c.id().equals(category)))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "좌표계가 확인된 업종을 선택하세요.");
    var args = new ArrayList<Object>();
    // KNN mixes nearby points from all import batches instead of reading old
    // heap pages first. Fence the parent lookup so LIMIT can consume matching
    // spatial candidates incrementally, including category/date predicates.
    String sql =
        """
        SELECT p.id,p.category_id,p.name,p.business_type,p.road_address,p.lot_address,p.permitted_on,p.closed_on,
               ST_X(l.geom) AS longitude,ST_Y(l.geom) AS latitude
        FROM national_permit_location l JOIN LATERAL (
          SELECT p.* FROM national_permit_current p
          LEFT JOIN permit_category_crs c ON c.category_id=p.category_id
          JOIN permit_import_run r ON r.id=p.run_id AND r.status='COMPLETED'
          WHERE p.id=l.permit_id AND p.content_hash=l.content_hash AND p.source_x=l.source_x AND p.source_y=l.source_y
            AND COALESCE(p.source_crs,c.source_crs)=l.source_crs
        """;
    if (category != null) {
      sql += " AND p.category_id=?";
      args.add(category);
    }
    if (date != null) {
      sql += " AND p.permitted_on<=? AND (p.closed_on IS NULL OR p.closed_on>?)";
      args.add(date);
      args.add(date);
    }
    sql +=
        " OFFSET 0) p ON TRUE WHERE ST_Intersects(l.geom,ST_MakeEnvelope(?,?,?,?,4326)) "
            + "ORDER BY l.geom <-> ST_SetSRID(ST_MakePoint(?,?),4326) LIMIT ?";
    args.addAll(
        List.of(
            bounds.west(),
            bounds.south(),
            bounds.east(),
            bounds.north(),
            (bounds.west() + bounds.east()) / 2,
            (bounds.south() + bounds.north()) / 2));
    args.add(limit + 1);
    final String statement = sql;
    List<Item> items =
        jdbc.query(
            connection -> {
              var prepared = connection.prepareStatement(statement);
              prepared.setQueryTimeout(3);
              for (int i = 0; i < args.size(); i++) prepared.setObject(i + 1, args.get(i));
              return prepared;
            },
            (rs, n) -> mapItem(rs));
    return new Result(
        List.copyOf(items.subList(0, Math.min(limit, items.size()))),
        limit,
        items.size() > limit,
        date,
        "LATEST_KNOWN_SOURCE");
  }

  public SearchResult search(
      String query,
      boolean includeClosed,
      String bbox,
      Double lng,
      Double lat,
      int limit,
      String cursor) {
    String trimmed = query == null ? "" : query.trim();
    String norm = trimmed.toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
    if (norm.length() < 2)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "상호명은 2글자 이상 입력해 주세요.");
    if (limit < 1 || limit > 50)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "limit은 1~50입니다.");
    if ((lng == null) != (lat == null)
        || (lng != null && (!Double.isFinite(lng) || !Double.isFinite(lat))))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "lng와 lat는 유효한 좌표여야 합니다.");
    SearchBounds scopeBounds = bbox != null && !bbox.isBlank() ? SearchBounds.parse(bbox) : null;
    SearchCursor parsedCursor =
        cursor != null && !cursor.isBlank() ? SearchCursor.parse(cursor) : null;

    var args = new ArrayList<Object>();
    String escaped = norm.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    String prefixPattern = escaped + "%";
    // Hybrid index matching: 2-char uses btree text_pattern_ops prefix; 3+ chars uses GIN pg_trgm.
    String matchPattern = norm.length() == 2 ? prefixPattern : "%" + escaped + "%";

    StringBuilder sql =
        new StringBuilder(
            """
            WITH ranked AS (
              SELECT p.id, p.category_id, p.name, p.business_type, p.road_address, p.lot_address,
                     p.permitted_on, p.closed_on, p.longitude, p.latitude,
                     CASE WHEN p.is_open THEN 0 ELSE 1 END AS open_rank,
                     CASE
                       WHEN p.name_norm = ? THEN 0
                       WHEN p.name_norm LIKE ? ESCAPE '\\' THEN 1
                       ELSE 2
                     END AS match_rank,
            """);
    args.add(norm);
    args.add(prefixPattern);
    if (lng != null) {
      sql.append(
          "         ((p.longitude - ?) * (p.longitude - ?) + (p.latitude - ?) * (p.latitude - ?)) AS dist_sq\n");
      args.add(lng);
      args.add(lng);
      args.add(lat);
      args.add(lat);
    } else {
      sql.append("         0.0::double precision AS dist_sq\n");
    }
    sql.append(
        """
              FROM national_permit_search_doc p
              WHERE p.name_norm LIKE ? ESCAPE '\\'
        """);
    args.add(matchPattern);
    if (!includeClosed) {
      sql.append("        AND p.is_open\n");
    }
    if (scopeBounds != null) {
      sql.append("        AND ST_Intersects(p.geom, ST_MakeEnvelope(?,?,?,?,4326))\n");
      args.addAll(
          List.of(
              scopeBounds.west(),
              scopeBounds.south(),
              scopeBounds.east(),
              scopeBounds.north()));
    }
    sql.append(
        """
            )
            SELECT id, category_id, name, business_type, road_address, lot_address,
                   permitted_on, closed_on, longitude, latitude,
                   open_rank, match_rank, dist_sq
            FROM ranked
        """);
    if (parsedCursor != null) {
      sql.append("WHERE (open_rank, match_rank, dist_sq, id) > (?, ?, ?, ?)\n");
      args.add(parsedCursor.openRank());
      args.add(parsedCursor.matchRank());
      args.add(parsedCursor.distSq());
      args.add(parsedCursor.id());
    }
    sql.append("ORDER BY open_rank, match_rank, dist_sq, id LIMIT ?");
    args.add(limit + 1);

    long started = System.nanoTime();
    final String statement = sql.toString();
    record RankedRow(Item item, SearchCursor cursor) {}
    List<RankedRow> rows =
        jdbc.query(
            connection -> {
              var prepared = connection.prepareStatement(statement);
              prepared.setQueryTimeout(3);
              for (int i = 0; i < args.size(); i++) prepared.setObject(i + 1, args.get(i));
              return prepared;
            },
            (rs, n) ->
                new RankedRow(
                    mapItem(rs),
                    new SearchCursor(
                        rs.getInt("open_rank"),
                        rs.getInt("match_rank"),
                        rs.getDouble("dist_sq"),
                        rs.getLong("id"))));
    long elapsedMs = Math.max(0L, (System.nanoTime() - started) / 1_000_000L);
    boolean hasMore = rows.size() > limit;
    int pageSize = Math.min(limit, rows.size());
    List<Item> items = new ArrayList<>(pageSize);
    for (int i = 0; i < pageSize; i++) items.add(rows.get(i).item());
    String nextCursor = hasMore && pageSize > 0 ? rows.get(pageSize - 1).cursor().encode() : null;
    return new SearchResult(List.copyOf(items), limit, nextCursor, hasMore, elapsedMs);
  }

  private static Item mapItem(java.sql.ResultSet rs) throws java.sql.SQLException {
    String categoryId = rs.getString("category_id");
    String name = rs.getString("name");
    String businessType = rs.getString("business_type");
    LocalDate permittedAt = rs.getObject("permitted_on", LocalDate.class);
    LocalDate closedAt = rs.getObject("closed_on", LocalDate.class);
    return new Item(
        rs.getLong("id"),
        categoryId,
        name,
        businessType,
        rs.getString("road_address"),
        rs.getString("lot_address"),
        permittedAt,
        closedAt,
        rs.getDouble("longitude"),
        rs.getDouble("latitude"),
        "CONVERTED",
        "https://sample.localdata.go.kr/public/" + categoryId + "/info");
  }

  public record Category(String id, String name) {}

  public record Item(
      long id,
      String categoryId,
      String categoryName,
      String subCategoryId,
      String subCategoryName,
      boolean brandReclassified,
      String lifecycleTag,
      String name,
      String businessType,
      String roadAddress,
      String lotAddress,
      LocalDate permittedAt,
      LocalDate closedAt,
      double longitude,
      double latitude,
      String coordinateStatus,
      String sourceUrl) {
    public Item(
        long id,
        String categoryId,
        String name,
        String businessType,
        String roadAddress,
        String lotAddress,
        LocalDate permittedAt,
        LocalDate closedAt,
        double longitude,
        double latitude,
        String coordinateStatus,
        String sourceUrl) {
      this(
          id,
          categoryId,
          PermitSubCategoryCatalog.categoryName(categoryId),
          resolveSubId(categoryId, businessType, name),
          resolveSubName(categoryId, businessType, name),
          isBrandReclassified(categoryId, businessType, name),
          PermitLifecycleClassifier.classify(name, permittedAt, closedAt).name(),
          name,
          businessType,
          roadAddress,
          lotAddress,
          permittedAt,
          closedAt,
          longitude,
          latitude,
          coordinateStatus,
          sourceUrl);
    }

    private static String resolveSubId(String categoryId, String businessType, String name) {
      var res = PermitSubCategoryCatalog.resolve(categoryId, businessType, name);
      return res != null && res.leaf().parentId() != null ? res.leaf().id() : null;
    }

    private static String resolveSubName(String categoryId, String businessType, String name) {
      var res = PermitSubCategoryCatalog.resolve(categoryId, businessType, name);
      return res != null && res.leaf().parentId() != null ? res.leaf().name() : null;
    }

    private static boolean isBrandReclassified(String categoryId, String businessType, String name) {
      var res = PermitSubCategoryCatalog.resolve(categoryId, businessType, name);
      return res != null && res.brandReclassified();
    }
  }

  public record Result(
      List<Item> items, int limit, boolean truncated, LocalDate date, String locationBasis) {}

  public record SearchResult(
      List<Item> items, int limit, String nextCursor, boolean hasMore, long elapsedMs) {}

  public record SearchCursor(int openRank, int matchRank, double distSq, long id) {
    public String encode() {
      return openRank + ":" + matchRank + ":" + distSq + ":" + id;
    }

    public static SearchCursor parse(String token) {
      try {
        String[] parts = token.split(":", -1);
        if (parts.length != 4) throw new IllegalArgumentException();
        int openRank = Integer.parseInt(parts[0]);
        int matchRank = Integer.parseInt(parts[1]);
        double distSq = Double.parseDouble(parts[2]);
        long id = Long.parseLong(parts[3]);
        if ((openRank != 0 && openRank != 1)
            || matchRank < 0
            || matchRank > 2
            || !Double.isFinite(distSq)
            || distSq < 0
            || id < 0) throw new IllegalArgumentException();
        return new SearchCursor(openRank, matchRank, distSq, id);
      } catch (RuntimeException error) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "유효하지 않은 cursor 값입니다.");
      }
    }
  }

  public record SearchBounds(double west, double south, double east, double north) {
    public static SearchBounds parse(String value) {
      try {
        String[] parts = value.split(",", -1);
        if (parts.length != 4) throw new IllegalArgumentException();
        double west = Double.parseDouble(parts[0]),
            south = Double.parseDouble(parts[1]),
            east = Double.parseDouble(parts[2]),
            north = Double.parseDouble(parts[3]);
        if (!Double.isFinite(west)
            || !Double.isFinite(south)
            || !Double.isFinite(east)
            || !Double.isFinite(north)
            || west < -180
            || east > 180
            || south < -90
            || north > 90
            || west >= east
            || south >= north) throw new IllegalArgumentException();
        return new SearchBounds(west, south, east, north);
      } catch (RuntimeException error) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "bbox는 서쪽,남쪽,동쪽,북쪽 순서의 유효한 WGS84 좌표여야 합니다.");
      }
    }
  }

  public record Bounds(double west, double south, double east, double north) {
    public static Bounds parse(String value) {
      try {
        String[] parts = value.split(",", -1);
        if (parts.length != 4) throw new IllegalArgumentException();
        double west = Double.parseDouble(parts[0]),
            south = Double.parseDouble(parts[1]),
            east = Double.parseDouble(parts[2]),
            north = Double.parseDouble(parts[3]);
        if (!Double.isFinite(west)
            || !Double.isFinite(south)
            || !Double.isFinite(east)
            || !Double.isFinite(north)
            || west < -180
            || east > 180
            || south < -90
            || north > 90
            || west >= east
            || south >= north
            || east - west > 1
            || north - south > 1) throw new IllegalArgumentException();
        return new Bounds(west, south, east, north);
      } catch (RuntimeException error) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "bbox는 서쪽,남쪽,동쪽,북쪽 순서이며 각 폭이 1도 이하여야 합니다.");
      }
    }
  }
}
