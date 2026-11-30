# 수도권 도시·광역철도 지도 데이터

후속 확장: 부산·울산권·대구권·광주·대전의 12개 노선을 `regional-manifest.json`, `regional-routes.geojson`, `regional-stations.geojson`으로 추가했다. 수도권을 포함해 36개 선정 노선이다. [지역별 확보·검증 보고서](../../../../docs/subway-regional-overlay-verification.md)를 참고한다. 아래 수도권 수치와 기준 시각은 기존 스냅샷의 기록이다.

OSM 기준 시각: **2026-11-09 05:53:46 UTC** (한국시간 14:53:46).
운행 현황을 보증하는 공식 자료가 아닌 시험용 스냅샷이다. 과거 월을 재생해도 노선은 바뀌지 않는다.

- 24개 노선, OSM 운행 경로 relation 232개.
- 같은 노선의 같은 way 중복을 제거한 선분 feature 3,216개. 선로 자체의 곡선을 유지하며, 서로 떨어진 선로를 직선으로 연결하지 않는다.
- 역 표식 801개. 노선별 집계이므로 환승역이 중복되며, 독립된 실제 역사 801곳을 뜻하지 않는다.
- 선로 파일 약 1.31MB, 역 파일 약 0.17MB (압축 전).
- 색상은 OSM relation의 `colour` 값을 사용한다. 모든 색상을 운영기관의 최신 공식 RGB와 대조한 것은 아니다.
- 대상: 1~9호선, 인천 1·2호선, 경의중앙·경춘·수인분당·신분당·공항철도 일반열차·경강·서해·우이신설·신림·의정부경전철·용인에버라인·김포골드라인·GTX-A.
- 제외: KTX/SRT/일반철도·ITX, 공항철도 직통열차의 별도 운행계통, 공항 내부 셔틀 및 관광철도. 공항철도 일반열차의 선로는 포함한다.

## 출처와 이용 조건

### 부산 역별 승하차

`busan-ridership.json`은 [부산교통공사 승하차 자료](https://www.data.go.kr/data/3057229/fileData.do)의 2014년 1월~2026년 10월 원본을 108개 역사의 112개 지도 표식으로 집계한다. 월별 배열은 `[승차, 하차, 집계 일수]` 순이다. 서면·연산·동래·덕천의 분리 게이트는 호선별로 표시한다. 수영·미남은 통합으로 표시하며 어느 연결 호선을 선택해도 동일한 통합 원이 나온다. 각 집계 단위에서 승차와 하차가 모두 보고된 날짜를 사용한다. 전체 노선 보기에서는 분리 게이트의 원을 화면에서 좌우로 벌려 보여준다. 2024년 7월 1일 서면·사상에서 각각 26건이 일별 합계와 별도 행으로 기록돼 있어 두 건 모두 원본대로 포함한다.

재생성은 프로젝트 루트에서 `python scripts/build-busan-ridership.py <2014 CSV> ... <최신 CSV>`로 실행한다. [과거 공개 파일 목록](https://data.edmgr.kr/dataView.do?id=data-busan-go-kr-3057229)과 [2026년 10월 기준 원본](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007769730&fileDetailSn=1)을 사용한다. 같은 기간의 중간 발행본은 제외하고 한 번씩만 전달한다. 스크립트는 날짜와 역명 표기를 정규화하고 중복 일별 합계, 시간대별 합계, 역 매칭을 검사한다.

154개월의 방향별 합계를 원본과 대조했다. 2015년 6월에는 같은 역사·날짜의 하차 기록이 없는 승차 1건이 집계 기준에 따라 제외됐다. 나머지 월별 방향 합계는 원본과 일치한다.

### 부산김해경전철과 동해선 승하차

- 부산김해경전철은 [철도산업정보센터 월별 표](https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_org_cd=A010010041)의 21개 역, 2022년 1월~2026년 10월을 사용한다. 연도별 두 페이지를 `data/kric-bgl-YYYY.html`, `data/kric-bgl-p2-YYYY.html`에 저장한다.
- 동해선은 [코레일 연도별 광역철도 통계](https://info.korail.com/info/selectBbsNttList.do?bbsNo=425&key=867)의 23개 역, 2017년 1월~2026년 10월을 사용한다. 원본을 `data/donghae-ridership-reference-YYYY.xlsx`에 저장한다. 첫 개통 달에는 개통일 이후 일수로 일평균을 계산한다. 코레일 게시물의 재이용 조건 때문에 생성된 동해선 파일은 Git에서 제외된 `data/`에 저장하고 로컬 Vite 개발 서버에서만 제공한다.
- 두 원본을 준비하고 프로젝트 루트에서 `python scripts/build-regional-ridership.py`를 실행한다. 운영 빌드에는 부산김해경전철 집계만 포함된다. 양쪽 모두 월별 하차를 해당 월의 일수로 나눈 값을 지도 원에 사용한다.

### 대구·대전·광주 승하차

- 대구 1~3호선은 [대구교통공사 월별 승차 CSV](https://www.data.go.kr/data/15060371/fileData.do)와 [월별 하차 CSV](https://www.data.go.kr/data/15060372/fileData.do)를 행·월 기준으로 연결한다. 94개 역, 2006년 1월~2026년 10월이다. 분리 집계된 환승역은 호선별로 표시한다.
- 대전 1호선은 [철도산업정보센터 월별 표](https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_org_cd=A010010025)의 22개 역, 2006년 3월~2026년 10월이다.
- 광주 1호선은 [철도산업정보센터 월별 표](https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_org_cd=A010010026)의 2004년 7월~2026년 9월과 [광주교통공사 일별 CSV](https://www.data.go.kr/data/15060048/fileData.do)의 2026년 10월을 사용한다. 출처가 바뀌면 역 팝업에서도 다른 출처 링크를 표시한다.
- 대전·광주 연도별 표를 `data/kric-regional-audit/<도시 ID>-YYYY-<페이지>.html`, 위 공공데이터포털 CSV를 같은 폴더의 `operator-<데이터 ID>`로 저장하고 `python scripts/build-city-ridership.py`를 실행한다.
- 대경선 8개 역은 동해선과 같은 코레일 원본에서 추출한다. `python scripts/build-regional-ridership.py`로 2024년 12월~2026년 10월 자료를 생성한다. 운영 빌드에서는 제외하며, 로컬 개발 화면에서만 표시한다.

노선과 역 데이터는 [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)에 기반하며 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)로 제공한다. 원본 압축 스냅샷, 질의문, 가공 코드와 보정 내역을 저장소에 함께 제공한다. 지도 출처 표시를 유지한다.

원본·검증 파일: `docs/data-samples/subway/`.
가공 스크립트: `scripts/build-subway-overlay.mjs`.

별도 대조 자료는 [서울교통공사 1~8호선 역사 좌표](https://data.seoul.go.kr/dataList/OA-22534/L/1/datasetView.do), 공공누리 제1유형(출처표시)이다. 지도에 이 CSV의 좌표를 덮어쓰지 않으며, 정확성 대조에만 사용한다. 우이신설선과 의정부경전철의 보정 근거 URL은 `station-corrections.json`에 있다.

## 재생성과 검증

### 수도권 역별 월간 승하차

- `seoul-ridership.json`은 수도권 23개 노선을 포함한다. 최초 자료는 2000년 1월이며, 23개 노선에 2026년 10월 수치가 있다. GTX-A는 공개 월별 원본을 확보할 때까지 승하차 원을 표시하지 않는다.
- [서울시 일별 교통카드 CSV](https://data.seoul.go.kr/dataList/OA-12914/F/1/datasetView.do)를 월별로 합산하고, [서울교통공사 월별 원본](https://www.data.go.kr/data/15138598/fileData.do)으로 과거 월을 채운다. 2007년 4분기 서울교통공사 파일의 소수 인원은 명 단위로 반올림한다. 공사별 개찰구 집계와 교통카드 집계의 출처는 선택한 월의 역 팝업에 표시한다.
- [철도산업정보센터](https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_fdate=2026&q_org_cd=A010010027)와 [인천교통공사 월보](https://www.ictr.or.kr/main/bbs/bbsMsgDetail.do?bcd=opendata&msg_seq=4103)를 사용한다. 인천 1호선의 2004년 공개 첨부는 연간 합계만 담고 있어 해당 월은 비워 둔다. 의정부경전철 2019년 9·10월 값이 반복되는 역은 10월을 비워 둔다.
- 공용 개찰구의 수치는 한 번 표시한다. 해당 역의 공용 노선에서 필터를 선택해도 같은 수치를 볼 수 있다. 월별 자료가 없는 역은 해당 월에 원을 띄우지 않는다.
- 기존 노선 스냅샷에서 역 점이 빠진 공항철도 디지털미디어시티역은 [국가철도공단 공개 좌표](https://www.data.go.kr/data/15041331/fileData.do)에 승하차 원을 표시한다.
- [코레일 광역철도 월별 파일](https://info.korail.com/info/selectBbsNttView.do?bbsNo=425&key=867&nttNo=26267)로 공개본의 과거 공백과 서해선 12개 역을 개발 화면에서 보완한다. 공개 데이터의 서해선은 서울시 원본에 있는 김포공항·부천종합운동장·원종 3개 역이다. 공공누리 제4유형 코레일 원본에서 가져온 수치는 운영 빌드에 포함되지 않는다.
- 재생성에는 Python 3.11 이상과 `openpyxl`, `xlrd`가 필요하다. 서울시 CSV를 `data/metro-ridership-audit/CARD_SUBWAY_MONTH_*.csv`, 서울교통공사 과거 월별 ZIP을 같은 폴더의 `seoul-legacy.zip`, 철도산업정보센터 연도별 전체 페이지를 `city-<기관 코드 끝 세 자리의 정수>-<연도>-<페이지>.html`로 저장한다. 인천 연도별 원본의 파일명과 게시물 번호는 스크립트에 기록돼 있다.

프로젝트 루트에서 `python scripts/build-metropolitan-ridership.py`를 실행한다. 코레일 파일을 확보한 개발 환경에서는 `--with-korail`을 붙이면 `data/seoul-ridership.local.json`도 생성한다. 2017~2026년 파일은 기존 동해선 생성과 동일한 `data/donghae-ridership-reference-YYYY.xlsx`를 사용하며, 과거 코레일 첨부는 `data/metro-ridership-audit/korail-<게시물 번호>-0.bin`으로 저장한다.

### 노선과 역 위치

프로젝트 루트에서:

```powershell
node scripts/build-subway-overlay.mjs
node scripts/build-subway-overlay.mjs --regional
node scripts/verify-subway-overlay.mjs
```

원본을 갱신할 때만 `node scripts/build-subway-overlay.mjs --download`를 실행한다. 네트워크가 필요하며, 수동 보정의 전제와 원본이 달라지면 오류로 멈추므로 보정 근거를 재검토해야 한다. 갱신 후 문서의 기준 시각과 검증 결과도 갱신한다.

브라우저 검증은 로컬 지도 서버와 Edge, Playwright가 필요하다. `scripts/verify-subway-overlay.mjs --browser`를 사용한다. Playwright 경로는 `PLAYWRIGHT_MODULE`로 지정할 수 있으며, 기본 경로는 프로젝트의 임시 `data/subway-browser/node_modules/playwright/index.mjs`이다.
