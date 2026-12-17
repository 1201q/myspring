package com.example.permitmap.ingestion.national;

import static com.example.permitmap.ingestion.national.NationalPermitBatchImporter.COLUMNS;
import static com.example.permitmap.ingestion.national.NationalPermitBatchImporter.fingerprint;
import static com.example.permitmap.ingestion.national.NationalPermitBatchImporter.readRows;
import static com.example.permitmap.ingestion.national.NationalPermitBatchImporter.verifySource;

import com.example.permitmap.PermitMapApplication;
import com.example.permitmap.map.MapQueryService;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import org.springframework.boot.SpringApplication;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Reconciles two verified full snapshots without interpreting absent permits as closures. */
@Service
public class NationalCurrentRefresh {
  private static final String CONTRACT = NationalRowNormalizer.sha256(
      "current-snapshot-refresh-v1".getBytes(java.nio.charset.StandardCharsets.UTF_8));
  private static final int BATCH_SIZE = 500;
  private static final String SEEN = "";
  private static final Path CATALOG = Path.of("docs/data-samples/national/category-catalog.json");
  private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;

  public NationalCurrentRefresh(JdbcTemplate jdbc, PlatformTransactionManager manager) {
    this.jdbc = jdbc;
    this.tx = new TransactionTemplate(manager);
    tx.setTimeout(1800);
  }

  public static void main(String[] args) throws IOException {
    List<String> positional = Arrays.stream(args).filter(arg -> !arg.equals("--check")).toList();
    boolean check = positional.size() != args.length;
    if (positional.size() != 4 && positional.size() != 5)
      throw new IllegalArgumentException("Expected database, previous directory, new directory, snapshot, optional category and --check");
    LocalDate snapshot = LocalDate.parse(positional.get(3));
    if (snapshot.isAfter(LocalDate.now(ZoneId.of("Asia/Seoul"))))
      throw new IllegalArgumentException("Snapshot cannot be in the future");
    var categories = MapQueryService.CATEGORIES.stream()
        .map(MapQueryService.Category::id)
        .filter(id -> positional.size() == 4 || id.equals(positional.get(4)))
        .toList();
    if (categories.isEmpty()) throw new IllegalArgumentException("Unknown map category");
    var app = new SpringApplication(PermitMapApplication.class);
    var databaseArguments = new ArrayList<>(List.of(NationalPermitImport.databaseArguments(
        Map.of("target", "postgres", "database", positional.getFirst()))));
    if (check) {
      databaseArguments.add("--spring.flyway.enabled=false");
      databaseArguments.add("--spring.datasource.hikari.read-only=true");
    }
    try (var context = app.run(databaseArguments.toArray(String[]::new))) {
      var refresh = context.getBean(NationalCurrentRefresh.class);
      for (String id : categories) {
        var category = NationalCategory.read(CATALOG, id);
        refresh.refresh(category, Path.of(positional.get(1), id + ".csv"),
            Path.of(positional.get(2), id + ".csv"), snapshot, check);
      }
    }
  }

  private Baseline latest(String category) {
    return jdbc.queryForObject(
        """
        SELECT source_as_of,source_sha256 FROM permit_import_run
        WHERE category_id=? AND status='COMPLETED'
        ORDER BY source_as_of DESC,finished_at DESC,id DESC LIMIT 1
        """,
        (rs, n) -> new Baseline(rs.getObject(1, LocalDate.class), rs.getString(2)), category);
  }

  public void refresh(NationalCategory category, Path oldFile, Path newFile, LocalDate snapshot, boolean check)
      throws IOException {
    String categoryId = category.id();
    System.out.println("CURRENT_REFRESH_START " + categoryId);
    String newSha = fingerprint(newFile);
    verifySource(category, newFile, newSha);
    Baseline baseline = latest(categoryId);
    if (baseline.date().equals(snapshot) && baseline.sha().equals(newSha)) {
      System.out.println("CURRENT_REFRESH_ALREADY_COMPLETED " + categoryId);
      return;
    }
    String oldSha = fingerprint(oldFile);
    verifySource(category, oldFile, oldSha);
    if (baseline.date().isAfter(snapshot) || !baseline.sha().equals(oldSha))
      throw new IllegalArgumentException("Previous CSV does not match the latest published run for " + categoryId);
    var hashes = new HashMap<String, String>();
    long oldRows = readRows(category, oldFile, row -> {
      var values = NationalRowNormalizer.normalize(category, row.toMap(), baseline.date(), "", row.getRecordNumber());
      if (hashes.put(identity(values), hash(values)) != null)
        throw new IllegalArgumentException("Duplicate identity in previous CSV at " + row.getRecordNumber());
    });
    if (oldRows == 0 || !fingerprint(oldFile).equals(oldSha))
      throw new IllegalArgumentException("Previous CSV is empty or changed while reading");

    String run = UUID.randomUUID().toString();
    if (check) {
      var scan = scan(category, newFile, snapshot, run, newSha, hashes, row -> {});
      System.out.println("CURRENT_REFRESH_CHECKED " + categoryId + " " + scan);
      return;
    }
    var result = tx.execute(status -> {
      jdbc.execute("SET LOCAL lock_timeout='5s'");
      jdbc.execute("SET LOCAL jit=off");
      if (jdbc.queryForObject("SELECT owner_run FROM permit_import_lock WHERE id=1 FOR UPDATE",
          String.class) != null || !baseline.equals(latest(categoryId)))
        throw new IllegalStateException("Another import owns the lock or changed the baseline");
      if (!"COMPLETED".equals(jdbc.queryForObject(
          "SELECT status FROM national_current_migration WHERE id=1", String.class)))
        throw new IllegalStateException("Current-table migration must be complete");
      jdbc.update("""
          INSERT INTO permit_import_run(id,category_id,source_sha256,contract_hash,source_file,
              source_as_of,started_at,status) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP,'STAGING')
          """, run, categoryId, newSha, CONTRACT, newFile.toAbsolutePath().toString(), snapshot);
      Scan scan;
      var batch = new ArrayList<Object[]>(BATCH_SIZE);
      try {
        scan = scan(category, newFile, snapshot, run, newSha, hashes, values -> {
          batch.add(values);
          if (batch.size() == BATCH_SIZE) save(batch);
        });
      } catch (IOException error) {
        throw new UncheckedIOException(error);
      }
      if (!batch.isEmpty()) save(batch);
      return publish(categoryId, run, snapshot, scan.rows());
    });
    System.out.println("CURRENT_REFRESH_COMPLETED " + categoryId + " " + result);
  }

  private Scan scan(NationalCategory category, Path newFile, LocalDate snapshot, String run,
      String newSha, Map<String, String> hashes, Consumer<Object[]> changed) throws IOException {
    long[] added = {0}, updated = {0};
    long rows = readRows(category, newFile, row -> {
      var values = NationalRowNormalizer.normalize(category, row.toMap(), snapshot, run, row.getRecordNumber());
      String previous = hashes.put(identity(values), SEEN);
      if (SEEN.equals(previous))
        throw new IllegalArgumentException("Duplicate identity in new CSV at " + row.getRecordNumber());
      if (hash(values).equals(previous)) return;
      if (previous == null) added[0]++;
      else updated[0]++;
      changed.accept(values);
    });
    if (rows == 0 || !fingerprint(newFile).equals(newSha))
      throw new IllegalArgumentException("New CSV is empty or changed while reading");
    long absent = hashes.size() - rows;
    return new Scan(rows, added[0], updated[0], absent);
  }

  private static String identity(Object[] values) {
    return values[2] + "\0" + values[3];
  }

  private static String hash(Object[] values) {
    return (String) values[values.length - 1];
  }

  private void save(ArrayList<Object[]> batch) {
    jdbc.batchUpdate("INSERT INTO permit_import_stage(run_id,row_no,municipality_code,management_number,"
        + COLUMNS + ") VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch);
    batch.clear();
  }

  private Result publish(String category, String run, LocalDate snapshot, long sourceRows) {
    jdbc.update("""
        CREATE TEMP TABLE refresh_rows ON COMMIT DROP AS
        SELECT s.*, p.id AS permit_id
        FROM permit_import_stage s
        LEFT JOIN LATERAL (
          SELECT id,content_hash FROM national_permit_current
          WHERE category_id=? AND municipality_code=s.municipality_code
            AND management_number=s.management_number OFFSET 0
        ) p ON true
        WHERE s.run_id=? AND p.content_hash IS DISTINCT FROM s.content_hash
        """, category, run);
    jdbc.execute("CREATE INDEX ON refresh_rows(permit_id)");
    jdbc.execute("ANALYZE refresh_rows");
    jdbc.execute("SET LOCAL enable_hashjoin=off");
    jdbc.execute("SET LOCAL enable_mergejoin=off");
    String oldColumns = qualified("p");
    int archived = jdbc.update("INSERT INTO national_permit_history(permit_id,run_id,observed_at,source_as_of,"
        + COLUMNS + ") SELECT p.id,p.run_id,p.observed_at,p.source_as_of," + oldColumns
        + " FROM refresh_rows s JOIN national_permit_current p ON p.id=s.permit_id");
    int updated = jdbc.update("UPDATE national_permit_current p SET (" + COLUMNS + ")=("
        + qualified("s") + "),run_id=?,last_seen_run_id=?,source_as_of=?,observed_at=CURRENT_TIMESTAMP"
        + " FROM refresh_rows s WHERE p.id=s.permit_id", run, run, snapshot);
    if (archived != updated) throw new IllegalStateException("Current and history counts differ");
    jdbc.execute("CREATE TEMP TABLE refreshed_ids(id bigint PRIMARY KEY) ON COMMIT DROP");
    jdbc.update("INSERT INTO refreshed_ids SELECT permit_id FROM refresh_rows WHERE permit_id IS NOT NULL");
    int inserted = jdbc.update("WITH inserted AS ("
        + "INSERT INTO national_permit_current(category_id,municipality_code,management_number,created_run_id,"
        + "last_seen_run_id,run_id,observed_at,source_as_of," + COLUMNS + ") "
        + "SELECT ?,s.municipality_code,s.management_number,?,?,?,CURRENT_TIMESTAMP,?," + qualified("s")
        + " FROM refresh_rows s WHERE s.permit_id IS NULL RETURNING id)"
        + " INSERT INTO refreshed_ids SELECT id FROM inserted", category, run, run, run, snapshot);
    jdbc.execute("ANALYZE refreshed_ids");
    refreshLocations();
    long unchanged = sourceRows - inserted - updated;
    jdbc.update("""
        UPDATE permit_import_run SET status='COMPLETED',finished_at=CURRENT_TIMESTAMP,processed_rows=?,
          inserted_count=?,updated_count=?,unchanged_count=? WHERE id=?
        """, sourceRows, inserted, updated, unchanged, run);
    jdbc.update("DELETE FROM permit_import_stage WHERE run_id=?", run);
    return new Result(run, sourceRows, inserted, updated, unchanged);
  }

  private void refreshLocations() {
    jdbc.execute("""
        WITH projected AS MATERIALIZED (
          SELECT p.id,p.content_hash,p.source_x,p.source_y,
            ST_Transform(ST_SetSRID(ST_MakePoint(p.source_x::float8,p.source_y::float8),5174),4326) AS geom
          FROM refreshed_ids i JOIN national_permit_current p ON p.id=i.id
          LEFT JOIN permit_category_crs c ON c.category_id=p.category_id
          WHERE COALESCE(p.source_crs,c.source_crs)=5174
            AND p.source_x BETWEEN -200000 AND 700000 AND p.source_y BETWEEN -200000 AND 700000
        )
        INSERT INTO national_permit_location(permit_id,content_hash,source_crs,source_x,source_y,geom,conversion_method)
        SELECT id,content_hash,5174,source_x,source_y,geom,'EPSG:5174->4326;basis:permit-refresh;PostGIS:'||PostGIS_Lib_Version()
        FROM projected WHERE ST_X(geom) BETWEEN 124 AND 132 AND ST_Y(geom) BETWEEN 32 AND 39.5
        ON CONFLICT(permit_id) DO UPDATE SET content_hash=EXCLUDED.content_hash,source_crs=EXCLUDED.source_crs,
          source_x=EXCLUDED.source_x,source_y=EXCLUDED.source_y,geom=EXCLUDED.geom,
          conversion_method=EXCLUDED.conversion_method,converted_at=CURRENT_TIMESTAMP
        """);
  }

  private static String qualified(String alias) {
    return Arrays.stream(COLUMNS.split(",")).map(column -> alias + "." + column)
        .collect(Collectors.joining(","));
  }

  private record Baseline(LocalDate date, String sha) {}

  private record Scan(long rows, long added, long updated, long absent) {}

  private record Result(String run, long rows, int inserted, int updated, long unchanged) {}
}
