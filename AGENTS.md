# Workspace Rules

## 프론트엔드 빌드 검증

- `frontend/public/data`에 정적 데이터 파일이 약 5만 개(약 450 MB) 있어 `npm --prefix frontend run build` 실행 시 `dist/data` 삭제·재복사만으로 약 50초가 소요됩니다.
- 일반적인 코드·스타일 수정 후 검증할 때는 `npm --prefix frontend run build` 대신 **`npm --prefix frontend run build:check`** (`tsc -b && vite build --mode check`) 또는 `npm --prefix frontend run lint`를 사용합니다.
- `npm --prefix frontend run build`는 실제 배포 산출물(`frontend/dist`) 갱신이 명시적으로 필요할 때만 실행합니다.
