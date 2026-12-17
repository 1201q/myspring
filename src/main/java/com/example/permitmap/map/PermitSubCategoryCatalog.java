package com.example.permitmap.map;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.json.JsonMapper;

/** Canonical mapping from raw LOCALDATA business_type (업태구분명) to stable sub-categories. */
public final class PermitSubCategoryCatalog {
  public static final List<SubCategory> SUB_CATEGORIES;
  public static final List<LeafCategory> LEAF_CATEGORIES;

  private static final Map<String, String> CATEGORY_NAMES;
  private static final Map<String, List<SubCategory>> BY_PARENT;
  private static final Map<String, Map<String, LeafCategory>> EXACT_LOOKUP;
  private static final Map<String, LeafCategory> FALLBACK_LOOKUP;
  private static final Map<String, LeafCategory> LEAF_BY_ID;

  /**
   * Leading convenience-store brand prefixes in rest_cafes (휴게음식점).
   * Prevents ~18.7% of major CVS franchise stores registered as 기타 휴게음식점 / 일반조리판매 / 커피숍
   * from leaking out of the 편의점 sub-category, while avoiding English word false positives (e.g. CUP/CUBE).
   */
  private static final Pattern CVS_BRAND_PREFIX =
      Pattern.compile(
          "^(?:GS\\s*25|지에스\\s*25|(?:CU|씨유)(?=[\\s(\\[\\-]|$|[^\\x00-\\x7F])|세븐\\s*일레븐|7-?ELEVEN|이마트\\s*24|emart\\s*24|미니스[톱탑]|MINISTOP|스토리웨이|STORYWAY|씨스페이스|C-?SPACE|바이더웨이|BUY\\s*THE\\s*WAY|위드미|WITH\\s*ME)",
          Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

  static {
    try (var stream = new ClassPathResource("map-subcategories.json").getInputStream()) {
      var root = JsonMapper.builder().build().readTree(stream);
      var parentIds = new HashSet<String>();
      var catNames = new LinkedHashMap<String, String>();
      for (var category : MapQueryService.CATEGORIES) {
        parentIds.add(category.id());
        catNames.put(category.id(), category.name());
      }

      var subs = new ArrayList<SubCategory>();
      var byParent = new LinkedHashMap<String, List<SubCategory>>();
      var seenSubIds = new HashSet<String>();
      for (var entry : root.path("subCategories")) {
        String id = entry.path("id").asString();
        String parentId = entry.path("parentId").asString();
        String name = entry.path("name").asString();
        boolean fallback = entry.path("fallback").asBoolean(false);
        if (!id.matches("[a-z0-9_]+")
            || !parentIds.contains(parentId)
            || name.isBlank()
            || !seenSubIds.add(id)) {
          throw new IllegalStateException("Invalid sub-category entry: " + id);
        }
        var businessTypes = new ArrayList<String>();
        for (var bt : entry.path("businessTypes")) {
          String text = bt.asString().strip();
          if (!text.isEmpty()) businessTypes.add(text);
        }
        var sub = new SubCategory(id, parentId, name, List.copyOf(businessTypes), fallback);
        subs.add(sub);
        byParent.computeIfAbsent(parentId, ignored -> new ArrayList<>()).add(sub);
      }

      var leaves = new ArrayList<LeafCategory>();
      var exact = new HashMap<String, Map<String, LeafCategory>>();
      var fallbacks = new HashMap<String, LeafCategory>();
      var leafById = new LinkedHashMap<String, LeafCategory>();

      for (var category : MapQueryService.CATEGORIES) {
        var children = byParent.get(category.id());
        if (children == null || children.isEmpty()) {
          var leaf =
              new LeafCategory(leaves.size(), category.id(), category.name(), category.id(), null);
          leaves.add(leaf);
          fallbacks.put(category.id(), leaf);
          leafById.put(leaf.id(), leaf);
          continue;
        }
        var typeMap = new HashMap<String, LeafCategory>();
        LeafCategory fallbackLeaf = null;
        for (var child : children) {
          var leaf =
              new LeafCategory(
                  leaves.size(), child.id(), child.name(), category.id(), category.id());
          leaves.add(leaf);
          leafById.put(leaf.id(), leaf);
          if (child.fallback()) {
            if (fallbackLeaf != null) {
              throw new IllegalStateException("Duplicate fallback sub-category for " + category.id());
            }
            fallbackLeaf = leaf;
          }
          for (var bt : child.businessTypes()) {
            if (typeMap.put(bt, leaf) != null) {
              throw new IllegalStateException(
                  "Duplicate business_type mapping: " + category.id() + "/" + bt);
            }
          }
        }
        if (fallbackLeaf == null) {
          throw new IllegalStateException("Missing fallback sub-category for " + category.id());
        }
        exact.put(category.id(), Map.copyOf(typeMap));
        fallbacks.put(category.id(), fallbackLeaf);
      }

      if (leaves.size() > 256) {
        throw new IllegalStateException("Leaf categories exceed 1-byte playback limit");
      }
      SUB_CATEGORIES = List.copyOf(subs);
      LEAF_CATEGORIES = List.copyOf(leaves);
      CATEGORY_NAMES = Collections.unmodifiableMap(catNames);
      var immutableByParent = new LinkedHashMap<String, List<SubCategory>>();
      byParent.forEach((k, v) -> immutableByParent.put(k, List.copyOf(v)));
      BY_PARENT = Collections.unmodifiableMap(immutableByParent);
      EXACT_LOOKUP = Map.copyOf(exact);
      FALLBACK_LOOKUP = Map.copyOf(fallbacks);
      LEAF_BY_ID = Collections.unmodifiableMap(leafById);
    } catch (IOException error) {
      throw new UncheckedIOException(error);
    }
  }

  private PermitSubCategoryCatalog() {}

  public static String categoryName(String categoryId) {
    return categoryId == null ? null : CATEGORY_NAMES.get(categoryId);
  }

  public static boolean isConvenienceStoreBrand(String businessName) {
    if (businessName == null || businessName.isBlank()) return false;
    return CVS_BRAND_PREFIX.matcher(businessName.strip()).find();
  }

  public static Resolution resolve(
      String categoryId, String rawBusinessType, String businessName) {
    if (categoryId == null) return null;
    var fallback = FALLBACK_LOOKUP.get(categoryId);
    if (fallback == null) return null;

    var exact = EXACT_LOOKUP.get(categoryId);
    LeafCategory base =
        (exact == null || rawBusinessType == null || rawBusinessType.isBlank())
            ? fallback
            : exact.getOrDefault(rawBusinessType.strip(), fallback);

    if ("rest_cafes".equals(categoryId) && isConvenienceStoreBrand(businessName)) {
      var cvsLeaf = LEAF_BY_ID.get("rest_cafes_convenience");
      if (cvsLeaf != null) {
        boolean reclassified = !cvsLeaf.id().equals(base.id());
        return new Resolution(cvsLeaf, reclassified);
      }
    }
    return new Resolution(base, false);
  }

  public static LeafCategory resolveLeaf(String categoryId, String rawBusinessType) {
    var resolution = resolve(categoryId, rawBusinessType, null);
    return resolution == null ? null : resolution.leaf();
  }

  public static LeafCategory resolveLeaf(
      String categoryId, String rawBusinessType, String businessName) {
    var resolution = resolve(categoryId, rawBusinessType, businessName);
    return resolution == null ? null : resolution.leaf();
  }

  public static List<SubCategory> subCategoriesFor(String parentId) {
    return BY_PARENT.getOrDefault(parentId, List.of());
  }

  public static LeafCategory leafById(String id) {
    return LEAF_BY_ID.get(id);
  }

  public record Resolution(LeafCategory leaf, boolean brandReclassified) {}

  public record SubCategory(
      String id, String parentId, String name, List<String> businessTypes, boolean fallback) {}

  /** One mutually exclusive leaf in the category/sub-category tree. */
  public record LeafCategory(
      int code, String id, String name, String categoryId, String parentId) {}
}
