// 역별 승하차 자료 파일(권역별). 공개본은 public/data/subway/, .local.json은 개발 서버에서만 읽습니다.
export const publicFiles: Record<string, string[] | undefined> = {
  seoul: ["seoul-ridership.json"],
  busan: ["busan-ridership.json", "busan-gimhae-ridership.json"],
  daegu: ["daegu-ridership.json"],
  daejeon: ["daejeon-ridership.json"],
  gwangju: ["gwangju-ridership.json"],
};
export const localFiles: Record<string, string | undefined> = {
  busan: "donghae-ridership.local.json",
  daegu: "daegyeong-ridership.local.json",
  seoul: "seoul-ridership.local.json",
};

/** 이 권역에 역별 승하차 자료가 있는지. 없으면 지하철 탭에 보기 전환을 두지 않습니다. */
export const hasRidership = (region: string) => !!publicFiles[region];
