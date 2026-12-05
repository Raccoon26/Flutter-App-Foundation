# 원본 기술 재사용 감사

원본 커밋 `6a688386f6c5204d2b276058554a42805d3463df`의 마스터와 전수 감사에서 ID 125개를 대조했다. 범위는 양 끝을 포함한다. 분류는 Foundation에 적용한다. 원본의 시험 범위는 [시험 보고서](TEST_REPORT.md)에 기록한다.

| 원본 근거 | Foundation에서 대조한 코드 | 확인 사항 |
| --- | --- | --- |
| FLUTTER_REUSE_GUIDE, MASTER_REQUIREMENTS, FINAL_REQUIREMENTS_AUDIT | `mobile/core`, `mobile/features`, `tools/create-app.py` | 셸과 선택 기능을 일반화했다. 세부 상태는 아래 표에 있다. |
| APP_PERFORMANCE_OPTIMIZATION_REPORT, 원본 `api_client.dart`, `playback.dart` | `network.dart`, `player.dart`, `audio.dart`, `store.dart`, `photo_processing.dart` | GET 병합, 연결, 취소, 저장 지연, 오디오 진행 영역, 사진 Isolate. 장시간 계측 대기. |
| SECURITY_AUDIT_REPORT, `services/api/src/{firebase,visibility,writes,offline-rights,push}.ts`, `apps/admin/server/{auth,approvals}.ts` | `server/{firebase,identity,community,protected,push,staff,admin-actions}.ts` | 앱 세션, D1 가시성, 서명 임대, 푸시 대상 검증과 관리자 승인. 공급자 및 운영 검증 대기. |
| IOS_NATIVE_COMPATIBILITY_REPORT, 원본 `AppDelegate.swift`, `MainActivity.kt`, `StudioAudio.kt` | `native/`, `recording.dart` | ImageIO·Android HEIF, 앱별 채널, AAC 녹음·파일 분할. 변경 앱에서 실기기 검증 대기. |
| DISASTER_RECOVERY_GUIDE, `tools/{chunk-backup,media-backup,recovery-journal}.mjs` | `tools/{archive,snapshot}.mjs` | D1 사본과 객체의 격리 복구 및 삭제·숨김·철회 저널. 대규모·지속 보존 자동화 미구현. |
| INTEGRATED_COST_MODEL, `services/api/src/{cost,provider-usage,jobs}.ts` | `server/{cost,community,worker}.ts` | 설정된 저장·요청 한도, 비상 모드. 공급자 사용량 대사와 통합 장기 모델 미구현. |

## 125개 요구사항

| ID | 분류 | Foundation 근거와 남은 범위 |
| --- | --- | --- |
| ENV-01–02, ENV-05–07 | 의도적인 프로젝트 전용 제외 | 원본 경로, 운영 서비스, 보호 자료와 압축 원본. |
| ENV-03–04, ENV-08–10, ENV-12–13 | 일반화 완료 | 환경 격리, 자격·비용 금지, 체크포인트, PR 헤드 기준. |
| ENV-11 | 부분 구현 | Python과 Flutter 경로가 플랫폼 중립적이다. Windows 실행은 대기. |
| BOOT-01–05 | 일반화 완료 | Flutter 셸, 선택 Miniflare 스키마, CI와 로컬 시험. |
| APP-01, APP-03, APP-05, APP-07–09 | 의도적인 프로젝트 전용 제외 | 명칭·수익화·콘텐츠 채널·탭·운영 방식을 앱에서 정한다. |
| APP-02, APP-06 | 일반화 완료 | iOS·Android Flutter 및 en/ja/ko 기본, 외부 AI 호출 없음. |
| APP-04 | 부분 구현 | 글·사진·음성 기능 구성 가능. 음성 게시물 연결은 남아 있다. |
| UI-01–03, UI-05 | 의도적인 프로젝트 전용 제외 | 기존 참조 자산·디자인. |
| UI-04 | 실기기 검증 대기 | 복수 셸과 언어, 최종 앱의 보조 기술과 방향 검증. |
| FEED-01 | 일반화 완료 | 앱별 보드, 태그, 검색 조건. |
| FEED-02–03 | 일반화 완료 | 키셋 순서, 소유자 편집·삭제, 갱신 충돌·가시성. |
| FEED-04–05 | 부분 구현 | 글·사진의 상한과 개수 제한. Grapheme 및 앱별 개수 정책은 남아 있다. |
| FEED-06 | 일반화 완료 | 계정별 작성 텍스트 자동 저장. 첨부·태그 복원은 앱 확장. |
| FEED-07, FEED-10 | 일반화 완료 | 댓글·답글, 수정·삭제와 좋아요. |
| FEED-08, FEED-11 | 미구현 | 사진 댓글, 공유와 인용의 범용 모델. |
| FEED-09 | 의도적인 프로젝트 전용 제외 | 기존 스탬프와 아티스트 권리. |
| FEED-12–15 | 부분 구현 | 글 신고, 차단·숨김, 일본어 검색과 글 저장. 댓글·사용자 신고, 언어별 색인, 사용자·태그 저장은 남아 있다. |
| CONTENT-01, CONTENT-08 | 의도적인 프로젝트 전용 제외 | 전용 콘텐츠 편성과 티켓·굿즈 승인 링크. |
| CONTENT-02–03, CONTENT-05 | 부분 구현 | 독립 갤러리·앨범·뷰어와 재생 목록·보호 다운로드. 서버 앨범과 음원 발행 카탈로그는 남아 있다. |
| CONTENT-04, CONTENT-07 | 미구현 | 서버 최근 열람 및 공지 발행. |
| CONTENT-06 | 일반화 완료 | 소유자별 컬렉션과 글 가시성. |
| AUDIO-01–03, AUDIO-06 | 일반화 완료 | 헤드리스 로컬·HTTPS 플레이어와 재생 목록·위치·속도·반복·셔플. |
| AUDIO-04, AUDIO-07, AUDIO-09 | 실기기 검증 대기 | 백그라운드·오디오 세션·AAC와 파일 가져오기. 잠금·통화·Bluetooth·마이크 실기기 검증. |
| AUDIO-05 | 부분 구현 | Ed25519 임대, AES-256-GCM 부분 저장과 검증. 앱의 보호 플레이어 소비 경로는 남아 있다. |
| AUDIO-08 | 의도적인 프로젝트 전용 제외 | 공식 아티스트 전용 녹음·업로드 승인. |
| AUDIO-10 | 완전 이전 | 장치 인코딩 방식. 서버 유료 인코더 비사용. |
| NOTIF-01–02, NOTIF-04–05 | 부분 구현 | 댓글 알림·읽음, 토큰·재시도, 글 대상 확인과 APNs 형식. 반응·신규 음원 알림과 OS 설정·세분화 선택은 남아 있다. |
| NOTIF-03 | 의도적인 프로젝트 전용 제외 | 배지·카드·팬클럽 이벤트. |
| MEMBER-01, MEMBER-05–08 | 부분 구현 | 이름, 컬렉션, 전체 세션 폐기, 차단·숨김. 아바타·자기소개·활동·기기 목록과 차단 UI는 남아 있다. |
| MEMBER-02–04 | 의도적인 프로젝트 전용 제외 | 회원증·수집 보상·기념 카드. |
| MORE-01–02, MORE-04–05 | 부분 구현 | 문의·답변·FAQ, 최근 인증 후 삭제. 외부 삭제 웹과 앱별 설정·고지는 남아 있다. |
| MORE-03 | 외부 자격 및 승인 대기 | 약관 버전 동의 구현. 앱 정책 검토·승인 필요. |
| STAFF-01, STAFF-03–05, STAFF-11 | 의도적인 프로젝트 전용 제외 | 팬클럽 발행자, 디자인과 보상 도구. 공통 공지·앨범 관리 UI는 미구현. |
| STAFF-02 | 실기기 검증 대기 | 공용 녹음·파일 가져오기. 마이크·기기 시험 필요. |
| STAFF-06–10 | 부분 구현 | WebAuthn·역할·초대·독립 승인, 조회·운영 비용·문의·복구. 댓글·미디어 관리와 운영 복구 UI는 남아 있다. |
| TECH-01–02 | 일반화 완료 | Riverpod·GoRouter와 로컬 Workers·D1·선택 R2. |
| TECH-03 | 외부 자격 및 승인 대기 | Firebase 검증과 FCM 계약. 운영 Firebase·APNs 확인 필요. |
| TECH-04–06 | 부분 구현 | Cron 임대·푸시 outbox, React/TS WebAuthn, SQLite. 예약 공지, 배포 설정 및 외부 연동이 남아 있다. |
| COST-01, COST-09 | 일반화 완료 | 유료 운영 미개시, 공급자 한계와 미디어 권리 경계. |
| COST-02–08, COST-10 | 부분 구현 | 저장·호출 상한과 경고. 실제 공급자 사용량 대사, 가격 모델, 직접 업로드는 남아 있다. |
| SEC-01 | 일반화 완료 | 검증 이메일·프로젝트·서명, D1 세션과 약관. |
| SEC-02–08 | 부분 구현 | 역할·독립 승인·복구·검역·속도 제한·토큰 격리. 외부 삭제·직접 업로드·보안 운영 일부가 남아 있다. |
| SEC-09 | 일반화 완료 | 로컬 자격·자산 제외, 출처 기록 및 Git 검사. |
| SEC-10 | 외부 자격 및 승인 대기 | UGC·삭제 정책과 앱스토어 검토. |
| DEV-01, DEV-03, DEV-05 | 일반화 완료 | 증거·환경·SHA·변경 영향 및 상태 기록. |
| DEV-02, DEV-04 | 부분 구현 | 로컬 변경 시험과 헤드 CI. 최신 GitHub·기기 상태는 체크포인트 기준. |

## 앱별 적용

| 앱 | 활용 가능한 모듈 | 별도 개발과 출시 검증 |
| --- | --- | --- |
| 星空ひろば | Auth·Community·Photo/Gallery, 댓글·좋아요·태그·일본어 검색, 차단·신고, 알림함, Admin, 비용·백업 | 천문 자료·분류·이벤트·관측지·광고. 새 Firebase/APNs, 신고 운영, 카메라·미디어 정책과 16KB 시험. |
| 한국어 학습 앱 | 오프라인, 탐색·지역화, SQLite, Audio·녹음 선택, 재생 위치 | 학습 자료·문제·진도 모델. 음원 권리와 오프라인·Bluetooth 시험. |
| ポケット天文台 | 오프라인·탐색·SQLite, 화면 상태, 언어 | 관측·수집·게임 규칙, 세이브 복구·접근성·실기기. |
| 星空観測 | Photo/Gallery, HEIF·권한, 원본/변환, 로컬 파일·언어 | 천체 위치, 장시간 촬영, 이미지 스태킹. 새 카메라·대용량 파일·기기 처리 시험. |

### 마무리 범위 변경

AUDIO-05의 메모리 기반 네이티브 소비자를 추가하고 서버 철회와 임대 만료를 실제 Simulator에서 확인했다. NOTIF-04/05 및 TECH-03의 FlutterFire 권한·FID·설정 이동과 인증된 딥링크 처리를 구현했다. CONTENT-07의 공지 초안·발행·예약·철회와 STAFF-07의 댓글·미디어·FAQ 운영 화면을 추가했다. SEC-08의 제공자 계정 폐기는 내구성 있는 앱 삭제 트랜잭션과 별도의 재시도 작업으로 연결했다. COST의 공급자 사용량 대사 인터페이스와 SEC-07의 보존 자동화를 구현했다. 실제 공급자·물리 장치의 출시 검증과 추가 앱별 도메인 차이는 PRODUCTION_INTEGRATION_CHECKLIST.md에서 확인한다.
