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

## FOUNDATION-02 변경 시험

| 경계 | 결과와 환경 |
| --- | --- |
| 생성기 및 선택 조합 | PASS. macOS Flutter 3.50.1. 역순 조합, A–E 권한·패키지, 앱 ID·플랫폼별 최소 OS 설정. |
| 화면과 저장소 | PASS. Bottom/Rail이 동일 SQLite 데이터를 표시했다. 기존 Golden 유지. |
| 독립 갤러리 | PASS. 합성 이미지 변환, 공개 사진·썸네일·비공개 원본 분리, 앨범과 삭제. |
| Firebase 및 D1 | PASS. Auth Emulator 가입·이메일 확인·비밀번호 재설정·제공자 갱신·앱 세션 회전·삭제. 모의 RSA/JWK로 운영 프로젝트·무서명·만료·비활성·약관·재인증·철회 확인. |
| Community/API | PASS. D1/R2 기존 검역·접근 시험 및 보드·일본어 검색·If-Match·숨김·댓글 삭제·사진 키 재전송. |
| 보호 미디어 | PASS. D1/R2 권리·Range·철회 및 Flutter 암호화 부분 재개·시계 역행·만료·계정 격리. |
| 관리자 및 지원 | PASS. Chromium 가상 패스키 및 대시보드. D1 직원 역할·자기 승인 거절·최근 인증·문의 접근·답변. |
| 푸시 | PASS. Miniflare 모의 FCM HTTP v1/APNs 계약, 재시도, 숨김 대상 차단. |
| 백업·비용 | PASS. 격리 스냅샷의 중복 객체 제거·별도 저널 head·삭제 표식·철회·세션 초기화. 요청 예산의 인증 경계. |
| iOS·Android 사진 | PASS. iOS 27.2 Simulator 독립 사진 앱 설치·기동과 Privacy Manifest. Android API 36 Emulator 독립 사진 APK 설치·기동과 ZIP 16KB 및 권한. |
| 기기 사진 재시험 | 합성 소스와 새 앱 빌드만 수행했다. 기존 HEIF 변환과 플러그인 기준 증거를 보존한다. 실제 촬영·제한 접근은 실기기 검증 대기다. |
| 이전 증거 | REUSED PASS. Foundation-01 PR/main 빌드, iOS 오프라인 앱과 원본 기기 자료는 당시 SHA와 환경의 근거다. |

로컬 Node 14건 중 새 시험은 6건이다. Flutter는 기존 고유 9건과 추가 고유 4건이다. Firebase·Chromium 통합과 Python 생성기 2건은 별도 집계한다. 운영 Firebase·FCM/APNs·기기 서명과 Windows는 로컬 결과에 포함하지 않는다.

### 추가 로컬 결과

A 4·B 6·C 9·D 7·E 9로 일반 Flutter 시험 총 35회. 별도 Dart Firebase Emulator REST 어댑터 시험 1건을 통과했다. iOS ARM64 비서명 Release와 매니페스트 통과. Android Community Release AAB와 Photo Debug APK의 ARM64 ELF 16KB를 확인했다. APK ZIP 정렬 및 AAB의 PAGE_ALIGNMENT_16K를 확인했다. 합성 인증 플래그를 켠 Release AAB의 AOT에서 합성 로그인 및 Emulator 표식을 찾지 못했다. npm 감사 취약점은 0건이었다. 각 산출물의 SHA-256은 Git에서 제외된 `.local/foundation02-artifacts/SHA256SUMS`에 있다.

## 마무리 검증

- 생성된 보호 플레이어를 iPhone 17e Simulator와 Android API 36 Emulator에서 실행했다. 로컬 Worker/R2의 합성 AAC 재생, 서버 권리 철회 후 재생 중단과 암호화 캐시 제거, 임대와 세션 종료를 확인했다.
- 새 사진/녹음 조합의 iOS Simulator에서 합성 HEIF를 앱 네임스페이스의 ImageIO 채널로 처리했다. 카메라·사진 권한, 마이크와 백그라운드 선언을 생성기로 확인했다. 물리 장치 카메라·마이크는 앱 출시 검증으로 남겨 둔다.
- 로컬 Firebase Emulator에서 첫 제공자 폐기 요청을 503으로 실패시킨 뒤 대기열 재시도와 실제 Emulator 계정 삭제를 확인했다. 보관 정책은 합성 스냅샷으로 계획·실행·손상 보호를 검증했다.
- Chromium 가상 WebAuthn으로 관리자 로그인, 공지 발행, 로그아웃을 확인했다. API 시험에는 공지 예약·철회와 권한, 모더레이션, 공급자 대사, FCM 모의 전송이 포함된다.
- Windows는 최종 PR의 Windows generator 작업으로 생성·설정만 검증한다. Native SDK가 필요한 실제 푸시 전송·APNs 자격, 앱 서명, 물리 장치 장시간 백그라운드 재생과 Android 실기기는 앱별 검증 범위다.
