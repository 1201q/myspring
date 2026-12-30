# J-2 지역 리포트 7.5단계 통합 검증 결과

- 기준 브랜치: `redesign` (기준 커밋 `216f4b14` + 7.5단계 수정 반영)
- 검증 일시: 2026-12-29
- 검증 범위: 8단계 기본 화면 전환·기존 리포트 삭제·운영 배포를 제외한 전 영역(실제 지도 탐색, 데이터 정합성, 목업·모바일 비교, 경합·성능·메모리·오류 복구, 6단계 운영 배포 준비 상태)
- 실행 환경: Windows / Node v24.22.1 / Vite dev 서버(`build/j2-preview/2026-12-09` 연결) / Headless Microsoft Edge(Playwright)

---

## 1. 실제 지도 화면 탐색 및 연동 검증

데스크톱(`1280×860`)과 모바일(`390×844`, 터치 에뮬레이션)에서 실제 지도·패널·바텀시트를 조작해 검증했다. 전 구간 콘솔 오류 0건, 페이지 미처리 예외 0건.

| 시나리오 | 검증 내용 | 결과 |
|---|---|---|
| 3단계 지역 이동 | 서울 → 종로구 → 가회동 클릭 이동, 헤더·경계·분포도·KPI(`239,557곳` → `10,230곳` → `317곳`)·URL 동기화 | 통과 |
| 일반구 3단계 뒤로가기 | 경기 → 수원시(`41110`) → 영통구(`41117`) → 영통3동(`4111758500`), 뒤로가기 3회 시 `영통3동 → 수원시 영통구 → 수원시 → 경기` 순서 확인 | 통과 |
| 교차 권역 이동 | 경기 리포트의 `지역 비교`에서 타 시도(`세종`) 선택 시 이전 리포트 숨김 후 `region=sejong` 전환 완료 | 통과 |
| 통합 검색 점프 | 상단 검색바에서 `가회동` 검색·선택 시 타 권역에서 `서울 종로구 가회동`으로 이동 및 J-2 리포트 동기화 | 통과 |
| 공유 URL · 한시 · 무효 링크 | `?region=seoul&area=11110&report=1111060000&temp=1&reportUI=j2`에서 `한시 점포 포함` 표시 유지. `?region=seoul&report=9999999999&reportUI=j2` 진입 시 무효 `report` 파라미터 제거 및 안내 표시 후 서울로 복구 | 통과 |
| 순위 보기 및 복귀 스크롤 | 데스크톱: 종로구 `업종 구성`(`scrollTop=2090`) → `목차 → 순위 보기` → `리포트로 돌아가기` 시 `scrollTop=2090` 복원. 패널 닫기/재열기(`2960 → 2960`) 복원 | 통과 |
| 역·상권 순위 포털 연동 | 지도 레이어에서 `지하철 노선`·`상가 임대료·공실률` 활성 후 `순위 보기` 진입 → `행정동 / 역 / 상권` 서브탭 전환·포털 렌더링(역 5,569자, 상권 8,958자) 및 J-2 복귀 확인 | 통과 |
| 모바일 바텀시트 · 브라우저 뒤로가기 | 종로구(`scrollTop=2216`) → `순위 보기` → 브라우저 `history.back()` 시 `scrollTop=2216`으로 J-2 복귀. 가회동 → `back()` 3회 시 `종로구 → 서울 → 바텀시트 닫힘` 확인 | 통과 |

---

## 2. 기존 리포트 대비 J-2 데이터 정합성 및 예외 지역 검증

전국 16권역 · 270개 시군구 피처 · 3,559개 행정동 총 **3,845개 스코프** 전수에 대해 `buildScopeReport`(기존)와 `buildReportModel` / `chapterData` / `contextData` / `build/j2-preview/2026-12-09` JSON을 자동 대조했다.

| 항목 | 검사 대상 | 결과 |
|---|---:|---|
| `buildReportModel` 준비 완료(`status === "ready"`) | 3,845 스코프 | 실패 0 |
| 기존 리포트 대비 스냅샷 일치(영업·개업·폐업·순증·인구·생존 분모·업력 분모) | 3,845 스코프 | 불일치 0 |
| 하위 지역 영업 합계 일치(일반구 이중 합산 방지 포함) 및 증감·보합 합 일치 | 하위 보유 전 스코프 | 불일치 0 |
| 6단계 JSON 자산 스키마·버전 검증(`validAsset`) 및 `benchmarks.json` 검증 | 3,846 파일 | 실패 0 |
| 동일 집단 5년 생존 곡선 단조 감소(`cohort[i] <= cohort[i-1]`) | 전 스코프 × 업종 | 위반 0 |
| 영업 업력 구간 합(`sum(operating.bins) <= active`) 및 `NaN`/`Infinity` 검사 | 전 스코프 × 업종 | 위반 0 |
| 인접 지역 그래프 대칭성(`A ∈ neighbors(B) ⇔ B ∈ neighbors(A)`) | 16권역 전수 | 비대칭 0 |
| `BoundaryHero` SVG 투영 경계박스 유효성(다중 폴리곤·섬 포함) | 3,559 행정동 | 오류 0 |
| 자바 백엔드 단위 테스트(`ReportHistoryExporterTests`, `PermitMetricsAccumulatorTests`) | Gradle test | 통과 |

### 예외 지역별 확인

- **세종 단일 범위(`sejong` / `36110`)**: 수정 전에는 `36110`(세종시) 화면에 자기 자신(`세종`)과 동일한 수치를 비교하는 `지역 비교` 섹션과 동일 높이의 연령 가로선이 노출되는 문제가 있었다. 수정 후 `peerCount <= 1`이면 `지역 비교` 챕터를 생략하고, `demographics`에서 `ageBase.codes.length <= target.codes.length`일 때 부모 가로선을 생략하도록 보완했다.
- **전남·광주 합성 코드(`12200`) 및 하위 구(`12210`~`12330`)**: `jeonnamgwangju`에서 직계 하위 23곳(광주 5구 합성 `12200` + 전남 22시군)으로 이중 합산 없이 집계되며, `12210`(광주 동구) 선택 시 상위 `광주 5구`(`12200`) 기준 5개 구 비교로 동작한다.
- **제주 다중 폴리곤·섬(`jeju`, `50110`, `5011033000` 우도면)**: 인접 지역 0곳을 오류 없이 처리하고(`확인된 인접 지역이 없습니다`), SVG 경계 투영 정상.
- **영업 0곳(`1278039000` 전남 강진군 옴천면) · 저표본 · 업종 필터 0곳(`pub` on 가회동)**: KPI `0곳 / 0곳 / —`, 대표 문구 개폐업 실수치 폴백, 가로 넘침 0건 확인.
- **SGIS 누락 109개 동 · 인구 500명 미만 4개 동**: 직주 비율에서 주민등록 인구로 대체하지 않고 유효 집합에서 제외하며, 밀도 지표도 기준 미만 시 순위에서 제외됨을 확인.

---

## 3. J-2 목업 대비 디자인 비교 및 모바일 검증

`frontend/mockup/report/index.html#compact` 및 `#levels`와 실제 구현(서울·종로구·가회동, 다크/라이트 테마, 데스크톱 312px / 모바일 390px)을 스크린샷으로 비교했다.

- **일치 확인 항목**:
  - 고정 헤더 좌표 불변(스크롤 `0 / 30 / 400px`에서 `headerTop=65`, `h2Top=93`, `navTop=122` 고정, `--fade` `1 → 0.73 → 0`, `--progress` 갱신).
  - 데스크톱 312px에서 모든 `<details>` 접힘 영역을 펼친 상태에서도 가로 넘침 0건(`scrollWidth === clientWidth === 302`, 옴천면·가회동 포함).
  - 모바일 390px 바텀시트 단일 헤더 확인(내부 `<header>` 0개, 닫기 버튼 1개, 가로 넘침 0건 `382 === 382`).
  - 다크·라이트 양 테마에서 본문·배지·차트 대비 및 가독성 정상.
- **목업 대비 발견 후 수정한 차이**:
  - `DistributionChart`: 전국 16권역·서울 25자치구 등 소수 비교(`points.length <= 40`)에서도 반지름이 `1.55px`, 투명도 `0.38`로 고정되어 점이 흐릿하던 문제를 성긴 점 규격(`r ≤ 2.5`, `opacity 0.55`, 열 간격 `6`)으로 보정했다.
  - `BoundaryHero`: 시도·시군구 단계에서 입체 폴리곤 내부에 직계 하위 경계선(서울 25자치구, 종로구 17행정동, 일반구 시 소속 구)을 그려 목업(`#levels`)과 정합성을 맞췄다.
- **의도적 차이(유지)**:
  - 상단 KPI 3칸은 목업의 `영업 점포 / 12개월 개업 / 12개월 폐업` 대신 제품 규격인 `영업 점포 / 1년 순증감 / 3년 생존율`을 사용한다.
  - `같은 주소` 섹션은 6단계 감사 결과(식별 부족 419,038건, 미확인 505,984건)에 따라 표본 검토 전까지 의도적으로 비노출 유지한다.

---

## 4. 로딩 경합, 성능, 메모리, 오류 복구 검증

### 최대 권역(경기도) 초기 진입 비교 (기존 vs J-2)

| 지표 | 기존 리포트 (`?region=gyeonggi`) | J-2 리포트 (`?region=gyeonggi&reportUI=j2`) | 비고 |
|---|---:|---:|---|
| `/data/*` 요청 수 | 17건 | 19건 (+2건) | `benchmarks.json`(29.7 KB) + `region-gyeonggi.json`(112.3 KB) |
| `/data/*` 전송량(비압축) | 3,007 KB | 3,146 KB (+139 KB) | 전국 16권역 동시 다운로드 없음, 강제 `full` 재생 로드 없음 |
| 초기 안정화 후 JS 힙 | 51.40 MB | 36.88 MB | Vite dev 기준 측정 |

> 참고: 경기도 첫 진입 시 뷰포트 높이(`860px`)에서 `상권 변화` 섹션이 `IntersectionObserver`(`rootMargin: "450px 0px"`) 범위 안에 바로 들어와 `region-gyeonggi.json`이 초기 로드 시점에 함께 요청된다.

### 경합 · 메모리 · 오류 복구

- **10회 연속 급전환(경기 ↔ 하위 시군구 5왕복, 각 350ms 간격)**: 최종 상태 `경기` 정상 안착, JS 힙 `71.46 MB → 65.64 MB`(`-5.82 MB`), 콘솔·페이지 오류 0건.
- **업종 필터 전환(`전체 업종 → 한식·구이 → 전체 업종`)**: 스냅샷·분포·업종 강조 정상 갱신. 수정 후 `useReportAsset`은 업종 변경 시 진행 중인 추가 집계 요청을 불필요하게 중단·재요청하지 않는다.
- **타 행정동 호버 불변성**: 가회동 리포트 + 동별 레이어 활성 상태에서 지도 위 타 행정동을 순회 호버해도 가회동 `상권 변화` 수치 불변 확인(`reportDongCode ?? dongCardCode`).
- **장애 주입 및 복구**:
  - `benchmarks.json` 차단 → 본문 유지, `전국 비교 자료 다시 시도` 노출 → 해제 후 클릭 시 분포도 정상 복구.
  - `region-seoul.json` 차단 → 본문 유지, `추가 집계 자료 다시 시도` 노출 → 해제 후 클릭 시 10년 추이 정상 복구.
  - `semas-stores/seoul.json` 차단 → 본문 유지, `전체 상가` 내 `다시 시도` 노출 → 해제 후 클릭 시 10대 분류 정상 복구.

---

## 5. 6단계 신규 집계 데이터의 운영 배포 준비 상태 점검

로컬 생성물 `build/j2-preview/2026-12-09/`(3,846개 JSON, 총 58.14 MB + `manifest.json` 556 KB)와 배포 스크립트·프런트엔드 로더를 점검했다.

### 점검 결과 및 즉시 수정한 사항

1. **CDN 경로 우회 결함 (수정 완료)**: `useReportAsset.ts`가 `fetchJson(new URL(path, location.href), ...)` 형태로 `URL` 객체를 전달해 `fetchJson.ts`의 `typeof url === "string" ? dataUrl(url) : url` 분기를 우회하고 있었다. 운영 환경(`VITE_DATA_BASE_URL=https://data.dongne.town`)에서 R2가 아닌 앱 오리진으로 요청되어 404가 발생할 치명 결함이었으며, 문자열 `path` 직접 전달로 수정하고 `resolveDataUrl` 단위 테스트를 추가했다.
2. **R2 불변 캐시 규칙 누락 (수정 완료)**: `scripts/sync-data-to-r2.mjs`의 `IMMUTABLE_PATTERNS`에 `/^data\/report\/\d{4}-\d{2}-\d{2}\//` 패턴을 추가해 릴리스 날짜 고정 경로가 `public, max-age=31536000, immutable` 헤더로 업로드되도록 준비했다.
3. **프로덕션 번들 격리 확인 (정상)**: `DongReportDrawer.tsx`와 `NationalPlayback.tsx`가 `import.meta.env.DEV`로 J-2를 격리하고 있어 현재 운영 빌드에 미배포 데이터가 노출되지 않는다.

### 운영 배포(8단계) 전 남은 과제 및 점검 목록

| 우선순위 | 항목 | 현황 및 조치 필요 내용 |
|---|---|---|
| **필수 (8단계 선행)** | **미사용 페이로드 정리(`transport.stations`, `address`)** | `build/j2-preview/2026-12-09` 전체 58.14 MB 중 화면에서 읽지 않는 `transport.stations`가 1.07 MB(특히 `region-seoul.json` 163.7 KB 중 **135.6 KB, 82.8%** 차지), 비노출 `address` 필드가 **8.00 MB(13.8%)**를 차지한다. 공개 배포본 생성 시 미사용 필드를 제외하면 최대 시도 파일 크기를 약 83% 절감할 수 있다. |
| **필수 (8단계 선행)** | **R2 동기화 절차 및 `manifest.json` 제외** | `scripts/sync-data-to-r2.mjs`는 `frontend/public/data/`만 스캔하며 기본 `CONCURRENCY=4`로 동작한다. 3,846개 파일 복사 시 초기 동기화에 약 7,692건(HEAD+PUT)의 요청이 발생하며 이후 매 실행마다 3,846건의 `HEAD` 확인이 추가된다. `--prefix` 또는 전용 동기화 옵션 추가, 그리고 내부 감사 수치(`audit`)와 전체 해시가 담긴 `manifest.json` 업로드 제외(`vite.config.ts` 허용 패턴과 동일)를 배포 전에 확정해야 한다. |
| **필수 (8단계 선행)** | **R2 실응답 헤더 검증 및 기능 플래그 전환** | 릴리스 데이터 R2 업로드 후 `cf-cache-status: HIT`, `Content-Encoding: br/gzip`, `Access-Control-Allow-Origin`, `Cache-Control: immutable`을 실검증한 뒤 `import.meta.env.DEV` 분기를 런타임 롤백 가능한 플래그로 교체해야 한다. |
| 참고 (기존 이슈) | DB vs CSV 143곳 차이 및 `same-address` 표본 검토 | 6단계 감사에서 확인된 DB·CSV 143곳(미배정 7곳) 차이 원인과 동일 주소 매칭(미확인 505,984건) 표본 검토는 계속 별도 과제로 유지한다. |
| 참고 (실기기) | 실기기 iOS/Android 터치 제스처 | Playwright 모바일 에뮬레이션으로 바텀시트 단일 헤더·스크롤·뒤로가기는 검증했으나, 실기기 Safari/Chrome의 스와이프 뒤로가기·오버스크롤 바운스·안전영역(safe-area)은 출시 전 실기기 확인이 필요하다. |

---

## 6. 7.5단계에서 수정한 파일 목록

- [useReportAsset.ts](../frontend/src/features/dong/report/useReportAsset.ts): `fetchJson` 문자열 경로 전달(R2 CDN `dataUrl` 적용), `useEffect` 의존성 최소화(업종 변경 시 진행 중 요청 중단 방지), LRU 캐시 승격.
- [ReportBody.tsx](../frontend/src/features/dong/report/ReportBody.tsx): `model.status !== "ready"` 전환 중 데스크톱 헤더 유지, 단일 비교 대상(`peerCount <= 1`, 세종시 `36110` 등)에서 자기 자신 비교 챕터 생략.
- [contextData.ts](../frontend/src/features/dong/report/contextData.ts): `ageBase`가 자기 자신과 동일한 단일 하위 구역에서 연령·세대 부모 비교 가로선 생략.
- [DistributionChart.tsx](../frontend/src/features/dong/report/DistributionChart.tsx): 소수 비교(`points.length <= 40`) 시 성긴 점 크기·투명도·간격 보정.
- [BoundaryHero.tsx](../frontend/src/features/dong/report/BoundaryHero.tsx): 시도·시군구 입체 경계 내부에 직계 하위 경계선 렌더링 추가.
- [NationalPlayback.tsx](../frontend/src/features/playback/NationalPlayback.tsx): 모바일 퀵 버튼 라벨에 `visibleReport` 적용(권역 전환 중 이전 지역명 잔상 방지).
- [sync-data-to-r2.mjs](../scripts/sync-data-to-r2.mjs): `data/report/YYYY-MM-DD/` 불변 캐시 패턴 추가.
- [reportAssets.test.mjs](../frontend/src/features/dong/report/reportAssets.test.mjs), [contextData.test.mjs](../frontend/src/features/dong/report/contextData.test.mjs): CDN 경로 변환 및 단일 하위 구역 부모 비교 생략 회귀 테스트 추가.
