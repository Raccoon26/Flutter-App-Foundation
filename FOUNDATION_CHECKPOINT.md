# FOUNDATION-02 재개 기록

2026-12-05 JST. 브랜치는 `dev/foundation-02-complete-reusable-modules`, 기반 HEAD는 `b40b4f85f0e39751b77016084be922520869f151`이다. 시작 시 작업 트리는 깨끗했고 로컬·원격 main과 Public Template 설정을 확인했다. 현재 HEAD와 변경은 `git rev-parse HEAD`, `git status --short --branch`로 확인한다. 원본은 `6a688386f6c5204d2b276058554a42805d3463df`를 읽기 전용으로 사용했다.

Foundation-01 PR #1 헤드 `b687210887a2ea93ddf25a708dcc42278f5be84e`와 CI `47360881054`, main CI `47362724359`는 모두 성공했다. 기기 식별자와 원본 시험 자료를 옮기지 않았다. 이전 증거는 `.local/FOUNDATION_CHECKPOINT.md`, `.local/artifact-sha256.txt`에 있다.

독립 사진·갤러리와 셸, Auth/세션, 보호 미디어/다운로드, 커뮤니티 쓰기와 가시성, 푸시 계약, 직원 역할·승인, 문의·쿼터, 격리 백업을 구현했다. 원본 125개 ID와 실제 소스 비교는 REUSE_COVERAGE_MATRIX.md에 기록했다. 로컬 API·백업 14건, Firebase Emulator 인증·삭제, Chromium WebAuthn, 생성기 2건이 통과했다. 각 Flutter 구성의 분석·시험 자료는 `.local/foundation02-*.log`에 있다. iOS Simulator 및 Android API 36에서 독립 사진을 설치·실행했다.

D1 연쇄 변경 수 비교와 R2 조회 인자 순서를 수정해 회귀를 통과했다. 다섯 Flutter 앱의 일반 시험 A 4·B 6·C 9·D 7·E 9회와 opt-in Firebase REST 어댑터 시험 1건이 통과했다. iOS ARM64 비서명 Release 및 Android AAB에서 16KB를 확인했다. 개발 플래그를 켠 ARM64 Release AOT에서 합성 로그인과 Emulator 표식이 검출되지 않았다. 작업 산출물과 해시는 `.local/foundation02-artifacts/`에 보존한다. 운영 자격·실기기·미완료 기능은 감사표 기준이다.

다음 시험 하나는 **공개 PR 후보의 정확한 헤드 CI**다. 아래 명령을 실행한다. 워크플로의 `head_sha`가 PR 헤드와 같고 API and repository, Flutter and Android, iOS unsigned build가 모두 성공해야 한다.

~~~sh
curl -fsS 'https://api.github.com/repos/Raccoon26/Flutter-App-Foundation/actions/runs?branch=dev%2Ffoundation-02-complete-reusable-modules&event=pull_request'
~~~

## 마무리 작업

2026-12-05 JST. 작업은 PR #2의 검증 헤드 `7caeeda64726e83daa36769e2c7074c6474eb7bd`에서 재개했다. 기반 CI `47462659892`의 이전 결과와 원본 SHA는 보존한다.

iPhone 17e Simulator에서 합성 AAC의 실제 재생, 로컬 Worker 권리 철회 시 중단·캐시 삭제, 네이티브 임대 만료 및 세션 종료 시 폐기를 통과했다. 보호 오디오, 푸시 권한과 FID, 제공자 삭제 재시도, 공지·운영 UI, 공급자 사용량 조정 및 보관 정책을 PR #2의 같은 브랜치에 통합한다. 물리 iPhone은 페어링되었고 로컬 네트워크 연결은 끊겨 있었다.

현재 재개 시험 하나는 **Firebase Emulator의 첫 삭제 실패 후 제공자 계정 폐기**다. Node 24와 기존 Firebase CLI를 사용해 아래 명령을 실행한다. 첫 시도는 모의 503으로 보류되고 앱 세션은 즉시 폐기되어야 한다. 두 번째 예약 처리에서 Emulator 계정 로그인 실패, 큐 제거를 확인한다.

~~~sh
npm run build:api && /Users/kawauso/Desktop/Project-Soramaru/.local/sdk/firebase/node_modules/.bin/firebase emulators:exec --only auth --project demo-foundation-auth --config firebase.local.json 'node tools/firebase-smoke.mjs'
~~~
