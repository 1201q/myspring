package com.example.permitmap.map;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Classifies permit lifecycle noise so short-term festival/popup booths and same-day clerical
 * cancellations do not distort dong-level turnover and 1/3/5-year survival rates.
 *
 * <ul>
 *   <li>{@link LifecycleClass#SAME_DAY_CANCEL}: closed on the exact same day as permitted (0 days).
 *   <li>{@link LifecycleClass#TEMPORARY}: explicit food-sanitation temporary tag ({@code 한시적} /
 *       {@code (한시)}) or closed within 1–45 days (Food Sanitation Act §42 temporary permits).
 *       Currently active permits without an explicit tag are never classified as temporary.
 *   <li>{@link LifecycleClass#NORMAL}: standard ongoing or closed permit.
 * </ul>
 */
public final class PermitLifecycleClassifier {
  public static final long MAX_TEMPORARY_DAYS = 45L;

  private PermitLifecycleClassifier() {}

  public static LifecycleClass classify(String name, LocalDate permittedOn, LocalDate closedOn) {
    if (permittedOn != null && closedOn != null && !closedOn.isBefore(permittedOn)) {
      long days = ChronoUnit.DAYS.between(permittedOn, closedOn);
      if (days == 0L) return LifecycleClass.SAME_DAY_CANCEL;
      if (days <= MAX_TEMPORARY_DAYS) return LifecycleClass.TEMPORARY;
    }
    if (hasExplicitTemporaryKeyword(name)) {
      return LifecycleClass.TEMPORARY;
    }
    return LifecycleClass.NORMAL;
  }

  public static boolean hasExplicitTemporaryKeyword(String name) {
    if (name == null || name.isBlank()) return false;
    return name.contains("한시적") || name.contains("(한시)");
  }

  public enum LifecycleClass {
    NORMAL,
    TEMPORARY,
    SAME_DAY_CANCEL
  }
}
