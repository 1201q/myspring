# 지역 선택 경계

행정동별 통계 경계는 `dongs/`에 별도 보관합니다. 2026-10-01 행정동 light 경계를 시도별로 나누었으며, 주소의 법정동이 아니라 좌표 기반 행정동 배정에 사용합니다. 원본 commit과 SHA-256은 `dongs/source.json`, 재생성 명령은 `npm run build:dongs`입니다. SGIS·vuski/admdongkor 출처와 아래 라이선스를 동일하게 적용합니다. 단순화 경계로 경계 부근 오차가 있을 수 있으며 미배정 기록을 별도로 표시합니다. [구현·검증 안내](../../../docs/dong-statistics.md).

`regions-20261001.geojson`은 2026-10-01 시도 경계를 지역 재생 ID에 연결한 웹 지도용 파일입니다. 전남광주 통합 지역을 포함합니다. 화면 표시·클릭 선택에 사용하며 당시 행정구역 복원이나 사업장 통계 재분류에 사용하지 않습니다.

`sigungu/`는 같은 행정동 경계를 시군구(행정동 코드 앞 5자리)별로 합친 파일입니다. 일반구가 있는 시(예: 수원시)는 구별 피처와 함께 시 전체 피처(`kind: "si"`, 소속 코드는 `members`)를 하나 더 둡니다. 전남광주에는 통합 전 광주광역시의 5구(동구·서구·남구·북구·광산구)를 묶은 '광주 5구' 피처를 합성 코드 12200으로 둡니다. 행정 코드가 아니라 화면 묶음용입니다. 원본에 다시 접속하지 않고 `dongs/` 파일만으로 만들며, 재생성은 `frontend`에서 `npm run build:sigungu`, 파일 SHA-256은 `sigungu/source.json`에 기록합니다. 재생 화면의 시군구 선택·경계 표시에만 쓰고, 과거 행정구역 복원에는 쓰지 않습니다.

원본은 통계청 통계지리정보서비스([SGIS](https://sgis.kostat.go.kr))에서 공공누리 제1유형으로 개방한 행정동 경계를 가공한 [vuski/admdongkor](https://github.com/vuski/admdongkor)입니다. 가공 경계는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)으로 배포됩니다. [데이터 라이선스](https://github.com/vuski/admdongkor/blob/master/LICENSE-DATA)를 따르며 SGIS와 가공자 출처를 보존합니다.

원본 light 단순화 경계를 유지하고, 지역 ID/표시명을 추가했으며 WGS84 좌표를 소수점 6자리로 반올림했습니다. source commit, 원본 URL, 변환 내용, 파일 SHA-256은 `regions-source.json`에 기록합니다.

재생성: `frontend`에서 `npm run build:regions`. 특정 원본을 재현하려면 `REGION_BOUNDARY_COMMIT` 환경 변수에 `regions-source.json`의 commit을 지정합니다. 일반 빌드와 사용자 브라우저는 원본 저장소에 접속하지 않고 이 로컬 파일을 사용합니다.

## 전국 상권별 임대료

첨부 구획도를 WGS84로 변환하고 한국부동산원 R-ONE의 세부 상권 임대료를 상권명으로 연결했습니다. 속성 키에는 상가 유형과 분기를 함께 기록합니다. 원표의 천원/㎡를 월 원/㎡로 환산했으며 미공표 값은 `null`입니다.

- **2019년**은 중복 도형을 제거하고 원표의 세부 상권 235곳을 2019년 구획도에 연결했습니다. [집합상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00268.do) · [소규모상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00267.do) · [중대형상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00266.do)
- **2020년**은 중대형·소규모 상가 212곳을 2020년 구획도에 연결했습니다. 집합상가 178곳의 시도·상권 목록은 2019년 원표와 일치해 2019년 구획을 적용했습니다. 2020년 표본 확대는 일반상가에 적용됐습니다. [국토교통부 토지업무편람](https://www.codil.or.kr/filebank/original/MA/OTKCMA210751/OTKCMA210751.pdf#page=40) · [집합상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00272.do) · [소규모상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00271.do) · [중대형상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00270.do)
- **2021년**은 업로드용 구획도의 시도와 상권명을 함께 대조했습니다. 명칭이 다른 32곳을 대응시키고 중복 도형을 제거해 312곳을 연결했습니다. [집합상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00276.do) · [소규모상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00275.do) · [중대형상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00274.do)
- `national-commercial-rents-2022q1-2024q2.geojson`은 2022년 구획도에 전국 328개 상권을 연결합니다. [집합상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00280.do) · [소규모상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00279.do) · [중대형상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00278.do)
- `national-commercial-rents-2024q3-2026q2.geojson`은 개편된 2024년 구획도에 전국 368개 상권을 연결합니다. 2024년 3분기에는 개편 전 분기와 증감액을 계산하지 않습니다. [집합상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/T244913134948657.do) · [소규모상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/T248223134698125.do) · [중대형상가](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/T244363134858603.do)

2019~2021년 자료는 저장소 루트에서 `python scripts/build-historical-commercial-rents.py <첨부 폴더> <R-ONE TXT 다운로드 폴더>`로 재생성합니다. 2020년·2021년·2022년 1분기와 2024년 3분기의 전 분기 대비는 조사 개편을 건너므로 표시하지 않습니다.

공실률은 같은 구획에 R-ONE 지역별 공실률 원표를 시도·상권명으로 연결했습니다. 중대형·소규모 상가는 2019년 1분기부터, 집합상가는 2022년 4분기부터 수록합니다. `vacancy_` 속성은 0.1% 단위 정수이며, 미공표 값은 `null`입니다. 지도에서는 공실률을 %, 전 분기와의 차이를 %p로 표시합니다. 2019~2021년 구획도나 임대료를 재생성한 뒤에는 `python scripts/add-commercial-vacancy.py <R-ONE 공실률 TXT 다운로드 폴더>`를 실행합니다. [집합상가 공실률 시작 원표](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/A_2024_00256.do) · [2024년 3분기 이후 중대형 상가 공실률 원표](https://www.reb.or.kr/r-one/portal/stat/easyStatPage/T249633134845544.do)

## 학교 위치

`schools.geojson`은 2026-10-01 기준 전국 운영 초등학교 6,286곳, 중학교 3,316곳, 고등학교 2,402곳의 공개 좌표와 기본 정보(설립형태·본교/분교·도로명주소·설립일자)를 담습니다. 여기에 2026년 학교알리미 공개용 데이터(`학년별·학급별 학생수`, 11,983곳 매칭)를 학교급·학교명·교육지원청·행정구역 기준으로 결합해 학생 수(`students`), 학급 수(`classes`), 수업교원 수(`teachers`), 고등학교 유형(`highSchoolType`)을 함께 수록합니다. 개폐업 재생 시점과 별개인 스냅샷입니다. [한국교육시설안전원 전국초중등학교위치표준데이터](https://www.data.go.kr/data/15021148/standard.do) · [학교알리미 공개용 데이터](https://www.schoolinfo.go.kr/ng/go/pnnggo_a01_l2.do)

위치 CSV(또는 표준데이터 JSON 페이지)와 학교알리미 `APITYPE=09` JSON(초·중·고)을 내려받은 뒤 저장소 루트에서 `python scripts/build-school-locations.py <위치 파일...> --schoolinfo <초·중·고 JSON...> --stats-year 2026`으로 갱신합니다. 원본 CSV가 UTF-8이면 `--encoding utf-8-sig`를 지정합니다.

## 대학교 위치

`universities.json`은 2025-11-26 교육부 주소기반 좌표 파일에서 학교구분이 대학·전문대학이고 학교상태가 기존·신설인 항목을 사용합니다. 학교코드·이름·캠퍼스·학제·설립구분·도로명 주소·개교일·홈페이지와 원본 위·경도를 보존하며, 같은 좌표의 항목은 한 점에 묶습니다. 여기에 2026년 대학알리미 공시 데이터(`4-마. 재적 학생 현황`, 406/427곳 매칭)를 학교코드로 결합해 재학생 수(`students`, 정원내+정원외), 재적학생 수(`enrolled`), 학부 입학정원(`quota`), 전임교원 수(`faculty`)를 함께 수록합니다. [교육부 대학교 주소기반 좌표정보](https://www.data.go.kr/data/15138981/fileData.do) · [대학알리미 공시 데이터 추이](https://www.academyinfo.go.kr/main/main0830/main0830.do)

2026년 10월 대학정보공시에서 확인한 광양보건대 폐교와 강원대·국립목포대·국립창원대·원광대 통합을 반영했습니다. 강원대와 별도 주소가 확인된 담양·거창·남해캠퍼스는 유지하고, 통합 전 중복 기관 항목을 제외했습니다. 이 파일은 해당 좌표 원본과 확인된 변동을 담은 스냅샷입니다. [교육부 2026년 10월 대학정보공시](https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=107515&lev=0&m=020402&s=moe)

교육부 원본 XLSX와 대학알리미 엑셀(`CMN81_019.xlsx`, `CMN81_020.xlsx`)을 내려받은 뒤 저장소 루트에서 `python scripts/build-university-locations.py <좌표 XLSX 경로> --stats <대학 XLSX> <전문대학 XLSX> --stats-year 2026`을 실행합니다.

## 문화시설

[한국문화정보원 문화역세권](https://www.bigdata-culture.kr/bigdata/user/data_market/detail.do?id=f41966cf-a563-40da-875c-5c317faee505) CSV를 받은 뒤 저장소 루트에서 `python scripts/build-culture-facilities.py <CSV 경로>`를 실행합니다. 생성된 `data/culture-facilities.local.geojson`은 로컬 개발 서버에서 읽습니다. 레이어의 기준일은 CSV의 `BASE_DE`를 따릅니다.

## 종합병원

`hospitals.geojson`은 2026년 9월 기준 전국 상급종합병원 47곳과 종합병원 337곳(총 384곳, 좌표 유효율 100%)의 공개 좌표와 기본 정보를 담습니다. `1.병원정보서비스`와 `3.의료기관별상세정보서비스_01_시설정보` CSV를 `암호화요양기호`로 결합해 설립구분(`establishment`), 입원 병상 수(`beds`, 일반입원실·중환자실·정신과·격리·무균치료실 합계), 응급실 병상 수(`erBeds`), 총의사수(`doctors`), 전문의 수(`specialists`), 개설일(`opened`), 홈페이지(`homepage`)를 함께 수록합니다. 개폐업 재생 시점과 별개인 스냅샷이며 공공누리 제1유형(출처표시)을 따릅니다. [건강보험심사평가원 전국 병의원 및 약국 현황](https://www.data.go.kr/data/15051059/fileData.do)

원본 ZIP 파일을 내려받은 뒤 저장소 루트에서 `python scripts/build-general-hospitals.py <ZIP 경로>`로 갱신합니다.

## 전통시장

`traditional-markets.geojson`은 2026-11-09 기준 전국 인정 전통시장 1,403곳 중 원천 WGS84 좌표가 제공된 1,382곳(좌표 미제공 21곳 제외)의 위치와 시장유형·개설주기·점포 수(`stores`)·취급품목·사용가능상품권·주차장/공중화장실 보유 여부·개설연도를 담습니다. 여기에 2026-08-04 기준 소상공인시장진흥공단 전통시장현황 CSV(1,377곳 매칭)를 결합해 아케이드(`arcade`)와 시장전용 고객주차장(`dedicatedParking`) 보유 여부를 보강했습니다. 개폐업 재생 시점과 별개인 스냅샷입니다. [소상공인시장진흥공단 전국전통시장표준데이터](https://www.data.go.kr/data/15012894/standard.do) · [소상공인시장진흥공단 전통시장현황](https://www.data.go.kr/data/15052837/fileData.do)

표준데이터 JSON/CSV와 시설현황 CSV를 내려받은 뒤 저장소 루트에서 `python scripts/build-traditional-markets.py <표준데이터 경로> --facilities <전통시장현황 CSV 경로>`로 갱신합니다.

## 아파트 단지

`apartments/`는 2026-08-31 기준 한국부동산원 전국 공동주택 단지 기본정보(아파트 46,385단지)에 브이월드 `GIS건물통합정보`(2026-12-09 기준 16개 시도 SHP)의 PNU·지번 건물 중심점과 최고층수, 한국승강기안전공단 건물 좌표(2025-12-12 기준)를 결합해 **42,243단지(91.07%)**의 위치와 세대수(`u`)·동수(`d`)·사용승인일(`dt`/`ym`)·최고층(`f`)을 16개 시도별 GeoJSON과 전국 500세대 이상 요약(`overview.geojson`, 8,481단지)으로 수록합니다. 타임슬라이더 연동 시 현존 공동주택의 사용승인일 기준이며, 철거·재건축된 과거 단지는 포함되지 않습니다. [한국부동산원 공동주택 단지 식별정보](https://www.data.go.kr/data/15106861/fileData.do) · [브이월드 GIS건물통합정보](https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=18) · [승강기 설치 건물 좌표](https://www.data.go.kr/data/15156424/fileData.do)

원천 파일을 `data/apartments/raw/`에 배치한 뒤 저장소 루트에서 `python scripts/build-apartments.py`로 갱신합니다. 상세 다운로드·결합·갱신 절차는 [아파트 단지 레이어 문서](../../../docs/apartment-layer.md)를 참고하세요.
