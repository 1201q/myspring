# On동네 디자인 목업

## 바로 열기

- `index.html`을 브라우저에서 열면 `preview.html`로 이동합니다.
- `mobile.html`은 같은 화면을 최대 390 × 844 크기의 프레임에서 엽니다.
- `preview.html`은 로컬 생성 파일입니다. 처음 내려받았거나 원본 컴포넌트가 바뀌었으면 프로젝트 루트에서 아래 명령을 실행하세요. 최초 1회 `npm --prefix frontend ci`로 의존성을 설치합니다.

```powershell
node frontend/mockup/run.mjs
```

## 디자인 실험

1. 상단 **디자인** 버튼을 눌러 색상과 모서리 반경을 조절합니다. 모바일은 오른쪽 슬라이더 아이콘입니다.
2. **CSS 복사**로 수정한 변수만 가져옵니다. 브라우저가 클립보드 접근을 제한하면 아래 텍스트 영역에서 직접 복사할 수 있습니다.
3. `experiment.css`에 붙여 넣고 새로고침하면 다음에도 같은 디자인을 볼 수 있습니다. 테마를 전환하거나 새로고침하면 조작부의 임시 변경값은 초기화됩니다.
4. 화면별 스타일을 실험할 때는 `#rank-panel`, `#layer-panel`, `.dn-docked`처럼 실제 화면의 선택자를 사용합니다. CSS Modules의 빌드 결과로 생성된 클래스명은 개발 화면과 HTML에서 다를 수 있습니다.

저장 즉시 반영되는 개발 화면은 프로젝트 루트에서 다음 명령으로 엽니다.

```powershell
  node frontend/mockup/run.mjs --dev
```

기본 주소는 [데스크톱](http://127.0.0.1:5174/mockup/)과 [모바일](http://127.0.0.1:5174/mockup/mobile.html)입니다. 포트가 사용 중이면 터미널의 주소를 확인하세요. 개발 화면은 `src`의 실제 컴포넌트를 가져오므로 목업 전용 실험은 `mockup` 안에서 진행합니다.

## 실제 화면에 적용하기

| 화면                  | 원본 파일                                                                        |
| --------------------- | -------------------------------------------------------------------------------- |
| 공통 색상·크기·글꼴   | `src/styles/tokens.css`                                                          |
| 영역·버튼·스크롤      | `src/styles/surface.css`, `parts.css`, `scroll.css`                              |
| 지역·업종·검색        | `src/ui/FilterCapsule.tsx`와 같은 이름의 `.module.css`                           |
| 레이어 및 스타일 설정 | `src/ui/LayerPanel.tsx`, `LayerStylePopover.tsx`                                 |
| 리포트 및 순위        | `src/ui/RankPanel.tsx`, `src/features/dong/DongReportDrawer.tsx`                 |
| 재생 바               | `src/features/playback/PlaybackBar.tsx`                                          |
| 지도 조작·범례·팝업   | `src/ui/MapRail.tsx`, `InfoDock.tsx`, `MapCard.tsx`, `src/app/BusinessPopup.tsx` |
| 모바일 시트           | `src/ui/BottomSheet.tsx`                                                         |

경로는 `frontend` 기준입니다. 복사한 변수는 `tokens.css`의 해당 테마에 적용하고 개별 UI 변경은 해당 컴포넌트의 CSS 모듈로 옮깁니다.

## 예시 데이터

서울·경기·부산의 행정 경계와 지역 검색 인덱스는 프로젝트 정적 파일을 사용합니다. 상호명, 통계, 점 위치, 시설, 지하철 및 상권은 디자인 확인용 예시입니다. 검색어로 `마포구`, `서교동`, `카페`를 입력해 보세요.

`main.tsx`가 실제 컴포넌트에 상태를 연결하고 `fixtures.ts`, `search.ts`, `playback.ts`가 예시 데이터를 만듭니다. `Map.tsx`는 캔버스 지도입니다. 드래그로 이동하고 휠과 +/- 버튼으로 확대·축소할 수 있습니다. 위치 버튼은 선택한 지역을 다시 중앙에 맞춥니다. 지도 회전을 켜면 Shift를 누른 채 드래그할 수 있습니다. 지도 타일, 위치 권한, 서버 API, 실시간 통계 및 리포트 공유는 목업 범위에서 제외했습니다.
