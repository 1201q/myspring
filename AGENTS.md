# Workspace Rules

## 프론트엔드 빌드 검증

- `frontend/public/data`에 정적 데이터 파일이 약 5만 개(약 450 MB) 있어 `npm --prefix frontend run build` 실행 시 `dist/data` 삭제·재복사만으로 약 50초가 소요됩니다.
- 일반적인 코드·스타일 수정 후 검증할 때는 `npm --prefix frontend run build` 대신 **`npm --prefix frontend run build:check`** (`tsc -b && vite build --mode check`) 또는 `npm --prefix frontend run lint`를 사용합니다.
- `npm --prefix frontend run build`는 실제 배포 산출물(`frontend/dist`) 갱신이 명시적으로 필요할 때만 실행합니다.

## PR 제목

- PR 제목에는 커밋 메시지의 `이모지 타입:` 접두사(`🐛 fix:`, `⚡ perf:` 등)를 붙이지 않고 변경 내용만 씁니다. 예: `상호명 추가 검색 실패 시 자동 재요청 중지`
- 커밋 메시지는 기존 `이모지 타입: 내용` 형식을 유지합니다.

## 데이터 경계 및 지역 선택 불변식

- **인허가(LOCALDATA)와 소진공 상가DB(SEMAS) 분리**: `frontend/public/data/semas-stores/`는 리포트 전용 스냅샷이며 지도 레이어로 확장하지 않고, 인허가 시계열 수치와 합산하지 않습니다.
- **3단계 지역 선택 단일 경로**: 시도 → 시군구(일반구는 시 → 구) → 행정동 전환은 동별·인구 팝업 진입을 포함해 항상 `changeArea` / `changeDong` 경로를 통해 상위 지역 동기화·점/월별 집계 필터(`useAreaCounts`)·카메라 이동을 함께 처리합니다.
- **일반구 단계별 뒤로가기**: `kind === "gu"`(상위 시 `parent` 존재)에서 상위 이동 시 바로 시도로 가지 않고 상위 시로 먼저 이동합니다.
- **리포트 시계열 대상 보호**: 동별 레이어 호버가 열려 있는 리포트의 12개월 흐름을 덮어쓰지 않도록 상세 대상 우선순위는 `reportDongCode ?? dongCardCode`를 유지합니다.

## 패널 · 바텀시트 UI 규격

- **왼쪽 패널·스크롤 중첩 금지**: 데스크톱 왼쪽 패널 너비는 `--panel-w`(`312px`) 고정·백드롭 없음. `.dn-scroll` + `--scroll-pad` 규격을 사용하되, 자체 `.dn-scroll`을 가진 포털(`역`·`상권` 순위 등)은 바깥 스크롤 컨테이너 안에 중첩하지 않고 고정 flex column으로 호스팅합니다.
- **공용 호버/선택 행 블리드**: 목록 행은 `width: calc(100% + 12px); margin-inline: -6px; padding-inline: 6px; border-radius: var(--radius-md);`로 통일하며, 부모 컨테이너에 중복 `margin: 0 -6px`을 두지 않습니다.
- **모바일 터치 피드백**: `:hover` 스타일은 `@media (hover: hover) and (pointer: fine)`으로 감싸 터치 잔류 호버를 방지하고, `:active` 피드백을 병행합니다.
- **모바일 바텀시트(`BottomSheet`)**:
  - 헤더는 `BottomSheet` 단일 한 줄 헤더로 통합합니다(내부 중복 헤더·이중 `×` 금지).
  - 드래그 위치·스크림 투명도는 React state 대신 `useRef`로 DOM `transform: translate3d(...)` / `opacity`를 직접 갱신합니다.
  - 브라우저 뒤로가기(`popstate`) 핸들러 안에서 `history.pushState`를 호출하지 않습니다(Chrome의 History Manipulation Intervention 우회 방지). 사용자 클릭으로 `historyDepth`가 증가할 때만 `pushState`하고, 직접 닫을 때 `history.go(-(pushedDepth + 1))`로 정리합니다.
  - `window.history.replaceState`로 URL을 갱신할 때는 첫 인자에 `null` 대신 `window.history.state`를 넘겨 바텀시트 히스토리 마커를 보존합니다.

## 통합 검색 불변식 및 DB/UI 규격

- **지역·상호명 검색 데이터 분리**: 시도·시군구·행정동 검색은 정적 경량 인덱스(`frontend/public/data/place-search-index-20261001.json`, `npm --prefix frontend run build:place-search`)를 1회 지연 로드하고, 상호명(가게) 검색은 백엔드 `GET /api/v1/map/businesses/search` + 검색 전용 MV(`national_permit_search_doc`, `ops/postgres/enable-search.sql` / `scripts/refresh-map-search.ps1`)만 사용합니다. 원천 테이블 `national_permit_current` 직접 `ILIKE` 금지.
- **PostgreSQL 검색 인덱스·페이지네이션**: 표준 `postgres:17` 컨테이너를 교체하지 않고 2글자 `btree(name_norm text_pattern_ops)` + 3글자 이상 `GIN(name_norm gin_trgm_ops)` 하이브리드 인덱스, 영업중 부분 인덱스(`WHERE is_open`), 복합 정렬키 기반 Keyset Cursor를 유지합니다.
- **상호명 검색 필터·하이라이트 규격**: `[현재 지역만]` 기본 ON, `[폐업 포함]` 기본 OFF, 상단 업종 필터(`category`)와는 연동하지 않습니다. 검색어 하이라이트(`<mark>`)는 배경 강조 없이 텍스트 강조색(`color: var(--accent-ink)`, `background: transparent`, `font-weight: 700`)을 사용합니다.
- **검색 선택 카메라·팝업 경합 방지**: 타 시도 지역·가게 점프 시 `searchCameraTarget`으로 `planCamera` 자동 줌아웃을 억제합니다. 가게 `flyTo` 이동 시 `useBusinessSelection`의 `movestart` 닫힘 리스너와 충돌하지 않도록 `moveend` 시점에 `pinLocation`을 호출합니다.
- **원격 Postgres 한글 SQL 파이핑 (Windows PowerShell 5.1)**: `ssh coin "docker exec -i permit-map-postgres psql ..."`로 한글 포함 SQL을 전달할 때 PowerShell 파이프(CP949 깨짐) 대신 `node`(`fs.readFileSync` + `spawnSync(..., { input })`)로 UTF-8 바이트를 직접 전달합니다.
