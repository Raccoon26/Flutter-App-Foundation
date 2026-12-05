# 소스 출처

기준은 [Raccoon26/Project-Soramaru 커밋](https://github.com/Raccoon26/Project-Soramaru/commit/6a688386f6c5204d2b276058554a42805d3463df) `6a688386f6c5204d2b276058554a42805d3463df`이다. 원본 [PR #19](https://github.com/Raccoon26/Project-Soramaru/pull/19), [PR CI](https://github.com/Raccoon26/Project-Soramaru/actions/runs/47327200712) 및 [main CI](https://github.com/Raccoon26/Project-Soramaru/actions/runs/47328516588)는 원본 검증으로 분류한다. 저장소 소유자가 권리를 보유한 자체 개발 코드의 선별·변형 및 공개 게시를 승인했다. 제3자 코드의 권한과 고지는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 기록한다.

| 원본 경로 또는 기술 | Foundation 경로 | 판단 및 변경 |
| --- | --- | --- |
| `apps/mobile/lib/network/api_client.dart` | `mobile/features/network/lib/features/network.dart` | 전송·연결 재사용·취소 구조 추출. 경로·주소·인증 공급자·응답을 일반화 |
| `apps/mobile/lib/photos/processing.dart` | `mobile/features/photos/lib/features/photo_processing.dart` | Isolate, 리사이즈·재인코딩, 방향·메타데이터 제거. 정책과 네이티브 채널 네임스페이스를 설정 |
| `apps/mobile/lib/audio/offline_rights.dart` | `mobile/features/protected-media/lib/features/rights.dart` | Ed25519와 시간 역행 확인 알고리즘을 추출. 키·발급자·정책 설정. 운영 발급 및 스트리밍 연동은 추가 작업 |
| `apps/mobile/ios/Runner/AppDelegate.swift` | `native/ios/AppDelegate.swift` | ImageIO HEIF와 AV 오디오 일부. 기능별 소스 선택, 앱·서명·원본 전용 경로 제거 |
| `apps/mobile/android/app/src/main/kotlin/dev/soramaru/bootstrap/MainActivity.kt`, 같은 경로의 `StudioAudio.kt` | `native/android/` | 선택한 HEIF, AudioService와 Media3. 생성 앱 채널과 패키지로 치환, 원본 전용 URL 제거 |
| `services/api/src/photo-format.ts` | `server/photo-format.ts` | 중립적인 검역 검증 코드 추출 |
| 앱 셸, 게시판, 로그인, 플레이어, 알림, 저장소 및 운영 기반 | `mobile/core/`, 기능 UI 및 `server/`, `tools/archive.mjs`, `admin/` | 원본의 설계와 검증 포인트를 참고하여 일반 앱 계약과 중립 UI로 구현. 원본 D1·앱 식별자와 사용자 설정 미이전 |
| 원본 XCUITest·Android 에뮬레이터·Actions | `DEVICE_AUTOMATION_GUIDE.md`, `.github/workflows/ci.yml` | 시험 구조를 참고했다. 원본 실기기 계정, 장치 및 서명 설정 제외 |

원본 앱 이름·팬클럽 도메인·회원증 및 혜택·아티스트 전용 발행 정책·회원/기기·보호 미디어·로고·스탬프·서명·운영 자격·독점 약관은 포함하지 않는다. 합성 사진은 테스트 코드로, 합성 오디오는 주파수로 새로 만들었다. 추적된 Golden은 시드 색상을 시험하기 위해 작성한 작은 이미지다.

원본 서버의 전체 복원·미디어 권리 운영, 실제 로그인과 푸시 공급자, 출시 서명, 접근성·실기기 검증 증거는 원본에 보존한다. 새 앱의 호환성·권한·데이터·공급자 검증은 새 구성으로 다시 진행한다.

## FOUNDATION-02

원본의 인증 JWT, 글 가시성, 보호 미디어 임대, 푸시, 승인, 작업 임대와 독립 복구 설계를 고정 SHA에서 읽어 비교했다. 신규 `server/{firebase,protected,push,admin-actions,member-services,cost}.ts`, `mobile/features/{auth,gallery,protected-media,push,recording}`의 추가 파일과 `tools/snapshot.mjs`는 Foundation에 맞춰 새로 작성했다. 원본 코드에서 이미 승인되어 이전된 Photo·네이티브·Network·OfflineLease의 변경은 위 표에 포함된다. 신규 이미지, 음원, 운영 데이터, 응용 서비스명·서명·키 파일은 추가하지 않았다. [원본 대조](REUSE_COVERAGE_MATRIX.md)

마무리 단계의 메모리 기반 `FoundationProtectedAudio`, 공지·모더레이션 API, Firebase 폐기 큐, FID 수명주기, 공급자 사용량 대사와 아카이브 보존 정책은 이 저장소에서 작성했다. 새 미디어 시험은 실행 시 생성한 합성 AAC와 HEIF를 사용한다. 원본 Project-Soramaru의 데이터, 서명 자료와 자산은 포함하지 않았다.
