# Workspace Rules

## 프론트엔드 빌드 검증

- `frontend/public/data`에 정적 데이터 파일이 약 5만 개(약 450 MB) 있어 `npm --prefix frontend run build` 실행 시 `dist/data` 삭제·재복사만으로 약 50초가 소요됩니다.
- 일반적인 코드·스타일 수정 후 검증할 때는 `npm --prefix frontend run build` 대신 **`npm --prefix frontend run build:check`** (`tsc -b && vite build --mode check`) 또는 `npm --prefix frontend run lint`를 사용합니다.
- `npm --prefix frontend run build`는 실제 배포 산출물(`frontend/dist`) 갱신이 명시적으로 필요할 때만 실행합니다.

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
