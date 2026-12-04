# 모듈 의존성

| 프로필 | Dart/네이티브 조합 | 서버 조합 |
| --- | --- | --- |
| `offline` | Core, Drift. 사진·오디오·보안저장 플러그인 없이 생성 | 생략 |
| `community` | Core, Secure, Network, Community, Photo. iOS 카메라/사진, Android 시스템 Picker 및 HEIF 채널 | Core+Community. 사진 시 Media, 운영 화면 사용 시 Admin |
| `media` | Core, Secure, Audio. 마이크, 백그라운드 오디오, Media3 | 로컬 데모는 생략 |
| `--features` | `community`, `photos`, `audio`를 조합. `photos`는 게시판과 함께 사용 | 서버·관리자 파일은 독립 실행 |

빌드 시 선택 모듈의 Dart 파일, Pub 의존성 및 권한만 추가한다. 각 표준 프로필은 `mobile/locks/`에 Pub 잠금 파일이 있다. 맞춤 프로필에서 처음 결정을 내린 후 생성 앱의 `pubspec.lock`을 검토해 보존한다. Server 쪽 npm 잠금은 공통이지만 `tools/runtime.mjs`에서 활성 스키마와 바인딩을 결정한다.
