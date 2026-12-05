# FOUNDATION-02 재개 기록

2026-12-05 JST. 브랜치는 `dev/foundation-02-complete-reusable-modules`, 기반 HEAD는 `b40b4f85f0e39751b77016084be922520869f151`이다. 시작 시 작업 트리는 깨끗했고 로컬·원격 main과 Public Template 설정을 확인했다. 현재 HEAD와 변경은 `git rev-parse HEAD`, `git status --short --branch`로 확인한다. 원본은 `6a688386f6c5204d2b276058554a42805d3463df`를 읽기 전용으로 사용했다.

Foundation-01 PR #1 헤드 `b687210887a2ea93ddf25a708dcc42278f5be84e`와 CI `47360881054`, main CI `47362724359`는 모두 성공했다. 기기 식별자와 원본 시험 자료를 옮기지 않았다. 이전 증거는 `.local/FOUNDATION_CHECKPOINT.md`, `.local/artifact-sha256.txt`에 있다.

독립 사진·갤러리와 셸, Auth/세션, 보호 미디어/다운로드, 커뮤니티 쓰기와 가시성, 푸시 계약, 직원 역할·승인, 문의·쿼터, 격리 백업을 구현했다. 원본 125개 ID와 실제 소스 비교는 REUSE_COVERAGE_MATRIX.md에 기록했다. 로컬 API·백업 14건, Firebase Emulator 인증·삭제, Chromium WebAuthn, 생성기 2건이 통과했다. 각 Flutter 구성의 분석·시험 자료는 `.local/foundation02-*.log`에 있다. iOS Simulator 및 Android API 36에서 독립 사진을 설치·실행했다.

D1 연쇄 변경 수 비교와 R2 조회 인자 순서를 수정해 회귀를 통과했다. 다섯 Flutter 앱의 일반 시험 A 4·B 6·C 9·D 7·E 9회와 opt-in Firebase REST 어댑터 시험 1건이 통과했다. iOS ARM64 비서명 Release 및 Android AAB에서 16KB를 확인했다. 개발 플래그를 켠 ARM64 Release AOT에서 합성 로그인과 Emulator 표식이 검출되지 않았다. 작업 산출물과 해시는 `.local/foundation02-artifacts/`에 보존한다. 운영 자격·실기기·미완료 기능은 감사표 기준이다.

다음 시험 하나는 **공개 PR 후보의 정확한 헤드 CI**다. 아래 명령을 실행한다. 워크플로의 `head_sha`가 PR 헤드와 같고 API and repository, Flutter and Android, iOS unsigned build가 모두 성공해야 한다.

~~~sh
curl -fsS 'https://api.github.com/repos/Raccoon26/Flutter-App-Foundation/actions/runs?branch=dev%2Ffoundation-02-complete-reusable-modules&event=pull_request'
~~~
