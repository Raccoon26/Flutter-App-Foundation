# FOUNDATION-01 재개 기록

- 기준 커밋은 Raccoon26/Project-Soramaru의 `6a688386f6c5204d2b276058554a42805d3463df`다. 원본은 Git 객체 읽기에 사용했다.
- 2026-12-04 JST에 신규 저장소 `codex/foundation-01`에서 작업했다. 기반 main은 `2ac2d73e2d06128d762e4427e723c62401707834`다.
- 신규 최소 앱, 커뮤니티, 사진, 오디오, 로컬 Workers, 관리자 웹과 백업 도구를 구현했다. 원본 CI는 출처 증거로 관리한다.
- 마지막 통과는 Miniflare D1/R2·권한·백업 8건, TypeScript, 관리자 번들, Flutter 오프라인 3건이다. 로컬 로그는 `.local/`에 있다.
- 현재 코드·문서·워크플로는 미커밋 상태다. Apple 비서명 빌드, Android 산출물과 최신 헤드 CI는 확인 중이다.
- 다음 시험 하나는 커뮤니티의 Flutter 조합 검증이다. 새 앱에서 `flutter test --no-pub --reporter expanded`를 실행하여 저장소, UI·Golden, API 전송 및 합성 사진 시험 6건이 모두 통과해야 한다.
