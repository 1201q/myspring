# 지역 선택 경계

행정동별 통계 경계는 `dongs/`에 별도 보관합니다. 2026-10-01 행정동 light 경계를 시도별로 나누었으며, 주소의 법정동이 아니라 좌표 기반 행정동 배정에 사용합니다. 원본 commit과 SHA-256은 `dongs/source.json`, 재생성 명령은 `npm run build:dongs`입니다. SGIS·vuski/admdongkor 출처와 아래 라이선스를 동일하게 적용합니다. 단순화 경계로 경계 부근 오차가 있을 수 있으며 미배정 기록을 별도로 표시합니다. [구현·검증 안내](../../../docs/dong-statistics.md).

`regions-20261001.geojson`은 2026-10-01 시도 경계를 지역 재생 ID에 연결한 웹 지도용 파일입니다. 전남광주 통합 지역을 포함합니다. 화면 표시·클릭 선택에 사용하며 당시 행정구역 복원이나 사업장 통계 재분류에 사용하지 않습니다.

`sigungu/`는 같은 행정동 경계를 시군구(행정동 코드 앞 5자리)별로 합친 파일입니다. 일반구가 있는 시(예: 수원시)는 구별 피처와 함께 시 전체 피처(`kind: "si"`, 소속 코드는 `members`)를 하나 더 둡니다. 전남광주에는 통합 전 광주광역시의 5구(동구·서구·남구·북구·광산구)를 묶은 '광주 5구' 피처를 합성 코드 12200으로 둡니다. 행정 코드가 아니라 화면 묶음용입니다. 원본에 다시 접속하지 않고 `dongs/` 파일만으로 만들며, 재생성은 `frontend`에서 `npm run build:sigungu`, 파일 SHA-256은 `sigungu/source.json`에 기록합니다. 재생 화면의 시군구 선택·경계 표시에만 쓰고, 과거 행정구역 복원에는 쓰지 않습니다.

원본은 통계청 통계지리정보서비스([SGIS](https://sgis.kostat.go.kr))에서 공공누리 제1유형으로 개방한 행정동 경계를 가공한 [vuski/admdongkor](https://github.com/vuski/admdongkor)입니다. 가공 경계는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)으로 배포됩니다. [데이터 라이선스](https://github.com/vuski/admdongkor/blob/master/LICENSE-DATA)를 따르며 SGIS와 가공자 출처를 보존합니다.

원본 light 단순화 경계를 유지하고, 지역 ID/표시명을 추가했으며 WGS84 좌표를 소수점 6자리로 반올림했습니다. source commit, 원본 URL, 변환 내용, 파일 SHA-256은 `regions-source.json`에 기록합니다.

재생성: `frontend`에서 `npm run build:regions`. 특정 원본을 재현하려면 `REGION_BOUNDARY_COMMIT` 환경 변수에 `regions-source.json`의 commit을 지정합니다. 일반 빌드와 사용자 브라우저는 원본 저장소에 접속하지 않고 이 로컬 파일을 사용합니다.

## 학교 위치

`schools.geojson`은 2026-10-01 기준 전국 운영 초등학교 6,286곳, 중학교 3,316곳, 고등학교 2,402곳의 공개 좌표입니다. 원본 학교 ID, 이름, 학교급, 경도·위도를 사용하며 본교와 분교를 포함합니다. 개폐업 재생 시점과 별개인 스냅샷입니다. [한국교육시설안전원 전국초중등학교위치표준데이터](https://www.data.go.kr/data/15021148/standard.do)

CSV를 내려받은 뒤 저장소 루트에서 `python scripts/build-school-locations.py <CSV 경로>`로 갱신합니다. 원본이 UTF-8이면 `--encoding utf-8-sig`를 지정합니다.

## 대학교 위치

`universities.json`은 2025-11-26 교육부 주소기반 좌표 파일에서 학교구분이 대학·전문대학이고 학교상태가 기존·신설인 항목을 사용합니다. 학교코드·이름·캠퍼스·학제·도로명 주소와 원본 위·경도를 보존하며, 같은 좌표의 항목은 한 점에 묶습니다. [교육부 대학교 주소기반 좌표정보](https://www.data.go.kr/data/15138981/fileData.do)

2026년 10월 대학정보공시에서 확인한 광양보건대 폐교와 강원대·국립목포대·국립창원대·원광대 통합을 반영했습니다. 강원대와 별도 주소가 확인된 담양·거창·남해캠퍼스는 유지하고, 통합 전 중복 기관 항목을 제외했습니다. 이 파일은 해당 좌표 원본과 확인된 변동을 담은 스냅샷입니다. [교육부 2026년 10월 대학정보공시](https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=107515&lev=0&m=020402&s=moe)

교육부 원본 XLSX를 내려받은 뒤 저장소 루트에서 `openpyxl`이 설치된 Python으로 `python scripts/build-university-locations.py <XLSX 경로>`를 실행합니다.

## 문화시설

[한국문화정보원 문화역세권](https://www.bigdata-culture.kr/bigdata/user/data_market/detail.do?id=f41966cf-a563-40da-875c-5c317faee505) CSV를 받은 뒤 저장소 루트에서 `python scripts/build-culture-facilities.py <CSV 경로>`를 실행합니다. 생성된 `data/culture-facilities.local.geojson`은 로컬 개발 서버에서 읽습니다. 레이어의 기준일은 CSV의 `BASE_DE`를 따릅니다.
