# 제3자 의존성과 고지

Foundation 자체 코드에는 별도 오픈소스 라이선스를 지정하지 않았다. 공개 접근과 별도로, 코드를 재사용하는 사람은 권리자에게 적용 가능한 권한을 확인한다. 독립적으로 설치하는 제3자 라이브러리에는 각 공급자의 라이선스가 적용된다.

| 의존성 | 현재 직접 의존성의 고지 |
| --- | --- |
| Flutter/Dart와 Flutter 공식 패키지 `go_router`, `path_provider`, `image_picker`, `material_ui`, Flutter test/lints | Flutter Authors, BSD-3-Clause. 각 설치 패키지의 LICENSE 참고 |
| Riverpod, Drift, image, just_audio, audio_service, audio_session | MIT. 설치된 패키지의 Remi Rousselet, Simon Binder, Brendan Duncan, Ryan Heise 및 기고자 고지 참고 |
| flutter_secure_storage | BSD-3-Clause, German Saprykin 및 기고자 |
| cryptography, Android Media3·Guava | Apache-2.0. 설치된 LICENSE·NOTICE를 배포 검토에 포함 |
| React/React DOM, Vite, Rolldown, SimpleWebAuthn, Miniflare, Workers runtime types | npm 잠금의 MIT |
| TypeScript, workerd 및 sharp | Apache-2.0. 작업 플랫폼에 따라 개발 도구의 libvips LGPL-3.0-or-later 또는 결합 고지가 추가됨 |
| jpeg-js와 전이 dependency | BSD-3-Clause. npm lock의 전이 라이선스에 0BSD, ISC, CC0-1.0 및 MPL-2.0 등 포함 |

정확한 버전·무결성은 `package-lock.json`과 `mobile/locks/`에 있다. npm 잠금에 기재된 런타임/개발/플랫폼별 메타데이터와 설치된 Dart 패키지의 LICENSE를 조사했다. iOS 플러그인은 Flutter가 생성하는 SPM/프레임워크 의존성을 확인한다. Android Gradle은 생성 앱의 resolve된 라이브러리 기준으로 고지와 네이티브 라이브러리를 재확인한다. Firebase Emulator CLI와 Chromium은 로컬 검증 도구이며 저장소나 앱에 버전별 바이너리를 넣지 않는다.

배포하는 바이너리에는 최종 platform별 그래프와 플러그인의 고지를 보존해야 한다. 여기 기록된 일부 직접 의존성만으로 최종 배포의 라이선스 검토를 대체할 수 없다. 실제 서비스의 법적 약관·개인정보 정책은 서비스별 검토를 거친다.

## FOUNDATION-02

새 네이티브 Firebase SDK와 npm 직접 의존성을 추가하지 않았다. Photo·Protected·Full Media 잠금은 기존 패키지 조합을 해석해 저장했다. 설치 파일의 `image_picker 1.2.4`(Flutter BSD 계열), `just_audio 0.10.6`(MIT), `flutter_secure_storage 11.2.0`(BSD-3-Clause), `cryptography 2.9.0`(Apache-2.0)의 고지를 대조했다. 실제 앱에서 Firebase Messaging/APNs를 추가할 때 플랫폼 SDK와 최종 배포 고지를 그 앱에서 확인한다.

마무리 단계에서 `push`에만 FlutterFire `firebase_core 5.2.0` 및 `firebase_messaging 17.1.0`을 추가했다. Pub 패키지 고지는 BSD-3-Clause다. Android/iOS에서 해결되는 Firebase 네이티브 SDK와 전이 고지는 실제 앱의 배포 산출물에 따라 수집한다. [Firebase Messaging 패키지 고지](https://pub.dev/packages/firebase_messaging)
