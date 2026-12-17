package com.example.permitmap.map;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Grid-indexed point-in-polygon locator matching frontend/src/lib/geo.ts (createPolygonLocator).
 * Supports Polygon and MultiPolygon with holes, border inclusion, and deterministic dong-code order.
 */
public final class DongPolygonLocator {
  private final String regionId;
  private final String boundaryVersion;
  private final List<DongFeature> dongs;
  private final Map<Long, List<PolyEntry>> grid;

  private DongPolygonLocator(
      String regionId,
      String boundaryVersion,
      List<DongFeature> dongs,
      Map<Long, List<PolyEntry>> grid) {
    this.regionId = regionId;
    this.boundaryVersion = boundaryVersion;
    this.dongs = List.copyOf(dongs);
    this.grid = grid;
  }

  public static DongPolygonLocator load(String regionId, Path geojsonPath) throws IOException {
    var root = JsonMapper.builder().build().readTree(geojsonPath.toFile());
    var features = root.path("features");
    if (!features.isArray() || features.isEmpty()) {
      throw new IllegalArgumentException("Empty dong boundaries: " + geojsonPath);
    }
    var dongs = new ArrayList<DongFeature>(features.size());
    var grid = new HashMap<Long, List<PolyEntry>>();
    String boundaryVersion = "";

    for (int index = 0; index < features.size(); index++) {
      var feature = features.get(index);
      var props = feature.path("properties");
      String code = props.path("code").asString();
      String name = props.path("name").asString();
      String fullName = props.path("fullName").asString();
      String version = props.path("boundaryVersion").asString("");
      if (boundaryVersion.isEmpty()) boundaryVersion = version;
      dongs.add(new DongFeature(index, code, name, fullName));

      var geometry = feature.path("geometry");
      String type = geometry.path("type").asString();
      var coords = geometry.path("coordinates");
      if ("Polygon".equals(type)) {
        indexPolygon(index, coords, grid);
      } else if ("MultiPolygon".equals(type)) {
        for (var poly : coords) indexPolygon(index, poly, grid);
      } else {
        throw new IllegalArgumentException("Unsupported geometry type: " + type);
      }
    }
    return new DongPolygonLocator(regionId, boundaryVersion, dongs, grid);
  }

  private static void indexPolygon(
      int index, JsonNode polygonNode, Map<Long, List<PolyEntry>> grid) {
    int ringCount = polygonNode.size();
    if (ringCount == 0) return;
    double[][] xs = new double[ringCount][];
    double[][] ys = new double[ringCount][];
    for (int r = 0; r < ringCount; r++) {
      var ring = polygonNode.get(r);
      int n = ring.size();
      xs[r] = new double[n];
      ys[r] = new double[n];
      for (int i = 0; i < n; i++) {
        var pt = ring.get(i);
        xs[r][i] = pt.get(0).asDouble();
        ys[r][i] = pt.get(1).asDouble();
      }
    }
    double west = Double.POSITIVE_INFINITY;
    double south = Double.POSITIVE_INFINITY;
    double east = Double.NEGATIVE_INFINITY;
    double north = Double.NEGATIVE_INFINITY;
    for (int i = 0; i < xs[0].length; i++) {
      double x = xs[0][i], y = ys[0][i];
      if (x < west) west = x;
      if (x > east) east = x;
      if (y < south) south = y;
      if (y > north) north = y;
    }
    var entry = new PolyEntry(index, west, south, east, north, xs, ys);
    int minCx = cell(west), maxCx = cell(east), minCy = cell(south), maxCy = cell(north);
    for (int cx = minCx; cx <= maxCx; cx++) {
      for (int cy = minCy; cy <= maxCy; cy++) {
        grid.computeIfAbsent(cellKey(cx, cy), ignored -> new ArrayList<>()).add(entry);
      }
    }
  }

  private static int cell(double value) {
    return (int) Math.floor(value * 50.0);
  }

  private static long cellKey(int cx, int cy) {
    return (((long) cx) << 32) | (cy & 0xffffffffL);
  }

  /** Returns 0=outside, 1=inside, 2=on edge. Matches frontend/src/lib/geo.ts ringState. */
  static int ringState(double x, double y, double[] rx, double[] ry) {
    boolean inside = false;
    int n = rx.length;
    for (int i = 0, j = n - 1; i < n; j = i++) {
      double ax = rx[j], ay = ry[j];
      double bx = rx[i], by = ry[i];
      double cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
      if (Math.abs(cross) < 1e-12
          && x >= Math.min(ax, bx)
          && x <= Math.max(ax, bx)
          && y >= Math.min(ay, by)
          && y <= Math.max(ay, by)) {
        return 2;
      }
      if ((ay > y) != (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
        inside = !inside;
      }
    }
    return inside ? 1 : 0;
  }

  public int locate(double longitude, double latitude) {
    if (!Double.isFinite(longitude) || !Double.isFinite(latitude)) return -1;
    var candidates = grid.get(cellKey(cell(longitude), cell(latitude)));
    if (candidates == null) return -1;
    for (var entry : candidates) {
      if (longitude < entry.west
          || longitude > entry.east
          || latitude < entry.south
          || latitude > entry.north) {
        continue;
      }
      if (ringState(longitude, latitude, entry.xs[0], entry.ys[0]) == 0) continue;
      boolean inHole = false;
      for (int r = 1; r < entry.xs.length; r++) {
        if (ringState(longitude, latitude, entry.xs[r], entry.ys[r]) == 1) {
          inHole = true;
          break;
        }
      }
      if (!inHole) return entry.index;
    }
    return -1;
  }

  public String regionId() {
    return regionId;
  }

  public String boundaryVersion() {
    return boundaryVersion;
  }

  public List<DongFeature> dongs() {
    return dongs;
  }

  public record DongFeature(int index, String code, String name, String fullName) {}

  private record PolyEntry(
      int index,
      double west,
      double south,
      double east,
      double north,
      double[][] xs,
      double[][] ys) {}
}
