# 모듈 카탈로그

| 모듈 | 공개 진입점 | 동작 범위 |
| --- | --- | --- |
| Core/UI/Navigation | `FoundationConfig`, `FoundationApp`, `railShell` | 페이지, 테마·다크 모드와 셸 교체. 시작 위젯 전체 교체 가능 |
| Storage/Secure Storage | `FoundationDatabase`, `PrivateDocuments` | 지연 SQLite와 계정별 데이터. AES-GCM·Keychain/Keystore |
| Network | `ApiClient`, `IoApiTransport`, `ApiScope`, `TransferCancel` | GET 병합, 요청 취소, HTTP 재사용, 응답 제한, 전송 진행·Range |
| Auth | `FirebaseAuth`, `MemberSession`, `server/identity.ts` | 가입·이메일 확인·비밀번호 전환, 인증 교환, 세션 복구·회전·폐기, 최근 재인증과 약관·프로필·삭제 |
| Community | `CommunityRepository`, `CommunityPage`, `server/community.ts` | 게시판·댓글 수정/삭제, 태그, 키셋 페이지, 수동 초안, 좋아요·저장·신고·차단·숨김 |
| Photo/Gallery | `photo_processing.dart`, `photo_bridge.dart`, `LocalGallery` | 선택·촬영, 타입·장축·크기, 썸네일, 메타데이터 제거, 원본 별도 저장, 앨범/뷰어 예시 |
| Audio/Recording | `FoundationPlayer`, `FoundationRecorder` | 재생 목록과 재생 상태, 위치, 로컬·HTTPS, AAC, 파일 가져오기와 분할. 백그라운드·마이크 선택 가능 |
| Download/Protected Media | `ProtectedDownloads`, `OfflineLease`, `server/protected.ts` | 서명 임대, 계정/설치 격리, Range, 부분 재개, 바이트 검증 및 캐시 철회 |
| Notifications/Push | `/v1/inbox`, `PushRegistration`, `server/push.ts` | 읽음, 기기 토큰·암호화, 권한 검사, FCM·APNs 전송 계약과 재시도 |
| Member Services | `server/member-services.ts` | FAQ, 문의, 회원/직원 접근, 답변과 감사 |
| Backend/Admin/Cost | `worker.ts`, `staff.ts`, `admin-actions.ts`, `cost.ts`, `admin/src` | D1/R2 로컬, 별도 WebAuthn, 역할·초대·승인·감사, 바이트·요청 한도 |
| Backup | `tools/archive.mjs`, `tools/snapshot.mjs` | AES-GCM·서명·분할·체크섬, 객체 중복 제거, 복원 후 삭제·숨김·철회 유지 |
| Testing | `mobile/**/test`, `server/*.test.mjs`, `tools/*-smoke.*`, Actions | [변경 시험 및 기존 증거](TEST_REPORT.md) |

미완료 구현과 원본별 범위는 [재사용 감사표](REUSE_COVERAGE_MATRIX.md), 앱 준비 조건은 [운영 통합 목록](PRODUCTION_INTEGRATION_CHECKLIST.md)을 참조한다.
