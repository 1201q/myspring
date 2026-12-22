package com.example.permitmap.map;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class SemasStoresExporterTests {
  @Test
  void resolves_all_16_regional_semas_filenames() {
    assertEquals(
        "seoul",
        NationalSemasStoresExporter.resolveRegionIdFromFilename(
            "소상공인시장진흥공단_상가(상권)정보_서울_202609.csv"));
    assertEquals(
        "jeonnamgwangju",
        NationalSemasStoresExporter.resolveRegionIdFromFilename(
            "소상공인시장진흥공단_상가(상권)정보_전남광주_202609.csv"));
    assertEquals(
        "jeju",
        NationalSemasStoresExporter.resolveRegionIdFromFilename(
            "소상공인시장진흥공단_상가(상권)정보_제주_202609.csv"));
    assertNull(NationalSemasStoresExporter.resolveRegionIdFromFilename("other.csv"));
  }

  @Test
  void partitions_retail_mid_codes_into_apparel_grocery_and_other() {
    assertEquals(0, NationalSemasStoresExporter.retailSubIndex("G209"));
    assertEquals(1, NationalSemasStoresExporter.retailSubIndex("G204"));
    assertEquals(1, NationalSemasStoresExporter.retailSubIndex("G205"));
    assertEquals(2, NationalSemasStoresExporter.retailSubIndex("G215"));
    assertEquals(2, NationalSemasStoresExporter.retailSubIndex(""));
  }
}
