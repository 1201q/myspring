package com.example.permitmap.map;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure domain analyzer that builds a building/unit-level opening & closure history ("자리 이력")
 * from raw permit candidates around a selected business.
 *
 * <p>Key safeguards:
 * <ul>
 *   <li>Filters nearby spatial candidates down to the same building using normalized road/lot
 *       building keys (preventing adjacent buildings within ~15m from leaking in).
 *   <li>Excludes clerical/short-term noise ({@code SAME_DAY_CANCEL}, {@code TEMPORARY} ≤ 45d)
 *       from turnover counts, duration stats, and previous-store matching.
 *   <li>Distinguishes match precision ({@code SAME_UNIT} / {@code SAME_FLOOR} /
 *       {@code SAME_BUILDING}) and balances precision with temporal proximity so an older
 *       unit-matched record (e.g. closed 2+ years earlier) does not override a much more recent
 *       closure in the same building when unit notation was omitted.
 * </ul>
 */
public final class SiteHistoryAnalyzer {
  static final int MAX_TIMELINE_ITEMS = 50;
  private static final long MAX_CLOSE_AFTER_OPEN_GRACE_DAYS = 30L;
  private static final long UNIT_PRIORITY_MAX_GAP_DAYS = 365L;
  private static final long RECENT_BUILDING_OVERRIDE_DAYS = 180L;
  private static final double FALLBACK_EXACT_COORD_METERS = 3.0;

  private static final List<String[]> SIDO_SHORT_RULES =
      List.of(
          new String[] {"서울특별시", "서울"},
          new String[] {"부산광역시", "부산"},
          new String[] {"대구광역시", "대구"},
          new String[] {"인천광역시", "인천"},
          new String[] {"광주광역시", "광주"},
          new String[] {"대전광역시", "대전"},
          new String[] {"울산광역시", "울산"},
          new String[] {"세종특별자치시", "세종"},
          new String[] {"전남광주통합특별시", "전남광주"},
          new String[] {"경기도", "경기"},
          new String[] {"강원특별자치도", "강원"},
          new String[] {"강원도", "강원"},
          new String[] {"충청북도", "충북"},
          new String[] {"충청남도", "충남"},
          new String[] {"전북특별자치도", "전북"},
          new String[] {"전라북도", "전북"},
          new String[] {"전라남도", "전남"},
          new String[] {"경상북도", "경북"},
          new String[] {"경상남도", "경남"},
          new String[] {"제주특별자치도", "제주"});

  private static final Pattern PARENS = Pattern.compile("\\([^)]*\\)");
  private static final Pattern ROAD_BUILDING =
      Pattern.compile("^(.+?(?:로|길|거리)\\s*\\d+(?:-\\d+)?)(?:\\s|,|$)");
  private static final Pattern LOT_BUILDING =
      Pattern.compile("^(.+?(?:동|읍|면|리|가)\\s+(?:산\\s*)?\\d+(?:-\\d+)?)(?:번지)?(?:\\s|,|$)");
  private static final Pattern BASEMENT_FLOOR =
      Pattern.compile("(?:지하|지|(?<![A-Za-z0-9])B)\\s*(\\d+)\\s*(?:층|F)?", Pattern.CASE_INSENSITIVE);
  private static final Pattern ABOVE_FLOOR =
      Pattern.compile("(?<!\\d)(\\d{1,2})\\s*(?:층|F)(?![A-Za-z0-9])", Pattern.CASE_INSENSITIVE);
  private static final Pattern ROOM_UNIT =
      Pattern.compile("(?<![A-Za-z0-9-])([A-Za-z]?\\d{1,4}(?:-\\d{1,2})?)\\s*호(?![가-힣A-Za-z0-9])");

  private SiteHistoryAnalyzer() {}

  public static SiteHistory analyze(
      MapQueryService.Item target, List<MapQueryService.Item> nearbyCandidates, LocalDate today) {
    AddressParts targetAddr = parseAddress(target.roadAddress(), target.lotAddress());

    List<CandidateEntry> sameBuilding = new ArrayList<>();
    boolean targetIncluded = false;
    for (MapQueryService.Item item : nearbyCandidates) {
      if (item.id() == target.id()) {
        sameBuilding.add(new CandidateEntry(item, targetAddr, classify(item)));
        targetIncluded = true;
        continue;
      }
      AddressParts addr = parseAddress(item.roadAddress(), item.lotAddress());
      if (isSameBuilding(target, targetAddr, item, addr)) {
        sameBuilding.add(new CandidateEntry(item, addr, classify(item)));
      }
    }
    if (!targetIncluded) {
      sameBuilding.add(new CandidateEntry(target, targetAddr, classify(target)));
    }

    int excludedNoiseCount = 0;
    List<CandidateEntry> normalEntries = new ArrayList<>();
    for (CandidateEntry entry : sameBuilding) {
      if (entry.lifecycle() != PermitLifecycleClassifier.LifecycleClass.NORMAL) {
        excludedNoiseCount++;
      } else {
        normalEntries.add(entry);
      }
    }

    LocalDate fiveYearsAgo = today.minusYears(5);
    Summary buildingSummary = summarize(normalEntries, fiveYearsAgo, excludedNoiseCount);

    UnitSummary unitSummary = null;
    if (targetAddr.unit().hasAny()) {
      List<CandidateEntry> sameUnitEntries = new ArrayList<>();
      for (CandidateEntry entry : normalEntries) {
        if (entry.item().id() == target.id()) {
          sameUnitEntries.add(entry);
          continue;
        }
        UnitMatch match = matchUnit(targetAddr.unit(), entry.addr().unit());
        if (targetAddr.unit().room() != null) {
          if (match == UnitMatch.SAME_UNIT) sameUnitEntries.add(entry);
        } else if (match == UnitMatch.SAME_UNIT || match == UnitMatch.SAME_FLOOR) {
          sameUnitEntries.add(entry);
        }
      }
      if (sameUnitEntries.size() >= 2) {
        Summary s = summarize(sameUnitEntries, fiveYearsAgo, 0);
        unitSummary =
            new UnitSummary(
                targetAddr.unit().label(),
                s.totalCount(),
                s.activeCount(),
                s.closedCount(),
                s.recent5yClosedCount(),
                s.medianDurationDays());
      }
    }

    PreviousBusiness previous = findPreviousBusiness(target, targetAddr, normalEntries);

    List<CandidateEntry> sorted = new ArrayList<>(normalEntries);
    sorted.sort(
        Comparator.comparing(
                (CandidateEntry e) -> e.item().permittedAt(),
                Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(
                (CandidateEntry e) -> e.item().closedAt(),
                Comparator.nullsFirst(Comparator.reverseOrder()))
            .thenComparing(Comparator.comparingLong((CandidateEntry e) -> e.item().id()).reversed()));

    int limit = Math.min(MAX_TIMELINE_ITEMS, sorted.size());
    List<TimelineItem> timeline = new ArrayList<>(limit);
    for (int i = 0; i < limit; i++) {
      CandidateEntry entry = sorted.get(i);
      MapQueryService.Item item = entry.item();
      MatchScope scope =
          item.id() == target.id()
              ? MatchScope.SELF
              : toMatchScope(matchUnit(targetAddr.unit(), entry.addr().unit()));
      timeline.add(
          new TimelineItem(
              item.id(),
              item.name(),
              item.categoryId(),
              item.categoryName(),
              item.subCategoryId(),
              item.subCategoryName(),
              item.businessType(),
              item.permittedAt(),
              item.closedAt(),
              durationDays(item.permittedAt(), item.closedAt(), today),
              entry.addr().unit().label(),
              scope.name(),
              item.id() == target.id()));
    }

    return new SiteHistory(
        target.id(),
        buildingDisplayAddress(target),
        targetAddr.unit().label(),
        buildingSummary,
        unitSummary,
        previous,
        List.copyOf(timeline),
        normalEntries.size());
  }

  private static PermitLifecycleClassifier.LifecycleClass classify(MapQueryService.Item item) {
    return PermitLifecycleClassifier.classify(item.name(), item.permittedAt(), item.closedAt());
  }

  private static Summary summarize(
      List<CandidateEntry> entries, LocalDate fiveYearsAgo, int excludedNoiseCount) {
    int active = 0;
    int closed = 0;
    int recent5yClosed = 0;
    List<Long> closedDurations = new ArrayList<>();
    for (CandidateEntry entry : entries) {
      MapQueryService.Item item = entry.item();
      if (item.closedAt() == null) {
        active++;
      } else {
        closed++;
        if (!item.closedAt().isBefore(fiveYearsAgo)) {
          recent5yClosed++;
        }
        if (item.permittedAt() != null && !item.closedAt().isBefore(item.permittedAt())) {
          closedDurations.add(ChronoUnit.DAYS.between(item.permittedAt(), item.closedAt()));
        }
      }
    }
    Long medianDays = null;
    Long avgDays = null;
    if (!closedDurations.isEmpty()) {
      closedDurations.sort(Long::compareTo);
      int n = closedDurations.size();
      medianDays =
          n % 2 == 1
              ? closedDurations.get(n / 2)
              : Math.round((closedDurations.get(n / 2 - 1) + closedDurations.get(n / 2)) / 2.0);
      long sum = 0;
      for (long d : closedDurations) sum += d;
      avgDays = Math.round((double) sum / n);
    }
    return new Summary(
        entries.size(), active, closed, recent5yClosed, medianDays, avgDays, excludedNoiseCount);
  }

  private static PreviousBusiness findPreviousBusiness(
      MapQueryService.Item target, AddressParts targetAddr, List<CandidateEntry> normalEntries) {
    LocalDate targetOpen = target.permittedAt();
    if (targetOpen == null) return null;

    record ScoredCandidate(
        CandidateEntry entry, MatchScope scope, long gapDays, long effectiveScore) {}

    ScoredCandidate bestUnit = null;
    ScoredCandidate bestOther = null;

    for (CandidateEntry entry : normalEntries) {
      MapQueryService.Item item = entry.item();
      if (item.id() == target.id() || item.closedAt() == null) continue;
      long diffFromOpen = ChronoUnit.DAYS.between(item.closedAt(), targetOpen);
      if (diffFromOpen < -MAX_CLOSE_AFTER_OPEN_GRACE_DAYS) continue;

      UnitMatch match = matchUnit(targetAddr.unit(), entry.addr().unit());
      if (match == UnitMatch.DIFFERENT_UNIT) continue;

      long gapDays = Math.abs(diffFromOpen);
      // Slight penalty when recorded closure date is after target's permit date (clerical lag).
      long effectiveScore = diffFromOpen < 0 ? gapDays + 15L : gapDays;
      MatchScope scope = toMatchScope(match);
      ScoredCandidate candidate = new ScoredCandidate(entry, scope, gapDays, effectiveScore);

      if (scope == MatchScope.SAME_UNIT) {
        if (bestUnit == null || candidate.effectiveScore() < bestUnit.effectiveScore()) {
          bestUnit = candidate;
        }
      } else {
        if (bestOther == null
            || candidate.effectiveScore() < bestOther.effectiveScore()
            || (candidate.effectiveScore() == bestOther.effectiveScore()
                && scope == MatchScope.SAME_FLOOR
                && bestOther.scope() == MatchScope.SAME_BUILDING)) {
          bestOther = candidate;
        }
      }
    }

    ScoredCandidate chosen;
    if (bestUnit != null) {
      // Prevent matching a stale unit-matched closure (>1yr earlier) over a much more recent
      // closure in the same building whose unit info was omitted.
      if (bestOther != null
          && bestUnit.gapDays() > UNIT_PRIORITY_MAX_GAP_DAYS
          && bestOther.gapDays() <= RECENT_BUILDING_OVERRIDE_DAYS) {
        chosen = bestOther;
      } else {
        chosen = bestUnit;
      }
    } else {
      chosen = bestOther;
    }

    if (chosen == null) return null;
    MapQueryService.Item prev = chosen.entry().item();
    Long dur =
        prev.permittedAt() != null && !prev.closedAt().isBefore(prev.permittedAt())
            ? ChronoUnit.DAYS.between(prev.permittedAt(), prev.closedAt())
            : null;
    boolean possibleTransfer =
        chosen.gapDays() <= MAX_CLOSE_AFTER_OPEN_GRACE_DAYS
            && normalizeName(target.name()).equals(normalizeName(prev.name()))
            && !normalizeName(target.name()).isEmpty();

    return new PreviousBusiness(
        prev.id(),
        prev.name(),
        prev.categoryId(),
        prev.categoryName(),
        prev.subCategoryId(),
        prev.subCategoryName(),
        prev.businessType(),
        prev.permittedAt(),
        prev.closedAt(),
        dur,
        chosen.entry().addr().unit().label(),
        chosen.scope().name(),
        possibleTransfer);
  }

  private static MatchScope toMatchScope(UnitMatch match) {
    return switch (match) {
      case SAME_UNIT -> MatchScope.SAME_UNIT;
      case SAME_FLOOR -> MatchScope.SAME_FLOOR;
      case SAME_BUILDING, DIFFERENT_UNIT -> MatchScope.SAME_BUILDING;
    };
  }

  static boolean isSameBuilding(
      MapQueryService.Item a, AddressParts addrA, MapQueryService.Item b, AddressParts addrB) {
    boolean bothHaveRoad = addrA.roadBuildingKey() != null && addrB.roadBuildingKey() != null;
    if (bothHaveRoad) {
      if (addrA.roadBuildingKey().equals(addrB.roadBuildingKey())) return true;
      // Road building numbers are authoritative when both exist; only fall back to lot if lot matches.
      if (addrA.lotBuildingKey() != null
          && addrB.lotBuildingKey() != null
          && addrA.lotBuildingKey().equals(addrB.lotBuildingKey())) {
        return true;
      }
      return false;
    }
    if (addrA.lotBuildingKey() != null && addrB.lotBuildingKey() != null) {
      return addrA.lotBuildingKey().equals(addrB.lotBuildingKey());
    }
    return haversineMeters(a.latitude(), a.longitude(), b.latitude(), b.longitude())
        <= FALLBACK_EXACT_COORD_METERS;
  }

  static AddressParts parseAddress(String roadAddress, String lotAddress) {
    String roadKey = null;
    String roadTail = "";
    if (roadAddress != null && !roadAddress.isBlank()) {
      String cleaned = normalizeSido(stripParens(roadAddress));
      Matcher m = ROAD_BUILDING.matcher(cleaned);
      if (m.find()) {
        roadKey = compactKey(m.group(1));
        roadTail = cleaned.substring(m.end());
      } else {
        int comma = cleaned.indexOf(',');
        roadTail = comma >= 0 ? cleaned.substring(comma + 1) : "";
      }
    }

    String lotKey = null;
    String lotTail = "";
    if (lotAddress != null && !lotAddress.isBlank()) {
      String cleaned = normalizeSido(stripParens(lotAddress));
      Matcher m = LOT_BUILDING.matcher(cleaned);
      if (m.find()) {
        lotKey = compactKey(m.group(1).replace("번지", ""));
        lotTail = cleaned.substring(m.end());
      } else {
        int comma = cleaned.indexOf(',');
        lotTail = comma >= 0 ? cleaned.substring(comma + 1) : "";
      }
    }

    UnitInfo unit = parseUnit(roadTail + " " + lotTail);
    return new AddressParts(roadKey, lotKey, unit);
  }

  static UnitInfo parseUnit(String detailText) {
    if (detailText == null || detailText.isBlank()) return UnitInfo.EMPTY;
    String floor = null;
    String floorLabel = null;
    Matcher basement = BASEMENT_FLOOR.matcher(detailText);
    if (basement.find()) {
      String n = basement.group(1);
      floor = "B" + n;
      floorLabel = "지하" + n + "층";
    } else {
      Matcher above = ABOVE_FLOOR.matcher(detailText);
      if (above.find()) {
        String n = above.group(1);
        floor = n + "F";
        floorLabel = n + "층";
      }
    }
    String room = null;
    Matcher roomMatcher = ROOM_UNIT.matcher(detailText);
    if (roomMatcher.find()) {
      room = roomMatcher.group(1).toUpperCase(Locale.ROOT) + "호";
    }
    String label = null;
    if (floorLabel != null && room != null) label = floorLabel + " " + room;
    else if (floorLabel != null) label = floorLabel;
    else if (room != null) label = room;
    return new UnitInfo(floor, room, label);
  }

  static UnitMatch matchUnit(UnitInfo a, UnitInfo b) {
    if (!a.hasAny() || !b.hasAny()) return UnitMatch.SAME_BUILDING;
    if (a.floor() != null && b.floor() != null && !a.floor().equals(b.floor())) {
      return UnitMatch.DIFFERENT_UNIT;
    }
    if (a.room() != null && b.room() != null) {
      return a.room().equals(b.room()) ? UnitMatch.SAME_UNIT : UnitMatch.DIFFERENT_UNIT;
    }
    if (a.floor() != null && b.floor() != null && a.floor().equals(b.floor())) {
      return UnitMatch.SAME_FLOOR;
    }
    return UnitMatch.SAME_BUILDING;
  }

  private static String stripParens(String raw) {
    return PARENS.matcher(raw).replaceAll(" ").replaceAll("\\s+", " ").trim();
  }

  private static String normalizeSido(String text) {
    for (String[] rule : SIDO_SHORT_RULES) {
      if (text.startsWith(rule[0] + " ")) {
        return rule[1] + text.substring(rule[0].length());
      }
    }
    return text;
  }

  private static String compactKey(String text) {
    return text.toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
  }

  private static String normalizeName(String name) {
    if (name == null) return "";
    return name.toLowerCase(Locale.ROOT).replaceAll("[\\s()\\-_.·]+", "");
  }

  private static Long durationDays(LocalDate permittedAt, LocalDate closedAt, LocalDate today) {
    if (permittedAt == null) return null;
    LocalDate end = closedAt != null ? closedAt : today;
    if (end.isBefore(permittedAt)) return null;
    return ChronoUnit.DAYS.between(permittedAt, end);
  }

  private static String buildingDisplayAddress(MapQueryService.Item item) {
    String raw =
        item.roadAddress() != null && !item.roadAddress().isBlank()
            ? item.roadAddress()
            : item.lotAddress();
    if (raw == null || raw.isBlank()) return "";
    String cleaned = stripParens(raw);
    int comma = cleaned.indexOf(',');
    return (comma >= 0 ? cleaned.substring(0, comma) : cleaned).trim();
  }

  private static double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
    double r = 6_371_000.0;
    double dLat = Math.toRadians(lat2 - lat1);
    double dLon = Math.toRadians(lon2 - lon1);
    double a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1))
                * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2)
                * Math.sin(dLon / 2);
    return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private record CandidateEntry(
      MapQueryService.Item item,
      AddressParts addr,
      PermitLifecycleClassifier.LifecycleClass lifecycle) {}

  record AddressParts(String roadBuildingKey, String lotBuildingKey, UnitInfo unit) {}

  record UnitInfo(String floor, String room, String label) {
    static final UnitInfo EMPTY = new UnitInfo(null, null, null);

    boolean hasAny() {
      return floor != null || room != null;
    }
  }

  enum UnitMatch {
    SAME_UNIT,
    SAME_FLOOR,
    SAME_BUILDING,
    DIFFERENT_UNIT
  }

  enum MatchScope {
    SELF,
    SAME_UNIT,
    SAME_FLOOR,
    SAME_BUILDING
  }

  public record SiteHistory(
      long targetId,
      String buildingAddress,
      String targetUnitLabel,
      Summary summary,
      UnitSummary unitSummary,
      PreviousBusiness previousBusiness,
      List<TimelineItem> timeline,
      int totalTimelineCount) {}

  public record Summary(
      int totalCount,
      int activeCount,
      int closedCount,
      int recent5yClosedCount,
      Long medianDurationDays,
      Long avgDurationDays,
      int excludedNoiseCount) {}

  public record UnitSummary(
      String unitLabel,
      int totalCount,
      int activeCount,
      int closedCount,
      int recent5yClosedCount,
      Long medianDurationDays) {}

  public record PreviousBusiness(
      long id,
      String name,
      String categoryId,
      String categoryName,
      String subCategoryId,
      String subCategoryName,
      String businessType,
      LocalDate permittedAt,
      LocalDate closedAt,
      Long durationDays,
      String unitLabel,
      String matchScope,
      boolean possibleTransfer) {}

  public record TimelineItem(
      long id,
      String name,
      String categoryId,
      String categoryName,
      String subCategoryId,
      String subCategoryName,
      String businessType,
      LocalDate permittedAt,
      LocalDate closedAt,
      Long durationDays,
      String unitLabel,
      String matchScope,
      boolean current) {}
}
