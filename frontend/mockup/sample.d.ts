declare module "virtual:sample" {
  export const index: import("../src/data/placeSearch").RawPlaceSearchIndex;
  export const geometry: Record<
    string,
    {
      boundaries: import("../src/features/dong/dongStatistics").DongBoundaries;
      sigunguData: import("../src/data/sigungu").SigunguBoundaries;
    }
  >;
}
