// 역별 승하차 자료 파일(권역별). public/data/subway/에서 읽습니다.
export const publicFiles: Record<string, string[] | undefined> = {
  seoul: ["seoul-ridership.json"],
  busan: ["busan-ridership.json", "busan-gimhae-ridership.json", "donghae-ridership.json"],
  daegu: ["daegu-ridership.json", "daegyeong-ridership.json"],
  daejeon: ["daejeon-ridership.json"],
  gwangju: ["gwangju-ridership.json"],
};

/** 이 권역에 역별 승하차 자료가 있는지. 없으면 지하철 탭에 보기 전환을 두지 않습니다. */
export const hasRidership = (region: string) => !!publicFiles[region];
