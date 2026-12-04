# FOUNDATION-01 재개 기록

2026-12-05 00:00 JST. 작업 브랜치는 `codex/foundation-01`, 기반 main은 `2ac2d73e2d06128d762e4427e723c62401707834`다. 원본 기준 SHA는 `6a688386f6c5204d2b276058554a42805d3463df`이고 원본 작업 트리는 읽기 전용으로 사용했다. 다음 명령으로 현재 후보 SHA를 확인할 수 있다.

```sh
git rev-parse HEAD
git status --short --branch
```

마지막 모듈 변경은 보안 저장소의 계정·앱·레코드 검증과 관리자 루프백 RP 변경 및 기기 자동화 예제다. 마지막 성과는 Firebase Emulator와 Chromium 가상 WebAuthn, Flutter 16회 실행(고유 시험 9개) 및 Node 8건, iOS Simulator 오프라인 화면 및 iOS unsigned Media 확인다. `.local/`에 각 명령의 기록, 앱과 합성 캡처가 있다. 원본 시험 수는 Foundation 통과 수에 포함하지 않는다.

Android 에뮬레이터 Community·Media 스모크와 API 36 APK 및 AAB 16KB 검증을 마쳤다. 합성 DB와 중복 산출물을 정리했다. 전체 npm 감사의 WebSocket 의존성 문제를 패치한 후 검사를 재통과했다. 최신 PR 헤드의 필수 CI와 실제 병합 조건을 확인한다.

다음 시험 하나는 **최신 PR 헤드의 GitHub CI**다. 루트에서 `gh pr checks codex/foundation-01 --watch --interval 15`를 실행한다. API and repository, Flutter and Android, iOS unsigned build 3개가 동일한 PR 후보에서 성공해야 한다. 승인된 GitHub CLI와 동일한 PR 헤드를 사용한다. CI와 리뷰에 실제 차단이 없는 경우 병합 후보를 확인한다.
