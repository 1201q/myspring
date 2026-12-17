package com.example.permitmap.map;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Pure accumulator for dong × leaf-category permit ledger metrics:
 * - Current estimated active stock (raw_status_name == '영업/정상' and no close date, excluding explicit temporary tags)
 * - Trailing 12-month opens & closes (excluding same-day cancels and 1–45d temporary permits)
 * - Right-censored 1/3/5-year survival cohorts over a rolling 5-year entry window (normal permits only)
 * - Active store tenure sum & count (months, for exact weighted average tenure)
 * - Trailing 12-month temporary/short-term permit count (temp12m, reported transparently)
 */
public final class PermitMetricsAccumulator {
  public static final int WINDOW_MONTHS = 12;
  public static final int COHORT_WINDOW_YEARS = 5;
  /**
   * Compact tuple length:
   * [active, open12m, close12m, c1, s1, c3, s3, c5, s5, tenureSumMonths, tenureCount, temp12m]
   */
  public static final int TUPLE_SIZE = 12;

  private final LocalDate asOf;
  private final LocalDate trailingStart;
  private final LocalDate c1End, c1Start;
  private final LocalDate c3End, c3Start;
  private final LocalDate c5End, c5Start;
  private final int dongCount;
  private final int leafCount;
  // Indexed by ((dongSlot * leafCount + leafCode) * TUPLE_SIZE + field); dongSlot == dongCount is unassigned.
  private final long[] cells;

  private long scannedRows;
  private long assignedRows;
  private long unassignedRows;
  private long closedDateUnknownRows;
  private long pre1990ActiveRows;
  private long sameDayCancelRows;
  private long temporaryRows;
  private long brandReclassifiedRows;

  public PermitMetricsAccumulator(LocalDate asOf, int dongCount, int leafCount) {
    this.asOf = Objects.requireNonNull(asOf);
    this.trailingStart = asOf.minusMonths(WINDOW_MONTHS);
    this.c1End = asOf.minusYears(1);
    this.c1Start = c1End.minusYears(COHORT_WINDOW_YEARS);
    this.c3End = asOf.minusYears(3);
    this.c3Start = c3End.minusYears(COHORT_WINDOW_YEARS);
    this.c5End = asOf.minusYears(5);
    this.c5Start = c5End.minusYears(COHORT_WINDOW_YEARS);
    this.dongCount = dongCount;
    this.leafCount = leafCount;
    this.cells = new long[(dongCount + 1) * leafCount * TUPLE_SIZE];
  }

  public void record(
      int dongIndex,
      int leafCode,
      LocalDate permittedOn,
      LocalDate closedOn,
      String rawStatusName) {
    record(dongIndex, leafCode, permittedOn, closedOn, rawStatusName, null, false);
  }

  public void record(
      int dongIndex,
      int leafCode,
      LocalDate permittedOn,
      LocalDate closedOn,
      String rawStatusName,
      String businessName,
      boolean brandReclassified) {
    if (leafCode < 0 || leafCode >= leafCount) return;
    scannedRows++;
    if (brandReclassified) brandReclassifiedRows++;
    int slot = dongIndex >= 0 && dongIndex < dongCount ? dongIndex : dongCount;
    if (slot == dongCount) unassignedRows++;
    else assignedRows++;

    var lifecycle = PermitLifecycleClassifier.classify(businessName, permittedOn, closedOn);
    int base = (slot * leafCount + leafCode) * TUPLE_SIZE;

    if (lifecycle == PermitLifecycleClassifier.LifecycleClass.SAME_DAY_CANCEL) {
      sameDayCancelRows++;
      return;
    }
    if (lifecycle == PermitLifecycleClassifier.LifecycleClass.TEMPORARY) {
      temporaryRows++;
      boolean recentOpen =
          permittedOn != null && permittedOn.isAfter(trailingStart) && !permittedOn.isAfter(asOf);
      boolean recentClose =
          closedOn != null && closedOn.isAfter(trailingStart) && !closedOn.isAfter(asOf);
      if (recentOpen || recentClose) {
        cells[base + 11]++;
      }
      return;
    }

    boolean statusClosed = rawStatusName != null && rawStatusName.contains("폐업");
    boolean closedDateUnknown = statusClosed && closedOn == null;
    if (closedDateUnknown) closedDateUnknownRows++;

    // Active if explicitly 영업/정상 (or non-closed status) with no close date on/before asOf.
    boolean active =
        !statusClosed
            && (rawStatusName == null || rawStatusName.isBlank() || "영업/정상".equals(rawStatusName))
            && (closedOn == null || closedOn.isAfter(asOf));

    if (active) {
      cells[base]++;
      if (permittedOn != null && !permittedOn.isAfter(asOf)) {
        if (permittedOn.getYear() < 1990) pre1990ActiveRows++;
        long months = Math.max(0L, ChronoUnit.MONTHS.between(permittedOn, asOf));
        cells[base + 9] += months;
        cells[base + 10]++;
      }
    }

    if (permittedOn != null && permittedOn.isAfter(trailingStart) && !permittedOn.isAfter(asOf)) {
      cells[base + 1]++;
    }
    if (closedOn != null && closedOn.isAfter(trailingStart) && !closedOn.isAfter(asOf)) {
      cells[base + 2]++;
    }

    // Cohort survival excludes missing permit date and closed records with unknown close date.
    if (permittedOn != null && !closedDateUnknown) {
      if (permittedOn.isAfter(c1Start) && !permittedOn.isAfter(c1End)) {
        cells[base + 3]++;
        if (closedOn == null || !closedOn.isBefore(permittedOn.plusYears(1))) cells[base + 4]++;
      }
      if (permittedOn.isAfter(c3Start) && !permittedOn.isAfter(c3End)) {
        cells[base + 5]++;
        if (closedOn == null || !closedOn.isBefore(permittedOn.plusYears(3))) cells[base + 6]++;
      }
      if (permittedOn.isAfter(c5Start) && !permittedOn.isAfter(c5End)) {
        cells[base + 7]++;
        if (closedOn == null || !closedOn.isBefore(permittedOn.plusYears(5))) cells[base + 8]++;
      }
    }
  }

  public void mergeFrom(PermitMetricsAccumulator other) {
    if (other.cells.length != this.cells.length) {
      throw new IllegalArgumentException("Incompatible accumulator dimensions");
    }
    for (int i = 0; i < cells.length; i++) cells[i] += other.cells[i];
    scannedRows += other.scannedRows;
    assignedRows += other.assignedRows;
    unassignedRows += other.unassignedRows;
    closedDateUnknownRows += other.closedDateUnknownRows;
    pre1990ActiveRows += other.pre1990ActiveRows;
    sameDayCancelRows += other.sameDayCancelRows;
    temporaryRows += other.temporaryRows;
    brandReclassifiedRows += other.brandReclassifiedRows;
  }

  public long[] tuple(int dongSlot, int leafCode) {
    int base = (dongSlot * leafCount + leafCode) * TUPLE_SIZE;
    return Arrays.copyOfRange(cells, base, base + TUPLE_SIZE);
  }

  public boolean hasAnyValue(int dongSlot, int leafCode) {
    int base = (dongSlot * leafCount + leafCode) * TUPLE_SIZE;
    for (int i = 0; i < TUPLE_SIZE; i++) {
      if (cells[base + i] != 0) return true;
    }
    return false;
  }

  public long totalActive() {
    long sum = 0;
    for (int slot = 0; slot <= dongCount; slot++) {
      for (int leaf = 0; leaf < leafCount; leaf++) {
        sum += cells[(slot * leafCount + leaf) * TUPLE_SIZE];
      }
    }
    return sum;
  }

  public LocalDate asOf() {
    return asOf;
  }

  public int dongCount() {
    return dongCount;
  }

  public int leafCount() {
    return leafCount;
  }

  public Audit audit() {
    return new Audit(
        scannedRows,
        assignedRows,
        unassignedRows,
        closedDateUnknownRows,
        pre1990ActiveRows,
        sameDayCancelRows,
        temporaryRows,
        brandReclassifiedRows);
  }

  public record Audit(
      long scannedRows,
      long assignedRows,
      long unassignedRows,
      long closedDateUnknownRows,
      long pre1990ActiveRows,
      long sameDayCancelRows,
      long temporaryRows,
      long brandReclassifiedRows) {}
}
