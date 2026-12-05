# 설정

| 설정 | 입력 |
| --- | --- |
| Dart 패키지와 표시 이름 | `--name`, `--label` |
| iOS Bundle ID·Android Application ID 및 네이티브 채널 | `--app-id`에 신규 역도메인 ID. 개별 관리가 필요한 앱은 생성 이후 플랫폼 ID, 채널과 키 저장 범위를 함께 재검토 |
| 언어와 테마 | `--language en|ja|ko`, `--locales`, `--color '#RRGGBB'` |
| 시작 화면과 탭 순서 | `--tabs home,community,settings` 등. 생성된 `lib/project.dart`에서 페이지 빌더 경로 확장 |
| 플랫폼 | `--platforms ios,android` 또는 단일 플랫폼 |
| 선택 기능 | `--preset offline|community|media` 또는 `--features community,photos,audio` |
| 합성 API | 디버그에서만 `--dart-define=FOUNDATION_LOCAL_DEMO=true`. Simulator의 127.0.0.1 또는 Android의 10.0.2.2 |
| 프로젝트 API | `FOUNDATION_API_ORIGIN`으로 HTTPS 설정. 실제 인증 교환과 서비스에서의 검증을 별도로 구현 |
| Firebase·Workers·관리자·푸시 | 각각 별도 설정. [Backend](BACKEND_GUIDE.md), [Admin](ADMIN_GUIDE.md) 및 [보안](SECURITY_GUIDE.md)에 기술된 구현·보류 범위 참고 |

SQLite 경로는 앱 샌드박스와 식별자를, 보호 레코드 키는 앱·계정·레코드를 사용한다. 새 앱에 기존 DB 또는 Keychain 접근 그룹을 복사하지 않는다. `FoundationConfig`의 지역화 문자열과 UI는 프로젝트별 확장 지점이다. 법적 문구는 각 서비스에 맞춰 별도 검토한다.

## Auth 및 보호 기능

`community,photos,auth`는 선택형 Firebase 로그인 페이지를 연결한다. 기본값에는 키·원격 호스트가 없다. 모바일 `FOUNDATION_API_ORIGIN`과 `FOUNDATION_FIREBASE_API_KEY`, Worker의 `FIREBASE_PROJECT`, `FIREBASE_API_KEY`, 필요 시 `TERMS_VERSION`을 구성한다. API 키는 공급자 프로젝트 설정이며 서명 비밀은 Worker 안에 보관한다. 디버그에서는 모바일 `FOUNDATION_FIREBASE_EMULATOR=true`와 로컬 서버의 Emulator 설정을 함께 지정한다.

보호 API는 `PROTECTED_MEDIA=1`, 사설 `PROTECTED_BUCKET`, PKCS8 Ed25519 `MEDIA_SIGNING_KEY`(base64), `MEDIA_KEY_ID`, `MEDIA_ISSUER`, `MEDIA_POLICY`를 요구한다. 앱에는 검증용 공개키만 넣는다. [백엔드](BACKEND_GUIDE.md)
