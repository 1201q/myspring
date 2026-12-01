# React effect 점검 보고서

- 점검일: 2026-12-01
- 범위: `frontend/` (레포 루트는 Spring 백엔드라서 프론트엔드 패키지만 봄)
- 코드는 고치지 않았습니다. 아래 위치는 모두 레포 루트 기준 `file:line`입니다.

## 0. 사전 확인

| 항목 | 값 | 근거 |
| --- | --- | --- |
| react / react-dom | **19.3.1** / **19.3.1** | `frontend/package-lock.json` (`package.json`은 `^19.3.1`) |
| @tanstack/react-query | 없음 | `frontend/package.json` |
| next | 없음 (Vite 8 SPA, SSR·loader 없음) | `frontend/vite.config.ts` |
| React Compiler | 사용 안 함 (`@vitejs/plugin-react` 6.2.1 기본 설정, `babel-plugin-react-compiler` 없음) | `frontend/vite.config.ts`, lockfile |
| Strict Mode | 켜져 있음 | `frontend/src/main.tsx:7` |
| 린트 | oxlint, `react/rules-of-hooks`만 명시. **exhaustive-deps 규칙은 설정에 없음** | `frontend/.oxlintrc.json` |

**설치된 버전으로 대안에 쓸 수 있는 것**: `useEffectEvent`, `<Activity>`, `use()`, `useSyncExternalStore`, cleanup을 반환하는 ref 콜백, `browser()`, Fragment ref (모두 19.3.1에서 사용 가능).

**대안으로 쓸 수 없는 것**: Query와 서버 컴포넌트/loader(설치 안 됨, SPA). `use(browser())`는 쓸 수는 있지만 SSR이 없고 `mounted`/`typeof window` 패턴도 없어서 필요한 곳이 없습니다.

> 참고: 코드에 `// oxlint-disable-next-line react/set-state-in-effect` 주석이 두 개(`frontend/src/ui/MapRail.tsx:34`, `frontend/src/app/App.tsx:157`) 있는데, `.oxlintrc.json`에서는 이 규칙을 켜지 않았습니다. 기본으로 켜지는 규칙인지는 확인하지 못했습니다(확인 필요). `eslint-disable … exhaustive-deps` 주석은 하나도 없습니다. 다만 규칙 자체가 꺼져 있어서 의존성 배열은 손으로 하나씩 확인했고, 빠진 의존성은 찾지 못했습니다.

---

## 1. 요약

**effect는 모두 38개**입니다. `useEffect`가 38개이고 `useLayoutEffect`·`useInsertionEffect`·`React.useEffect`는 0개입니다. 이 중 4개는 커스텀 훅 2개 안에 있습니다.

| 판정 | 개수 |
| --- | --- |
| 정당함 | 16 |
| 정당하지만 결함 있음 | 4 |
| 대체 가능 | 9 |
| 확인 필요 | 9 |

| 위험도 | 개수 |
| --- | --- |
| 상 | 0 |
| 중 | 6 |
| 하 | 32 |

위험도 **상**(버그가 날 가능성이 높은 곳)은 없었습니다. 비동기 effect 8곳은 모두 `AbortController`와 `signal.aborted` 확인으로 race를 막고 있습니다. 리스너·타이머·워커·지도 컨트롤도 모두 cleanup이 있습니다.

### 먼저 고칠 3곳

1. **`frontend/src/features/playback/NationalPlayback.tsx:741`** (그리고 같은 흐름의 `:320`): 달이 바뀐 것을 effect가 감시하다가 부모 `App`의 선택을 지웁니다. 재생 중에는 한 칸 넘어갈 때마다 effect → 부모 setState가 이어집니다. `setLocationIds([])`가 매번 새 배열을 만들기 때문에 `App` 아래 트리 전체가 한 번 더 렌더됩니다. 달을 바꾸는 핸들러(이동·찾기·단위·타이머)에서 직접 지우면 됩니다. 카테고리·지역·시군구를 바꿀 때는 핸들러가 이미 지우고 있으므로 effect의 그 부분은 중복입니다.
2. **줌 구독 중복: `frontend/src/app/App.tsx:147`(`:123` effect 안) + `frontend/src/ui/MapRail.tsx:30`**: 같은 `zoom` 이벤트를 두 곳에서 구독해 state에 복사합니다. `App`은 확대·축소 애니메이션의 **매 프레임마다** 소수점 줌을 `setZoom`하는데, 실제로 쓰는 값은 `zoom >= 15`라는 boolean 하나뿐입니다. `useSyncExternalStore`로 공용 훅 `useMapZoom`을 만들면 `App`은 15를 넘나들 때만 렌더됩니다.
3. **`frontend/src/features/subway/SubwayRidership.tsx:207`**: 역 팝업 effect는 정당하지만 `picked`가 리셋되지 않습니다. 역을 고른 뒤 지도를 다른 권역으로 옮기거나 노선 필터·레이어를 껐다 켜고 돌아오면, **닫은 적 없는 옛 팝업이 다시 뜹니다**. `picked`를 권역·노선과 묶어 저장하고 렌더 중에 걸러내면 됩니다.

---

## 2. 전체 목록

판정 기준:
- **정당**: 외부 시스템과의 동기화
- **결함**: 정당하지만 결함이 있음
- **대체**: 대체 가능
- **확인**: 확인 필요

위험도 순(중 → 하)으로 정렬했고, 같은 위험도 안에서는 파일 순서입니다.

| 위치 | 동기화 대상 | 판정 | 문제 | 권장 대안 | 위험도 |
| --- | --- | --- | --- | --- | --- |
| `frontend/src/features/playback/NationalPlayback.tsx:741` | 달·단위·업종·지역·시군구 변화를 부모의 업소 선택 해제와 맞춤 | 대체 | 사용자 동작의 후속 처리를 state 감시로 함. 부모 setState로 이어지는 effect 체인이고, 재생 한 칸마다 `App` 트리가 한 번 더 렌더됨(`setLocationIds([])`가 새 배열이라 bail-out도 안 됨). 마운트 때도 한 번 실행됨. 업종·지역·시군구는 `App.tsx:360`, `changeRegion`(:174), `changeArea`(:376)가 이미 지우므로 중복 | 이벤트 핸들러(`step`, `onSeek`, `onUnitChange`, `onTogglePlay`)와 재생 타이머 콜백에서 `onClearSelection()`을 직접 호출. 스니펫 B | 중 |
| `frontend/src/app/App.tsx:123` | MapLibre `Map` 인스턴스 생성·제거를 컨테이너 div와 맞추고, `load`·`zoom`·`error` 이벤트를 state로 복사 | 결함 | 생성·제거는 정당. 하지만 그 안의 `zoom` 핸들러(:147)가 매 프레임 소수점 줌을 `setZoom`해서 `App` 전체가 줌 애니메이션 동안 계속 렌더됨. 실제로 쓰는 값은 `zoom >= 15`(:356)뿐. `MapRail.tsx:30`과 같은 구독이 겹침 | 지도 생성 effect는 유지. 줌은 `useSyncExternalStore` 기반 `useMapSnapshot(mapInstance, "zoom", m => m.getZoom() >= 15)`로 분리(4절). 차이: 구독 시작이 `new Map` 시점에서 `load` 이후로 늦어짐. `load` 전 줌은 초기값 10 그대로라 화면 차이는 없음 | 중 |
| `frontend/src/ui/MapRail.tsx:30` | 지도 줌·최소/최대 줌 → 로컬 state | 대체 | 외부 값을 구독해 state에 복사. effect 본문에서 동기 `setLimits`·`setZoom` 호출(린트 억제 주석으로 숨김). `map`이 처음 생길 때 렌더가 한 번 더 일어남 | `useSyncExternalStore`(스니펫 A). `getMinZoom/getMaxZoom`은 바뀌지 않으므로 렌더 중에 계산. 차이: 첫 렌더부터 실제 줌을 보여 줌(지금은 한 프레임 동안 초기값 10) | 중 |
| `frontend/src/features/playback/NationalPlayback.tsx:320` | 화면에 보이는 달(`displayedMonth`) → 부모 `App`의 `playbackMonth` | 확인 | 부모에 onChange를 알리는 패턴이고, 재생 한 칸마다 `App` setState(:741과 같은 flush에서 묶임). 핸들러로 옮기면 호출 지점이 6곳 이상(타이머·이동·찾기·재생·데이터 로드 후 clamp·지역 변경 시 `null`)이고, 데이터 로드처럼 비동기로 정해지는 경우도 있음 | 바로 대체하기보다 :741을 고칠 때 만들 `moveTo`에서 같이 알리고, 데이터 로드와 지역 변경 경로만 남기는 방안을 검토. 또는 `month`를 `App`으로 끌어올리기(구조 변경이 큼). 유지해도 합리적 | 중 |
| `frontend/src/features/playback/NationalPlayback.tsx:381` | 고른 시군구 → 지도 카메라(`fitBounds`)와 부모 `regionBounds` | 결함 | 이전 값을 ref(`areaFit`)로 추적하는 effect. 시군구를 고른 상태에서 **지역을 바꾸면** :265와 이 effect가 같은 commit에서 각각 `fitBounds`를 호출함(padding 45 → 60으로 덮어씀). 그래서 시군구를 골랐는지에 따라 새 지역의 맞춤 여백이 달라지고, `map.resize()`도 건너뜀. `onRegionBoundsChange`도 두 번 불림 | 카메라 이동은 effect로 유지. 시군구 해제(`changeArea(null)`)와 시군구 선택은 핸들러에서 `fitBounds` 하고, 지역 변경 시 맞춤은 :265 한 곳에서만. 또는 두 effect를 "목표 bbox 하나"로 합치기 | 중 |
| `frontend/src/features/subway/SubwayRidership.tsx:207` | 선택한 역(`station`) → MapLibre `Popup` 생성·제거 | 결함 | 서드파티 위젯이라 effect는 정당. 하지만 `station`이 사라질 때(권역 이동, 노선 필터, 레이어 끔) 팝업만 지우고 `picked`는 남겨 둠. 같은 권역·조건으로 돌아오면 닫은 적 없는 팝업이 다시 뜸 | `picked`를 `{ id, region, route }`로 저장하고 렌더 중에 `region`·`route`가 같을 때만 쓰기(`SubwayOverlay`의 `selection.version` 방식과 같음). 또는 권역 변경 핸들러에서 리셋 | 중 |
| `frontend/src/app/App.tsx:104` | 업종 목록 API → `categories` state | 확인 | fetch 후 setState. abort와 retry(`attempt`)가 있어 race는 없음 | Query나 loader가 없음. `use(promise)` + Suspense + 모듈 캐시로 바꿀 수는 있지만 retry 때 캐시를 무효화하는 코드가 더 생김. 4절의 `useAbortableResource`로 묶는 쪽을 권장 | 하 |
| `frontend/src/app/App.tsx:169` | `selected`·`selectedPosition` → 지도의 `selected-business` 소스/레이어 | 정당 | 처음에만 레이어를 추가하고 그 뒤에는 `setData`. 레이어를 지우는 cleanup은 없지만 지도 수명이 `App`과 같아서 문제 없음. 첫 색을 `initialTheme`로 칠하지만 같은 commit에서 :208이 현재 테마로 다시 칠함(선언 순서에 기댐) | 유지. 4절의 `useMapLayers`로 묶을 수 있음 | 하 |
| `frontend/src/app/App.tsx:208` | `theme` → `localStorage`, `<html data-theme>`, 지도 스타일 paint 속성 | 정당 | 책임 세 가지가 한 effect에 있음. `mapInstance`가 생길 때 `localStorage`에 같은 값을 다시 씀(해는 없음). abort 있음 | 유지. 원하면 `localStorage` 쓰기만 테마 토글 핸들러로 옮기기 | 하 |
| `frontend/src/ui/LayerSheet.tsx:19` | 시트가 마운트되면 첫 타일에 포커스 | 대체 | CSS 모듈 클래스를 `querySelector`로 찾아 포커스함 | 첫 버튼에 `autoFocus={index === 0}`. 차이: React가 commit 중(페인트 전)에 포커스하므로 effect보다 약간 이름. 보이는 차이는 없음 | 하 |
| `frontend/src/ui/FilterCapsule.tsx:61` | 시트가 지역 시트가 아니게 되면 부모 미리보기 시군구 해제 | 대체 | state(`open`) 감시로 부모 setState(effect 체인). 칩이 언마운트되면 `onPointerLeave`가 안 불려서 생긴 우회로 보임. 마운트 때도 `onAreaPreview(null)`을 호출함 | `setOpen`을 감싼 `closeSheet`/`toggle`/`pickArea`에서 `onAreaPreview(null)` 직접 호출(useDismiss 콜백 포함 3곳) | 하 |
| `frontend/src/ui/FilterCapsule.tsx:66` | 시트가 열리면 현재 고른 칩·검색창에 포커스 | 정당 | 눌린 칩이 여러 개(지역·시군구·구)라 첫 번째를 고르는 로직이 필요함 | 유지. `autoFocus`로 바꾸면 "첫 번째 눌린 칩"을 계산하는 코드가 더 복잡해짐 | 하 |
| `frontend/src/lib/useDismiss.ts:14` | 최신 `onClose` → ref | 대체 | "최신 콜백 ref" 패턴. ref를 passive effect에서 바꾸므로 렌더와 effect 사이에 옛 콜백이 불릴 틈이 있음(실제로는 거의 없음). `FilterCapsule`이 인라인 함수를 넘겨 매 렌더마다 실행됨 | `useEffectEvent(onClose)`. 스니펫 C | 하 |
| `frontend/src/lib/useDismiss.ts:17` | `active`인 동안 document `pointerdown`·`keydown` 리스너 | 정당 | cleanup 있음. 호출하는 곳: `FilterCapsule.tsx:59`, `LayerSheet.tsx:18`, `PlaybackBar.tsx:271` | 유지 | 하 |
| `frontend/src/features/playback/PlaybackBar.tsx:272` | 연월 피커가 마운트되면 고른 연도를 스크롤로 보이게 | 정당 | 명령형 DOM 조작이고 한 번만 실행 | 유지. 원하면 고른 연도 버튼에 ref 콜백을 달아 페인트 전에 스크롤(첫 프레임에 위치가 튀는 것 방지) | 하 |
| `frontend/src/features/business/LocationRecords.tsx:26` | 같은 위치 기록 id 페이지 → 업소 상세 API | 확인 | fetch 후 setState. abort 있음. 부모가 `key={ids.join(",")}`로 리셋함(좋음) | :104와 같음 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:150` | 최신 `onHoverLocation` → ref | 대체 | 최신 콜백 ref 패턴 | `const hover = useEffectEvent(onHoverLocation)`. :467 effect 안에서 만드는 deck 콜백에서만 부르므로 Effect Event 규칙에 맞음 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:153` | 최신 `onSelectLocation` → ref | 대체 | 위와 같음 | `useEffectEvent` | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:180` | 최신 `onSelectId` → ref | 대체 | 위와 같음. 선언 위치도 :150·:153과 떨어져 있음 | `useEffectEvent` | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:187` | deck.gl `MapboxOverlay` 컨트롤 → 지도에 추가·제거 | 정당 | cleanup 있음 | 유지 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:221` | 시도 경계 파일 → `boundaries` state | 확인 | fetch 후 setState. abort 있음 | :104와 같음 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:236` | 경계가 준비되면 바탕 지도의 시도 경계 레이어 숨김 | 정당 | 이전 값을 저장했다가 복원하는 cleanup이 있음 | 유지 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:249` | 재생 지역 목록 API → `regions` | 확인 | fetch 후 setState. abort 있음. `error`·`attempt`를 :294와 같이 씀 | :104와 같음 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:265` | 고른 지역 → 지도 카메라(`resize`+`fitBounds`)와 부모 `regionBounds` | 결함 | 카메라 이동은 정당. 부모 알림(`onRegionBoundsChange`)이 effect 안에 있음. :381과 맞춤이 겹침(:381 참조) | 카메라는 유지. 부모의 `regionBounds`는 `MapRail`의 '지역 전체 보기'에만 쓰이므로, `NationalPlayback`이 bbox를 계산해 내려주는 구조로 바꾸면 알림 effect가 필요 없어짐(확인 필요: 구조 변경) | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:279` | 시군구 경계 파일 → `sigungu` | 확인 | fetch 후 setState. abort 있음. 응답을 `regionId`와 묶어 저장해서 지역을 빨리 바꿔도 안전함 | :104와 같음 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:294` | 지역 재생 데이터(대용량) + 진행률 → `loaded`, `progress`, `month` | 확인 | fetch 후 setState. abort 있고 진행률 콜백도 abort를 확인함. 핸들러(`changeRegion`)가 이전 데이터를 미리 비움 | 진행률 콜백 때문에 `use()`로 바꾸기 어려움. 유지 쪽이 무난 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:467` | 레이어·툴팁·hover 설정 → deck.gl overlay `setProps` | 정당 | `overlay.current`가 :187에서 채워진다는 **선언 순서에 기댐**(ref를 통한 숨은 결합). 의존성 23개 중 `theme`은 `palette`와 중복 | 유지. 원하면 overlay를 state로 들고 있어 의존성을 드러내기 | 하 |
| `frontend/src/features/playback/NationalPlayback.tsx:744` | 재생 중이면 `setTimeout`으로 다음 달 | 정당 | cleanup(`clearTimeout`) 있음. `currentMonth`가 바뀔 때마다 다시 예약하는 자기 체인인데 의도된 구조 | 유지 | 하 |
| `frontend/src/features/dong/useDongStatistics.ts:38` | 행정동 경계 fetch + Web Worker 생성·종료 | 정당 | abort, `terminate` cleanup 있음. 다만 `enabled`(동별 레이어 또는 시군구)를 껐다 켤 때마다 경계를 다시 받고 모든 점을 다시 배정함(비용 큼). 호출하는 곳: `NationalPlayback.tsx:336` | 유지. 비용이 문제라면 `datasetKey`별로 `assignments`를 캐시하거나, 꺼져도 Worker를 잠깐 살려 두는 방안 검토(확인 필요) | 하 |
| `frontend/src/features/dong/useDongStatistics.ts:112` | 기간·업종 → Worker `query` 메시지 | 정당 | :38의 `ready` state를 받아 실행되는 체인이지만 외부 Worker의 준비 상태라 맞는 구조. Strict Mode에서 두 번 보내도 `request` 번호로 마지막 것만 받음 | 유지 | 하 |
| `frontend/src/features/subway/SubwayOverlay.tsx:98` | 지도 중심(`moveend`) → 지하철 권역 `region` state, 권역이 바뀌면 노선 선택 리셋 | 대체 | 외부 값을 구독해 state에 복사. 구독 직후 `updateRegion()`이 effect 본문에서 동기 setState. 선택 리셋을 `version: -1`이라는 값으로 처리해서 의도를 읽기 어려움. `currentRegion` ref가 state를 그대로 복사함 | `useSyncExternalStore`(4절 `useMapSnapshot`, snapshot은 문자열). 선택은 `{ id, region, version }`으로 저장하고 렌더 중에 걸러내기. 차이: 지금은 A→B→A로 돌아오면 선택이 풀려 있지만, 이렇게 바꾸면 A의 선택이 되살아남. 지금 동작을 유지하려면 "렌더 중 이전 값 비교로 state 조정" 패턴을 써야 함 | 하 |
| `frontend/src/features/subway/SubwayOverlay.tsx:120` | 지하철 노선 파일 6개 → `dataset`(ref 캐시) | 확인 | fetch 후 setState. abort 있음. `map`은 로드에 필요 없는데 의존성에 있음 | :104와 같음 | 하 |
| `frontend/src/features/subway/SubwayOverlay.tsx:138` | `dataset` → 지도 소스 2개·레이어 4개 추가·제거 | 정당 | cleanup 있음 | 유지(4절 `useMapLayers` 후보) | 하 |
| `frontend/src/features/subway/SubwayOverlay.tsx:221` | `enabled`·고른 노선 → 레이어 visibility·filter | 정당 |  | 유지 | 하 |
| `frontend/src/features/subway/SubwayOverlay.tsx:229` | 테마 → 지하철 레이어 paint | 정당 | :138이 같은 commit에서 먼저 실행된다는 선언 순서에 기댐(`getLayer` 확인으로 방어하고 있음) | 유지 | 하 |
| `frontend/src/features/subway/SubwayRidership.tsx:100` | 권역별 승하차 파일 → `cache[region]` | 확인 | fetch 후 setState. abort 있음. 권역 키로 캐시함 | :104와 같음 | 하 |
| `frontend/src/features/subway/SubwayRidership.tsx:131` | 승하차 데이터 → 지도 소스·원 레이어·클릭 리스너 | 정당 | `off`·`removeLayer`·`removeSource` cleanup 있음 | 유지(`useMapLayers` 후보) | 하 |
| `frontend/src/features/subway/SubwayRidership.tsx:184` | 노선·달·데이터 → 승하차 소스 `setData` | 정당 | :131 다음에 실행된다는 선언 순서에 기댐 | 유지 | 하 |

### 해당 사항 없음

- **`mounted` 플래그·`typeof window`**: 없음. `use(browser())`를 쓸 곳도 없음.
- **숨김·탭 전환용 마운트 토글 + effect**: effect를 다시 실행시키는 마운트 토글은 없음. `InfoDock` 탭을 바꾸면 portal 내용이 언마운트돼서 `<details>`(집계 기준)의 열림 상태와 스크롤이 사라지지만 effect 문제는 아님. `<Activity>`를 쓰려면 탭마다 독 본문을 따로 둬야 하므로 이번 범위에서는 제안하지 않음.
- **cleanup 누락**: 없음. `App.tsx:169`과 `NationalPlayback.tsx:467`에는 cleanup이 없지만, 각각 지도 제거(`App.tsx:164`)와 컨트롤 제거(`NationalPlayback.tsx:217`)가 정리를 맡음.
- **비동기 race**: 없음. 8곳 모두 `AbortController`가 있고, `await` 뒤에 `signal.aborted`를 확인함.
- **Strict Mode에서 두 번 실행되면 깨지는 로직**: 찾지 못함. `NationalPlayback.tsx:381`의 `areaFit` ref도 두 번째 실행에서 같은 키로 조기 반환해서 안전함.

---

## 3. Before / After

### A. 줌을 state에 복사 → `useSyncExternalStore` (`frontend/src/ui/MapRail.tsx:30`)

**Before**

```tsx
const [zoom, setZoom] = useState(() => map?.getZoom() ?? 10);
const [limits, setLimits] = useState({ min: 0, max: 24 });
useEffect(() => {
  if (!map) return;
  const update = () => setZoom(map.getZoom());
  // oxlint-disable-next-line react/set-state-in-effect
  setLimits({ min: map.getMinZoom(), max: map.getMaxZoom() });
  update();
  map.on("zoom", update);
  return () => {
    map.off("zoom", update);
  };
}, [map]);
```

**After** (공용 훅은 4절 참고)

```tsx
const zoom = useMapSnapshot(map, "zoom", (m) => m.getZoom(), 10);
// 최소·최대 줌은 지도 생성 후 바뀌지 않으므로 렌더 중에 읽습니다.
const limits = map ? { min: map.getMinZoom(), max: map.getMaxZoom() } : { min: 0, max: 24 };
```

- 달라지는 점: `map`이 생긴 바로 그 렌더부터 실제 줌이 보입니다. 지금은 effect가 돌기 전 한 번의 렌더 동안 초기값이 보입니다.
- 린트 억제 주석이 필요 없어집니다.
- `App.tsx:147`도 같은 훅을 `(m) => m.getZoom() >= 15`로 쓰면, `App`은 boolean이 바뀔 때만 다시 렌더됩니다.

### B. state 감시로 선택 해제 → 이벤트 핸들러 (`frontend/src/features/playback/NationalPlayback.tsx:741`)

**Before**

```tsx
useEffect(() => {
  onClearSelection();
}, [currentMonth, unit, category, regionId, areaCode, onClearSelection]);

const step = (direction: number) => {
  setPlaying(false);
  setMonth(Math.max(min, Math.min(max, currentMonth + direction * (unit || 1))));
};
// 재생 타이머
const timer = window.setTimeout(() => {
  const next = Math.min(max, currentMonth + (unit || 1));
  setMonth(next);
  if (next === max) setPlaying(false);
}, 700 / speed);
```

**After**

```tsx
// 달을 바꾸는 사용자 동작은 이 함수를 거칩니다. 업종·지역·시군구 변경은
// 이미 App의 onCategoryChange, changeRegion, changeArea가 선택을 지웁니다.
const moveTo = (value: number) => {
  setMonth(value);
  onClearSelection();
};
const step = (direction: number) => {
  setPlaying(false);
  moveTo(Math.max(min, Math.min(max, currentMonth + direction * (unit || 1))));
};
// onSeek → moveTo(...), onUnitChange → setUnit(v); onClearSelection(),
// onTogglePlay → if (currentMonth >= max) moveTo(min)

// 재생 타이머 effect는 그대로 두고, 콜백 안에서 직접 지웁니다.
useEffect(() => {
  if (!playing || !data) return;
  const timer = window.setTimeout(() => {
    const next = Math.min(max, currentMonth + (unit || 1));
    setMonth(next);
    onClearSelection();
    if (next === max) setPlaying(false);
  }, 700 / speed);
  return () => window.clearTimeout(timer);
}, [playing, data, max, currentMonth, unit, speed, onClearSelection]);
```

- 달라지는 점 1: 마운트할 때 `onClearSelection()`을 부르지 않습니다. 마운트 시점에는 선택이 없으므로 화면 차이는 없습니다.
- 달라지는 점 2: 데이터 로드 직후 달을 범위 안으로 맞출 때(clamp) 선택을 지우지 않습니다. 이 시점에는 점이 없어서 선택이 있을 수 없고, 지역 변경 때는 `changeRegion`이 이미 지웁니다.
- 달라지는 점 3: 재생 한 칸마다 생기던 effect → 부모 setState 렌더가 없어지고, 선택 해제가 `setMonth`와 같은 batch에 들어갑니다.
- 검증 포인트: 앞으로 달을 바꾸는 새 경로를 만들면 `moveTo`를 거쳐야 합니다. 코드 리뷰에서 확인이 필요합니다.

### C. 최신 콜백 ref → `useEffectEvent` (`frontend/src/lib/useDismiss.ts:14`)

**Before**

```ts
const close = useRef(onClose);
useEffect(() => {
  close.current = onClose;
}, [onClose]);
useEffect(() => {
  if (!active) return;
  const outside = (e: PointerEvent) => {
    /* … */ close.current();
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key === "Escape") close.current();
  };
  // addEventListener / cleanup
}, [root, active, ignore]);
```

**After**

```ts
import { useEffect, useEffectEvent } from "react";

const close = useEffectEvent(onClose);
useEffect(() => {
  if (!active) return;
  const outside = (e: PointerEvent) => {
    /* … */ close();
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  // addEventListener / cleanup — 그대로
}, [root, active, ignore]);
```

- 달라지는 점: 동작은 같습니다. Effect Event는 passive effect보다 먼저 최신 값으로 바뀌어서, 렌더 직후 이벤트가 들어와도 옛 콜백이 불리지 않습니다.
- `NationalPlayback.tsx:150/153/180`의 `hover`·`locationClick`·`click`도 같은 방식으로 바꿉니다. :467 effect 안에서 만드는 deck.gl 콜백에서만 부르므로 Effect Event 규칙("effect 안에서만 호출")에 맞습니다. `.current`를 빼고 함수로 부르면 됩니다.

---

## 4. 공용 훅 제안

### 4-1. `useMapSnapshot`: MapLibre 이벤트 → 값 (3곳)

같은 "지도 이벤트를 구독해 값을 state에 복사"하는 코드가 `App.tsx:147`(zoom), `MapRail.tsx:30`(zoom), `SubwayOverlay.tsx:98`(moveend → 권역)에 흩어져 있습니다.

```ts
// frontend/src/lib/useMapSnapshot.ts (제안)
export function useMapSnapshot<T extends string | number | boolean>(
  map: LibreMap | null,
  event: "zoom" | "move" | "moveend",
  read: (map: LibreMap) => T,
  fallback: T,
): T {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!map) return () => {};
      map.on(event, notify);
      return () => {
        map.off(event, notify);
      };
    },
    [map, event],
  );
  return useSyncExternalStore(subscribe, () => (map ? read(map) : fallback));
}
```

- snapshot은 원시값으로 제한합니다. 객체를 돌려주면 매번 새 참조가 되어 무한 렌더가 납니다.
- 이 패턴을 쓰면 `App`의 렌더 횟수가 확대·축소 프레임 수에서 경계를 넘는 횟수로 줄어듭니다.

### 4-2. `useAbortableResource`: fetch + abort + 오류 + 재시도 (8곳)

`App.tsx:104`, `LocationRecords.tsx:26`, `NationalPlayback.tsx:221/249/279/294`, `SubwayOverlay.tsx:120`, `SubwayRidership.tsx:100`이 모두 같은 뼈대입니다: `AbortController` 생성 → `.then`에서 `aborted` 확인 → 결과 setState와 오류 메시지 → `attempt` state로 재시도.

```ts
// 제안 시그니처
function useAbortableResource<T>(
  key: string | null, // null이면 불러오지 않음
  load: (signal: AbortSignal) => Promise<T>,
  fallbackError: string,
): { data: T | null; error: string; retry: () => void };
```

- 결과를 `key`와 묶어 저장하면 `loaded?.manifest.regionId === regionId` 같은 "응답이 현재 요청 것인지" 확인을 훅이 대신합니다. `NationalPlayback`의 `sigungu`, `LocationRecords`의 `{ page, attempt }`도 마찬가지입니다.
- `NationalPlayback.tsx:294`는 진행률 콜백이 있어서 `load`가 콜백을 받게 하거나 따로 두는 편이 낫습니다.
- 장기적으로 서버 상태가 늘어나면 TanStack Query 도입을 검토할 만합니다. 지금은 설치되어 있지 않아 이 보고서의 대안에서는 제외했습니다.

### 4-3. 최신 콜백 ref → `useEffectEvent` (4곳)

`useDismiss.ts:14`, `NationalPlayback.tsx:150/153/180`. 새 훅을 만들 필요 없이 React 19.3의 `useEffectEvent`로 바꾸면 effect 4개가 없어집니다.

### 4-4. (선택) `useMapLayers`: 소스·레이어 추가·제거 (3곳)

`App.tsx:169`, `SubwayOverlay.tsx:138`, `SubwayRidership.tsx:131`이 "`addSource` → `addLayer`(`before` 계산) → cleanup에서 거꾸로 `removeLayer`/`removeSource`"를 반복합니다. 레이어 정의 배열과 `before` 계산 함수를 받는 훅으로 묶을 수 있습니다. 다만 세 곳의 `before` 규칙과 수명(App은 lazy 생성, cleanup 없음)이 조금씩 달라서 이득은 크지 않습니다. 우선순위는 낮습니다.

### 4-5. (선택) `fitBbox` 함수

`NationalPlayback.tsx:265`, `:381`, `MapRail.tsx:109`, `SubwayOverlay.tsx:240`에서 `[west, south, east, north]`를 `fitBounds` 인자로 바꾸는 코드가 반복됩니다. 훅이 아닌 일반 함수로 충분합니다. 2절 :381의 맞춤 중복을 정리할 때 같이 하면 좋습니다.
