# 모듈 카탈로그

| 모듈 | 경로와 공개 진입점 | 의존성·지원·권한 | 사용과 검증 |
| --- | --- | --- | --- |
| Core·Navigation·UI | `mobile/core/lib/app.dart`의 `FoundationConfig`, `FoundationApp`, `FeaturePage` | Flutter, Riverpod, GoRouter, Material UI, Flutter localizations. iOS/Android, 서버와 권한 불필요 | 탭과 페이지 빌더를 설정한다. 오프라인 화면·탭·언어·Golden 검증. 전체 VoiceOver·TalkBack 및 서버 딥링크 승인은 앱별 검증 |
| Storage | `mobile/core/lib/store.dart`의 `FoundationDatabase` | Drift, path_provider, SQLite. 앱 저장소 | 소유자별 초안 및 메모. v2 구조, 지연 연결 및 계정 격리 단위 시험 |
| Secure Storage | `mobile/secure/lib/features/vault.dart`의 `PrivateDocuments` | cryptography, flutter_secure_storage, Keychain/Keystore. 서버 불필요 | 클라이언트에서 앱 ID와 계정 ID를 지정한다. 실기기 키 마이그레이션·삭제 검증 필요 |
| Network | `mobile/features/community/lib/features/network.dart`의 `ApiClient`, `ApiTransport`, `IoApiTransport`, `ApiScope`, `TransferCancel` | Dart IO. Android 온라인 앱은 INTERNET 필요 | URI·헤더·토큰과 결과 모델 확장. 동일 GET 병합, 취소, 경로 격리 단위 시험 |
| Community·Local Auth | `mobile/features/community/lib/features/community.dart`의 `CommunityPage`; `server/identity.ts`, `server/community.ts` | Network, Storage, Secure 및 로컬 API. Firebase Emulator REST 선택 | 합성 로그인, 목록·태그·검색, 작성, 댓글, 좋아요, 신고·차단, 보관, 알림함. 관리자 미디어·삭제 검증은 서버 경계 시험 포함. 생산용 가입·재인증·푸시 미구현 |
| Photo | `mobile/features/photos/lib/features/`의 `processPicked`, `PhotoPolicy`, `selectPhotos`, `capturePhoto` | Community, image, image_picker, cryptography, ImageIO/Android 이미지 채널, 선택한 카메라·사진 접근 | 바이트·크기 한도, 방향 정규화와 메타데이터 제거, 합성 JPEG/PNG 파이프라인 및 서버 검증. HEIF·권한·고해상도 실기기 검증 필요 |
| Audio | `mobile/features/audio/lib/features/audio.dart`의 `FoundationPlayer`, `AudioTimeline`; `rights.dart`의 `OfflineLease`, `OfflineClock` | just_audio, audio_service, audio_session, Secure, iOS AVFoundation, Android Media3. 녹음 및 백그라운드 오디오 권한 | 자체 합성 샘플, 재생 상태, 암호화 오프라인 샘플, 네이티브 채널. 타임라인과 합성 오디오 시험. 보호 미디어 발급·다운로드 재개·철회 연동은 별도 구현 |
| Backend | `server/worker.ts`, `server/{core,community,media,admin}.sql`; `tools/runtime.mjs` | Node 24, Miniflare, Cloudflare Workers, D1, R2 선택 | `npm run dev`로 로컬 실행. 계정·게시판·검역·비용 예약·정리 및 기능 경계 통합 시험 |
| Admin | `admin/src/main.tsx`, `server/staff.ts` | React, Vite, SimpleWebAuthn. 로컬 API와 직원 자격 필요 | 별도 패스키 등록/검증, 신고, 회원 정지, 감사와 바이트 사용량. 생산 운영·다중 승인 확장 필요 |
| Backup·Cost | `tools/archive.mjs`, `server/community.ts`의 저장량 예약, `server/worker.ts`의 청소 작업 | Node 24 내장 암호화/SQLite, D1/R2 선택 | AES-GCM 아카이브·서명 검증·복원 저널 단위 시험. 공급자의 실비·운영 복원은 앱별 검증 |
| Testing | `mobile/*/test/`, `server/*.test.mjs`, `tools/*-smoke.*`, `.github/workflows/ci.yml` | Flutter Test, Node test, Miniflare, Xcode/Android 도구 | [시험 보고서](TEST_REPORT.md)와 [자동화 가이드](DEVICE_AUTOMATION_GUIDE.md) 참조 |

## 星空ひろば에서 사용하는 범위

Core, 앱 ID·키 격리, Community, Photo, 검색·태그, 신고·차단, 알림함, Workers/D1/R2, 관리자 도구, 비용 예약과 백업을 기반으로 삼는다. 천체/장비/촬영 조건, 위치·관측지, Astro-Events-JP 및 천문 검색, 천문 전용 화면과 광고는 새 도메인이다. 사진 장축·바이트 한도와 서버 검역을 함께 조정하고 촬영 GPS 공개 정책을 별도로 설계한다.

오프라인 한국어 학습 및 관측 도구는 Core·Storage에서 시작한다. 샘플 음성이나 듣기 과제가 있으면 Audio를 선택한다. 수집 게임의 수집/진행/게임 화면과 학습 콘텐츠는 프로젝트별 구현이다.
