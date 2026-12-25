# frontend — 동네의 기록

전국 개업·폐업 기록을 시간 흐름으로 보여 주는 지도 앱(React 19 + Vite, MapLibre, deck.gl).
화면 전체가 지도이고, 모든 UI는 블러 없는 불투명 단색 표면(surface · raised · docked)으로 네 가장자리에 붙습니다. 다크 테마가 기본입니다.

## 디자인 시스템 (v2)

- UI를 만들거나 고치기 전에 `전반꿀 디자인 시스템 v2`의 `README.md`, `tokens.css`, `components/*/README.md`를 기준으로 삼습니다.
- 디자인 시스템과 코드가 다르면 코드가 현재 동작입니다. 의도한 변경이면 디자인 시스템 문서도 같이 고칩니다.

## 지켜야 할 규칙

- **색·간격·모서리·크기는 토큰 변수만** 씁니다(`var(--ink)`, `var(--space-4)`, `var(--radius-lg)` …). 정의는 `src/styles/tokens.css`.
  CSS에 hex나 rgba를 새로 쓰지 않습니다. 테마별 값은 토큰이 처리하므로 `[data-theme="dark"]` 덮어쓰기 블록을 만들지 않습니다.
- `src/styles/tokens.css`는 디자인 시스템 `tokens.json`에서 생성한 파일입니다. 값을 바꿀 때는 `tokens.json`을 먼저 고치고 이 파일을 다시 맞춥니다.
- deck.gl·MapLibre 레이어는 CSS 변수를 읽지 못하므로, 지도 위 색은 `src/lib/theme.ts`의 `MAP_PALETTE`에 같은 값을 둡니다. 토큰을 바꾸면 여기도 맞춥니다.
  지도 바탕 색은 `public/styles/quiet-{dark,light}.json`(토큰 `map-*`).
- **불투명 단색 표면 세 단계**(`src/styles/surface.css`): `dn-surface`(검색 바·칩·순위 버튼·지도 조작), `dn-raised`(메뉴·시트·지도 카드·팝업·토스트), `dn-docked`(아래 가장자리에 붙은 재생 바).
  - 반투명 배경·`backdrop-filter`를 쓰지 않습니다. 그라디언트는 일을 하는 세 곳에만 씁니다: 지도 바닥 페이드(`.dn-mapfade`), 스크롤 끝 페이드(`.dn-scroll-fade`), 재생 버튼(`.tl-play`). 고도 연속 램프는 데이터 자체입니다.
- 색은 데이터에만: 개업 `open`(채운 점), 폐업 `close`(빈 고리), 동별 증감 `dong-*`, 통계 `stat-*`(파랑), 시설 `poi-*`. 상호작용·포커스·켜진 스위치는 `accent`(레이어 패널 안 선택 칸·칩 포함), 일반 선택 상태는 반전(`selected`/`on-selected`). 개업·폐업은 항상 점/고리 모양을 색과 함께 씁니다.
- 숫자에는 `dn-num`(tabular-nums), 천 단위는 `toLocaleString("ko-KR")`. 월은 `2024.03`(`playbackSeries.ts`의 `formatMonth`), 일자는 `2019.05.14`(`lib/format.ts`의 `formatDate`), 기간은 `2024.01 – 2024.03`.
- 아이콘은 `lucide-react`(선 1.75). 문자 기호(▶, ×, ▾)나 이모지를 아이콘으로 쓰지 않습니다. 글꼴은 Pretendard(`pretendard` 패키지).
- 문구: 존댓말, 짧게. 화면에는 '개업/폐업'('인허가'는 날짜 이름과 집계 설명에서만). 자료가 말하는 것보다 세게 말하지 않습니다 — 폐업일이 없으면 '영업 중'이 아니라 '폐업 기록 없음'.

## 화면 배치

| 자리 | 요소 | 파일 |
| --- | --- | --- |
| 왼쪽 위 | 검색 바(로고 · 지역(시도·시군구·일반구) · 업종 · 동 검색) | `ui/FilterCapsule.tsx` |
| 오른쪽 | 레이어 패널(배경 지도 · 겹쳐 보기 · 주변 시설 · 표시). 데스크톱 열린 상태가 기본, 닫으면 오른쪽 위 레이어 버튼(`폭 284px`) | `ui/LayerPanel.tsx` |
| 검색 바 아래 왼쪽 | 순위 버튼 → 누르면 왼쪽 순위 시트(탭: 업종 · 동 · 역 · 상권). 1160px 미만에서는 레이어 패널과 한 번에 하나만 열림 | `ui/RankPanel.tsx`, `ui/RankList.tsx` |
| 왼쪽 아래 | 틀 없는 범례 — 켜진 레이어(칠하기·상권·지하철)의 범례만 헤일로 글자로 표시. 순위 시트가 열리면 `340px`로 비켜섬 | `ui/InfoDock.tsx` |
| 오른쪽 아래 | 지도 조작(테마 / 확대 · 축소 · 지역 전체 보기). 레이어 패널이 열리면 `right: 312px`로 비켜섬 | `ui/MapRail.tsx` |
| 가리킨 곳 옆 | 지도 카드·업소·지하철역 — 호버와 고정은 같은 내용과 스타일(`dn-raised`). 폭 `card-w`(280px), 모서리 `radius-lg`. 클릭하면 고정 | `ui/MapCard.tsx` |
| 아래 가운데 | 도킹된 재생 바(`dn-docked`, 높이 62px, 650px 이하 단위 칩, 모바일 두 줄). 순위 열림 `left: 340px`, 레이어 열림 `right: 362px` | `features/playback/PlaybackBar.tsx`, `playbackSeries.ts` |
| 점 옆 | 업소 팝업 · 같은 위치 목록 | `app/App.tsx`의 `.detail`, `features/business/LocationRecords.tsx`, `BusinessStatus.tsx` |
| 위 가운데 | 오류 토스트 | `features/playback/NationalPlayback.tsx`의 `.toasts` |

- 세 자리 원칙: **범례는 왼쪽 아래, 한 곳의 값은 지도 카드, 목록은 순위 시트**. 새 레이어도 이 셋으로 나눠 붙입니다(레이어 설정/하위 필터는 `LayerPanel`의 하위 슬롯으로 포털).
- 양옆 패널이 비켜 세웁니다: 순위 시트가 열리면 범례·재생 바 왼쪽 `340px`, 레이어 패널이 열리면 지도 조작 `right: 312px`·재생 바 오른쪽 `362px`로 옮겨 갑니다. 1160px 미만에서는 두 패널을 한 번에 하나만 엽니다.
- 범례와 순위 패널은 틀과 탭만 그리고, 내용은 자료를 가진 컴포넌트가 `createPortal`로 넣습니다
  (범례: 동별 분석 → `NationalPlayback.tsx`, 지하철 → `SubwayOverlay.tsx` …, 순위 탭: `App.tsx`의 `rankPortal(tab)`으로 받은 요소에 업종·동 → `NationalPlayback.tsx`, 역 → `SubwayRidership.tsx`, 상권 → `CommercialRentOverlay.tsx`).
  순위 행에는 `data-rank-row`를 붙입니다(모바일 시트가 행을 누르면 닫힘).
- 공통 부품은 `ui/parts.tsx`(Select · Stepper · HistLegend · Strip · MiniBars · Trend · SplitBar)와 전역 클래스 `styles/parts.css`(`dn-seg`, `dn-btn`, `dn-chip`, `dn-menu`, `dn-pchips`, `dn-switch`, `dn-item`, `dn-tag`, `dn-kv`, `dn-mapfade`, `dn-scroll-fade`, `dn-lp-ctl`, `dn-lp-subrow` …)에 있습니다. 새로 만들기 전에 먼저 찾습니다.
- 모바일(760px 이하, `ui/useIsMobile.ts`): 위 두 줄(전체 폭 검색 바 → 빠른 버튼 `'레이어 n'` · `'순위 · 1위'`, 확대 버튼 없음), 범례는 빠른 버튼 줄 아래(`top: 105px`), 아래 전체 폭 두 줄 재생 바, 그 위 **슬롯 하나**에 고정 카드 · 업소 팝업 중 하나만.
  카드·팝업이 열리면 `ui/mobileSlot.ts`의 `holdMobileSlot()`으로 슬롯을 잡고 레이어 시트를 자동으로 닫습니다. 여는 것은 모두 `ui/BottomSheet.tsx`(한 번에 하나, 레이어 시트만 scrim 없이 최대 54%/펼치면 78%).
- 시군구로 좁혀 보기: 재생 자료는 시도 단위 그대로이고 브라우저에서 거릅니다. 동별 Worker(`features/dong/dongStatistics.worker.ts`)가 점마다 행정동을 배정하면,
  행정동 코드 앞 5자리 = 시군구로 `data/sigungu.ts`가 점 필터(deck.gl 두 번째 필터 카테고리)와 `monthlyCounts`와 같은 모양의 시군구 집계를 만듭니다.
  합계·순위·그래프는 이 `monthlyCounts`만 바꿔 끼워 계산하므로, 새 통계도 `manifest.monthlyCounts`를 직접 읽지 말고 `NationalPlayback.tsx`의 `monthlyCounts`를 씁니다.
  경계는 `public/data/sigungu/`(행정동 경계를 합쳐 `npm run build:sigungu`로 생성). 묶음은 `kind: "si"` 피처로 하나 더 두고 소속 시군구 코드를 `members`에 적습니다:
  일반구가 있는 시(수원시 등), 그리고 코드가 없는 이름 묶음(스크립트의 `NAMED_GROUPS` — 전남광주의 '광주 5구' = 동구·서구·남구·북구·광산구, 구 라벨은 '광주 동구', 합성 코드 12200).
  묶음 소속은 코드 계산이 아니라 `members`로 판단합니다.
- 지도 상호작용 규칙: **지금 고른 시도는 지도에서 반응하지 않습니다**(hover 색 변화·빈 곳 클릭 없음, 점만 동작). 다른 시도만 hover 경계·클릭 전환.
  시군구는 지역 시트에서만 고르고, 칩 hover/focus 때만 지도에 미리 그립니다. 고른 시군구의 경계·바깥 덮개는 pickable이 아닙니다.
  시도 '전체'일 때는 그 시도의 윤곽(`region-outline`)만, 시군구를 고르면 그 시군구 윤곽만 accent 2.5px로 그립니다(둘 다 pickable 아님).
  동별 증감 레이어는 `showDongs`(레이어 시트)만 따릅니다 — 동별 Worker가 시군구 때문에 돌고 있어도 색을 그리지 않습니다.

## 확인

- 일상 검증은 `npm run build:check`(tsc 포함, `public/data` 복사 생략), `npm run lint`(oxlint), `node --test "src/**/*.test.mjs"`.
- `npm run build`는 `public/data`(약 5만 개 파일) 전체를 삭제·재복사하므로 실제 `dist/` 산출물이 필요할 때만 실행합니다.
- 개발 서버는 `npm run dev`(127.0.0.1:5173, `/api`는 127.0.0.1:8080 백엔드로 프록시).
- 지도는 첫 프레임이 그려져야 `load`되므로, 창이 가려진 브라우저에서는 지도·지하철·동별 레이어가 시작되지 않습니다. 화면 확인은 창이 보이는 상태에서 합니다.
