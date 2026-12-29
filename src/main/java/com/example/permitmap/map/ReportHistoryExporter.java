package com.example.permitmap.map;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;
import tools.jackson.databind.json.JsonMapper;

/** Offline staging only. Source identifiers and street strings never enter serialized cells. */
public final class ReportHistoryExporter implements NationalPermitMetricsExporter.ReportSink {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final Pattern UNIT = Pattern.compile(".*[0-9]층.*[0-9]호.*");
  private static final Pattern SPACE = Pattern.compile("\\s+");
  private final LocalDate asOf;
  private final LocalDate[] observations = new LocalDate[121];
  private final Map<String, Map<String, Map<Integer, Cell>>> regions = new TreeMap<>();
  private final Map<String, List<Event>> locations = new HashMap<>();

  static final class Cell {
    public int active;
    public int missingDates;
    public int[] stock = new int[121];
    public int[] cohort = new int[6];
    public Map<Integer,Integer> operating = new TreeMap<>();
    public Map<Integer,Integer> closed = new TreeMap<>();
    public int eligible, incomplete, ambiguous, same, different;
    public Map<Integer,Integer> gaps = new TreeMap<>();
  }

  private record Event(String id, int leaf, LocalDate open, LocalDate close, Cell cell) {}

  ReportHistoryExporter(LocalDate asOf) {
    this.asOf = asOf;
    for (int i=0; i<observations.length; i++) {
      observations[i] = YearMonth.from(asOf).minusMonths(121-i).atEndOfMonth();
    }
  }

  Cell cell(String region, String dong, int leaf) {
    return regions.computeIfAbsent(region,k->new TreeMap<>())
        .computeIfAbsent(dong,k->new TreeMap<>()).computeIfAbsent(leaf,k->new Cell());
  }

  @Override
  public void accept(String region, String dong, int leaf, LocalDate open, LocalDate close,
      String status, String name, String road, String id) {
    if (PermitLifecycleClassifier.classify(name,open,close)
        != PermitLifecycleClassifier.LifecycleClass.NORMAL) return;
    Cell c = cell(region,dong,leaf);
    boolean ended = status != null && status.contains("폐업");
    boolean active = !ended && (status == null || status.isBlank() || status.equals("영업/정상"))
        && close == null;
    if (active) c.active++;
    if (open == null || (ended && close == null)) {
      c.missingDates++;
      return;
    }
    if (active) c.operating.merge((int)ChronoUnit.MONTHS.between(open,asOf),1,Integer::sum);
    if (close != null && close.isAfter(asOf.minusYears(5))) {
      c.closed.merge((int)ChronoUnit.MONTHS.between(open,close),1,Integer::sum);
    }
    if (close != null || active) {
      int start = (int)ChronoUnit.MONTHS.between(YearMonth.from(observations[0]),YearMonth.from(open));
      for (int i=Math.max(0,start); i<observations.length; i++) {
        if (close != null && !close.isAfter(observations[i])) break;
        c.stock[i]++;
      }
    }
    if (open.isAfter(asOf.minusYears(10)) && !open.isAfter(asOf.minusYears(5))) {
      for (int y=0; y<=5; y++) {
        if (close == null || !close.isBefore(open.plusYears(y))) c.cohort[y]++;
      }
    }
    boolean eligible = eligible(close);
    if (eligible) c.eligible++;
    if (id.isBlank() || !UNIT.matcher(road).matches()) {
      if (eligible) c.incomplete++;
      return;
    }
    String key = dong.substring(0,5) + ":" + SPACE.matcher(road).replaceAll("");
    locations.computeIfAbsent(key,k->new ArrayList<>()).add(new Event(id,leaf,open,close,c));
  }

  private boolean eligible(LocalDate close) {
    return close != null && close.isAfter(asOf.minusYears(5).minusDays(365))
        && !close.isAfter(asOf.minusDays(365));
  }

  void match() {
    for (var events : locations.values()) {
      events.sort(Comparator.comparing(Event::open));
      var claims = new IdentityHashMap<Event,List<Event>>();
      for (Event prior : events) {
        if (!eligible(prior.close)) continue;
        Event first = null;
        for (Event next : events) {
          if (next.open.isAfter(prior.close.plusDays(365))) break;
          if (!next.open.isAfter(prior.close) || next.id.equals(prior.id)) continue;
          if (first == null) first = next;
          else {
            if (first.open.equals(next.open)) {
              prior.cell.ambiguous++;
              first = null;
            }
            break;
          }
        }
        if (first != null) claims.computeIfAbsent(first,k->new ArrayList<>()).add(prior);
      }
      claims.forEach((next, priors)->{
        if (priors.size()!=1) {
          priors.forEach(prior->prior.cell.ambiguous++);
          return;
        }
        var prior = priors.getFirst();
        var c = prior.cell;
        var leaves = PermitSubCategoryCatalog.LEAF_CATEGORIES;
        if (leaves.get(prior.leaf).categoryId().equals(leaves.get(next.leaf).categoryId())) c.same++;
        else c.different++;
        c.gaps.merge((int)ChronoUnit.DAYS.between(prior.close,next.open),1,Integer::sum);
      });
    }
    locations.clear();
  }

  public static void main(String[] args) throws Exception {
    Path csv = Path.of(args[0]), out = Path.of(args[1]);
    var locators = NationalPermitMetricsExporter.loadLocators(Path.of("frontend/public/data/dongs"));
    var date = NationalPermitMetricsExporter.resolveCsvAsOf(csv);
    var exporter = new ReportHistoryExporter(date);
    var leaves = PermitSubCategoryCatalog.LEAF_CATEGORIES;
    for (var category : MapQueryService.CATEGORIES) {
      NationalPermitMetricsExporter.scanCategoryCsv(category.id(),csv,locators,date,leaves.size(),exporter);
    }
    exporter.match();
    Files.createDirectories(out);
    for (var entry : exporter.regions.entrySet()) {
      String region = entry.getKey();
      JSON.writeValue(out.resolve(region+".json").toFile(),Map.of(
          "sourceAsOf",date.toString(),"boundaryVersion",locators.get(region).boundaryVersion(),
          "leafIds",leaves.stream().map(PermitSubCategoryCatalog.LeafCategory::id).toList(),
          "months",Arrays.stream(exporter.observations).map(d->YearMonth.from(d).toString()).toList(),
          "dongs",entry.getValue()));
    }
  }
}
