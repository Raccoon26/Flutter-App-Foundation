# 모듈 의존성

| 프리셋 | 앱 구성 | 서버나 권한 |
| --- | --- | --- |
| `offline`, `minimal` | Core/UI/Navigation/Storage, 공통 시험 | Firebase, 네트워크 클라이언트, 사진·마이크·푸시 생략 |
| `photo` | Core + Photo + Gallery | 기기 사진 접근, 촬영은 선택. Auth·Community·서버 없이 동작 |
| `community` | Core + Network + Secure Storage + Community + Photo. Firebase Auth는 `--features community,photos,auth` | Backend·Admin은 별도 실행. 인터넷과 선택 사진 권한 |
| `media`, `local-media` | Core + Audio + Recording + Secure Storage | 기기 오디오, 선택 백그라운드·마이크. 인터넷과 인증 생략 |
| `protected` | Core + Auth + Network + Secure Storage + Protected Media | 앱 세션과 서버 권리 API. 화면이나 오디오 플러그인 없이 검증·다운로드 사용 가능 |
| `full-media` | Community·Photo/Gallery·Auth·Audio/Recording·Protected Media | 앱별 서버 구성 필요. 푸시 선택은 별도 |
| `--features playback` | Audio, Secure Storage. Recording 생략 | `--no-background-audio`를 지정하면 서비스·백그라운드 선언 제외 |
| `--features recording` | 공용 Native 녹음 채널 | 마이크. 플레이어·네트워크 생략 |
| `--features push` | 토큰 등록과 딥링크 검증 API, Network | 앱이 FCM/APNs SDK와 권한을 연동한다. |

빌드에는 선택한 기능의 Dart 파일, 플랫폼 코드와 권한을 추가한다. `foundation.json`의 `features`는 입력, `effectiveFeatures`는 자동 의존성을 포함한 목록이다. UI와 Storage는 현재 생성 앱의 공통 모듈이다. 기본 지역화는 en/ja/ko다. 각 프리셋에 대응하는 Pub 잠금 파일이나 호환 프리셋의 파일을 제공한다. 맞춤 조합은 앱에 잠금 파일을 별도로 보존한다.

Worker 로컬 런타임은 Community, R2 Photo, Admin, Protected Media, Push, Member Services 스키마를 선택적으로 적용한다. Inbox와 글 권한을 쓰는 푸시 서버는 Community를 요구한다.
