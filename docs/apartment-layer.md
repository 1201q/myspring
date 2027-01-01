# 아파트 단지 레이어

전국 아파트 단지 위치·세대수·동수·최고층수·사용승인일을 지도 오버레이로 표시하고, 재생 타임슬라이더(`?m=YYYY-MM`)의 기준 월에 맞춰 준공 시점별 등장과 연식 색상을 실시간 반영하는 레이어입니다.

> **해석 주의**: 2026-08-31 기준 **현존 공시대상 공동주택**의 `사용승인일`을 기준으로 타임슬라이더에 연동합니다. 과거에 존재했으나 재건축·재개발 등으로 철거(멸실)된 아파트 단지는 포함되지 않습니다.

---

## 1. 원천 데이터 및 다운로드 방법

총 3종의 무료 공공데이터를 결합합니다.

| 역할 | 데이터명 | 제공기관 | 갱신 주기 | 다운로드 경로 및 방법 |
| --- | --- | --- | --- | --- |
| **단지 마스터 (A)** | 한국부동산원_공동주택 단지 식별정보_기본정보 | 한국부동산원 | 연 1회 (매년 9월경) | [공공데이터포털 15106861](https://www.data.go.kr/data/15106861/fileData.do) — 로그인 없이 CSV 직접 다운로드 |
| **건물 좌표·층수 (B)** | 국토교통부_GIS건물통합정보 (`dsId=18`) | 국토교통부 (브이월드) | 전체 월간 / 변동 일간 | [브이월드 공간정보 다운로드](https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=18) — 로그인 후 16개 시도 `SHP` `전체데이터` ZIP 다운로드 |
| **좌표 보완 (C)** | 한국승강기안전공단_승강기 설치 건물 좌표 목록 | 한국승강기안전공단 | 수시 | [공공데이터포털 15156424](https://www.data.go.kr/data/15156424/fileData.do) — 로그인 없이 CSV 직접 다운로드 |

### 원천 파일 배치 경로 (`data/`는 `.gitignore` 대상)

```text
data/apartments/raw/
├── reb-complex-basic-20260831.csv          # 부동산원 CSV (cp949)
├── elevator-building-coords-20251212.csv   # 승강기안전공단 CSV (utf-8-sig)
└── vworld/
    ├── AL_D010_11_20261209.zip             # 서울특별시 (11)
    ├── AL_D010_12_20261209.zip             # 전남광주통합특별시 (12)
    ├── AL_D010_26_20261209.zip             # 부산광역시 (26)
    ├── AL_D010_27_20261209.zip             # 대구광역시 (27)
    ├── AL_D010_28_20261209.zip             # 인천광역시 (28)
    ├── AL_D010_30_20261209.zip             # 대전광역시 (30)
    ├── AL_D010_31_20261209.zip             # 울산광역시 (31)
    ├── AL_D010_36_20261209.zip             # 세종특별자치시 (36)
    ├── AL_D010_41_20261209.zip             # 경기도 (41)
    ├── AL_D010_43_20261209.zip             # 충청북도 (43)
    ├── AL_D010_44_20261209.zip             # 충청남도 (44)
    ├── AL_D010_47_20261209.zip             # 경상북도 (47)
    ├── AL_D010_48_20261209.zip             # 경상남도 (48)
    ├── AL_D010_50_20261209.zip             # 제주특별자치도 (50)
    ├── AL_D010_51_20261209.zip             # 강원특별자치도 (51)
    └── AL_D010_52_20261209.zip             # 전북특별자치도 (52)
```

---

## 2. 데이터 갱신 (재생성) 절차

1. 위 3종 원천 파일을 최신 버전으로 내려받아 `data/apartments/raw/`에 배치합니다.
   - 날짜가 바뀐 경우 [scripts/build-apartments.py](../scripts/build-apartments.py) 상단의 `REB_CSV`, `ELEV_CSV`, `AL_D010_{code}_YYYYMMDD.zip` 파일명 및 `source_meta` 기준일을 갱신합니다.
2. 저장소 루트에서 빌드 스크립트를 실행합니다 (`pyshp`는 `data/sgis-python-dependencies/` 사용, `EPSG:5186 → WGS84` 좌표 변환은 스크립트 내장 순수 Python 수식 사용):
   ```powershell
   python scripts/build-apartments.py
   ```
3. 생성된 `frontend/public/data/apartments/source.json`에서 시도별 매칭률과 총 건수를 확인합니다.
4. 프로덕션(R2) 배포 시 정적 데이터 동기화 스크립트(`scripts/sync-data-to-r2.mjs`)로 `frontend/public/data/apartments/`를 업로드합니다.

---

## 3. 결합 규칙 및 좌표 변환

- **대상 필터**: 부동산원 CSV에서 `단지종류 == "1"`(아파트)이면서 `세대수 > 0`, `사용승인일`이 유효한 단지(2026-08-31 기준 전국 46,385단지). *(연립 `2`·다세대 `3`은 지도 혼잡 방지를 위해 오버레이에서 제외)*
- **좌표 매칭 우선순위**:
  1. **브이월드 PNU 19자리 일치** (`A2` == `필지고유번호`, 공동주택 `A8 == "02000"` 우선 → 기타 용도 폴백)
  2. **브이월드 정규화 지번 일치** (`A4`+`A5`, 일반구 `수원시 장안구` → `수원장안구` 정규화 포함)
  3. **브이월드 PNU 앞 15자리 일치** (동일 본번 공동주택 `02000` 건물군 면적 가중 중심점)
  4. **승강기안전공단 도로명주소 일치** (`시도 + 시군구 + 도로명 + 건물번호` → 신도시 등 지적 미동기화 필지 보완)
- **좌표계 변환**: 브이월드 `EPSG:5186` (GRS80 중부원점) → `EPSG:4326` (WGS84, 소수점 6자리 반올림).
- **2026-12-09 기준 빌드 결과**: 전국 **42,243 / 46,385단지 (91.07%)** 매칭 (`vworld 25,843` + `elevator 16,400`), 전국 개요(`>=500세대`) **8,481단지**.

---

## 4. 산출물 스키마 (`frontend/public/data/apartments/`)

- `{regionId}.geojson`: 16개 시도별 전체 매칭 아파트 `FeatureCollection<Point>`
- `overview.geojson`: 전국 보기용 500세대 이상 대단지 `FeatureCollection<Point>`
- `source.json`: 원천 기준일, 시도별 매칭 건수·비율·바이트 크기 메타데이터

### Feature `properties` 키

| 키 | 타입 | 설명 |
| --- | --- | --- |
| `id` | `string` | 한국부동산원 단지고유번호 |
| `n` | `string` | 단지명 (`도로명주소` → `건축물대장` → `공시가격` 순 우선 선택) |
| `u` | `number` | 총 세대수 |
| `d` | `number` | 동수 |
| `ym` | `number` | 사용승인월 정수 (`YYYYMM`, 예: `201908` — MapLibre GPU 필터·연식 계산용) |
| `dt` | `string` | 사용승인일 (`YYYY-MM-DD`) |
| `a` | `string` | 대표 주소 (도로명주소 우선, 미기재 시 지번주소) |
| `f` | `number?` | 최고 지상층수 (브이월드 `A26` 매칭 시 포함) |

---

## 5. 프론트엔드 연동 위치

- **레이어 정의**: [frontend/src/ui/layers.ts](../frontend/src/ui/layers.ts) (`key: "apartments"`, `group: "overlay"`, `legend: 8`)
- **지연 로드 등록**: [frontend/src/app/App.tsx](../frontend/src/app/App.tsx) (`OptionalOverlay`, 독립 청크 분리)
- **오버레이 구현**: [frontend/src/features/apartments/ApartmentOverlay.tsx](../frontend/src/features/apartments/ApartmentOverlay.tsx)
  - `playbackMonth` 변경 시 `ym <= refYm` 필터 및 연식 구간(5년 이내 / 5–15년 / 15–30년 / 30년+) 색상을 MapLibre 표현식으로 즉시 갱신
  - 메뉴 슬롯: 세대수 규모 필터(`전체` / `100+` / `300+` / `1,000+`), 타임슬라이더 연동 토글, 단지명 라벨 토글
  - 검증 테스트: [layers.test.mjs](../frontend/src/ui/layers.test.mjs), [optionalOverlays.test.mjs](../frontend/src/app/optionalOverlays.test.mjs)
