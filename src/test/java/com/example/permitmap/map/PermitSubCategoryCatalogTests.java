package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class PermitSubCategoryCatalogTests {
  @Test
  void resolves_known_food_business_types_and_falls_back_cleanly() {
    assertEquals(17, PermitSubCategoryCatalog.SUB_CATEGORIES.size());
    assertEquals(30, PermitSubCategoryCatalog.LEAF_CATEGORIES.size());
    for (int i = 0; i < PermitSubCategoryCatalog.LEAF_CATEGORIES.size(); i++) {
      assertEquals(i, PermitSubCategoryCatalog.LEAF_CATEGORIES.get(i).code());
    }

    assertEquals(
        "general_restaurants_korean",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", " 한식 ").id());
    assertEquals(
        "general_restaurants_chicken_hof",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", "호프/통닭").id());
    assertEquals(
        "general_restaurants_pub",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", "감성주점").id());
    assertEquals(
        "general_restaurants_fastfood",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", "패스트푸드").id());
    assertEquals(
        "general_restaurants_western",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", "경양식").id());
    assertEquals(
        "rest_cafes_dessert",
        PermitSubCategoryCatalog.resolveLeaf("rest_cafes", "아이스크림").id());
    assertEquals(
        "rest_cafes_fastfood",
        PermitSubCategoryCatalog.resolveLeaf("rest_cafes", "패스트푸드").id());
    assertEquals(
        "general_restaurants_snack",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", "분식").id());
    assertEquals(
        "general_restaurants_other",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", "미등록신규업태").id());
    assertEquals(
        "general_restaurants_other",
        PermitSubCategoryCatalog.resolveLeaf("general_restaurants", null).id());

    assertEquals(
        "rest_cafes_coffee",
        PermitSubCategoryCatalog.resolveLeaf("rest_cafes", "커피숍").id());
    assertEquals(
        "rest_cafes_convenience",
        PermitSubCategoryCatalog.resolveLeaf("rest_cafes", "편의점").id());
    assertEquals(
        "rest_cafes_other",
        PermitSubCategoryCatalog.resolveLeaf("rest_cafes", "").id());

    // Non-food categories resolve directly to themselves with parentId == null
    var pharmacy = PermitSubCategoryCatalog.resolveLeaf("pharmacies", "약국");
    assertNotNull(pharmacy);
    assertEquals("pharmacies", pharmacy.id());
    assertNull(pharmacy.parentId());

    // Convenience store brand reclassification in rest_cafes only
    var cuMis = PermitSubCategoryCatalog.resolve("rest_cafes", "기타 휴게음식점", "씨유 독립문역점");
    assertNotNull(cuMis);
    assertEquals("rest_cafes_convenience", cuMis.leaf().id());
    assertTrue(cuMis.brandReclassified());

    var gsMis = PermitSubCategoryCatalog.resolve("rest_cafes", "커피숍", "GS25 종로점");
    assertNotNull(gsMis);
    assertEquals("rest_cafes_convenience", gsMis.leaf().id());
    assertTrue(gsMis.brandReclassified());

    var alreadyCvs = PermitSubCategoryCatalog.resolve("rest_cafes", "편의점", "GS25 종로점");
    assertNotNull(alreadyCvs);
    assertEquals("rest_cafes_convenience", alreadyCvs.leaf().id());
    assertFalse(alreadyCvs.brandReclassified());

    // Must not misclassify English words starting with CU (e.g. CUP / CUBE)
    var cupCafe = PermitSubCategoryCatalog.resolve("rest_cafes", "커피숍", "CUBE COFFEE");
    assertNotNull(cupCafe);
    assertEquals("rest_cafes_coffee", cupCafe.leaf().id());
    assertFalse(cupCafe.brandReclassified());

    // Must not override general_restaurants
    var gen = PermitSubCategoryCatalog.resolve("general_restaurants", "한식", "CU식당");
    assertNotNull(gen);
    assertEquals("general_restaurants_korean", gen.leaf().id());
    assertFalse(gen.brandReclassified());

    assertNull(PermitSubCategoryCatalog.resolveLeaf("unsupported", "한식"));
  }

  @Test
  void exposes_subcategories_endpoint_without_affecting_categories_endpoint() throws Exception {
    var jdbc = Mockito.mock(JdbcTemplate.class);
    var mvc = MockMvcBuilders.standaloneSetup(new MapController(new MapQueryService(jdbc))).build();
    mvc.perform(get("/api/v1/map/categories"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(15));
    mvc.perform(get("/api/v1/map/subcategories"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(17))
        .andExpect(jsonPath("$[0].id").value("general_restaurants_korean"))
        .andExpect(jsonPath("$[0].parentId").value("general_restaurants"));
  }
}
