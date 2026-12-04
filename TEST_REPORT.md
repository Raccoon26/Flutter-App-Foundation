# 검증 보고

| 범위 | Foundation 증거 |
| --- | --- |
| 조합 생성기 | 사진·커뮤니티 역순 선택, 표시 이름의 달러 문자, 선택하지 않은 오디오 의존성·권한 제외 확인 |
| npm 잠금, TypeScript, API 빌드, 관리자 웹 번들 | 로컬 통과. Node 24 및 `npm ci` |
| API 및 백업 | Miniflare D1/R2 권한·검역·삭제·예산, AES-GCM 백업·저널 등 Node 시험 8건 통과 |
| Flutter 오프라인 | 저장소 계정 분리, UI·탭·지역화, Golden 3건 통과 |
| Flutter 커뮤니티 | 공통 3건 + 전송 2건 + 합성 사진 1건 + 계정·앱·레코드 암호화 경계 1건 통과 |
| Firebase | Auth Emulator 가입·미인증 차단·이메일 검증·D1 앱 세션 교환 1개 시나리오 통과 |
| Flutter 미디어 | 공통 3건 + 합성 WAV와 타임라인 재빌드 2건 + 암호화 경계 1건 통과 |
| 관리자 WebAuthn | Chromium 가상 패스키 등록, 로그인, 대시보드 및 로그아웃 통과. 표준 RP ID가 되도록 루프백 이름을 `localhost`로 수정 |
| iOS Simulator | iOS 27.2 iPhone 17e 오프라인 프로필 빌드·설치·실행·메모 화면 확인. 번들 개인정보 매니페스트 검증 |
| iOS unsigned Release | Media 프로필 ARM64 빌드 성공. `Runner.app` 개인정보 매니페스트 검증 |
| Android | API 36 에뮬레이터에서 Community 합성 로그인 후 화면 및 Media 재생 컨트롤 확인. Community/Media ARM64 Debug APK와 Media AAB 생성. Community APK ZIP/ARM64 ELF 16KB와 Media AAB의 `PAGE_ALIGNMENT_16K` 확인 |
| 공개 코드 검사 | 추적 파일 검사 및 Gitleaks. Miniflare와 전이 WebSocket을 업데이트한 뒤 개발·런타임 전체 npm 감사 0건 |

Flutter 시험은 고유 9개이며 세 프로필에서 16회 통과했다. Node 시험은 API 6건과 백업 2건이다. Firebase와 Chromium 통합은 별도 실행이다. 로컬 XCUITest 예제는 문법 검사 범위다.

원본 Flutter 241건, API·저장소 87건, 합성 서버 5건, iPhone XCTest 핵심 사례 5건은 기준 기술의 증거다. 신규 패키지와 권한·앱 식별자 변경으로 새 실기기·공급자 동작을 별도 검증한다. 실제 사진을 다시 촬영하는 시험은 진행하지 않았으며 합성 이미지 시험과 네이티브 빌드를 별도로 기록한다.
