# 검증 보고

| 범위 | Foundation 증거 |
| --- | --- |
| npm 잠금, TypeScript, API 빌드, 관리자 웹 번들 | 로컬 통과. Node 24 및 `npm ci` |
| API 및 백업 | Miniflare D1/R2 권한·검역·삭제·예산, AES-GCM 백업·저널 등 Node 시험 8건 통과 |
| Flutter 오프라인 | 저장소 계정 분리, UI·탭·지역화, Golden 3건 통과 |
| Flutter 커뮤니티 | 공통 3건 + 전송 2건 + 합성 사진 1건 통과 |
| Firebase | Auth Emulator 가입·미인증 차단·이메일 검증·D1 앱 세션 교환 1개 시나리오 통과 |
| iOS 및 Android | 플랫폼 산출물과 앱 실행을 별도 확인 중 |

원본 Flutter 241건, API·저장소 87건, 합성 서버 5건, iPhone XCTest 핵심 사례 5건은 기준 기술의 증거다. 신규 패키지와 권한·앱 식별자 변경으로 새 실기기·공급자 동작을 별도 검증한다. 실제 사진을 다시 촬영하는 시험은 진행하지 않았으며 합성 이미지 시험과 네이티브 빌드를 별도로 기록한다.
