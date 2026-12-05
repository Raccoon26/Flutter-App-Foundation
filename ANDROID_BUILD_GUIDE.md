# Android 빌드

Flutter 3.50.1, JDK 21, Android API 36, Build Tools 36.0.0, NDK 28.2.13676358을 사용한다. 앱 ID의 네임스페이스가 소스와 MethodChannel에 반영된다. Android 개발 서명은 프로젝트·기기 전용 경로로 관리한다.

```sh
flutter pub get --enforce-lockfile
flutter build apk --debug --no-pub --target-platform android-arm64
flutter build appbundle --release --no-pub --target-platform android-arm64
"$ANDROID_HOME/build-tools/36.0.0/zipalign" -c -P 16 -v 4 build/app/outputs/flutter-apk/app-debug.apk
```

AAB의 페이지 정렬 정보와 포함된 ARM64 ELF 로드 세그먼트도 각각 확인한다. Flutter 생성물의 개발 키는 로컬 테스트에 한한다. 실제 제출 빌드에는 별도 릴리스 서명과 백엔드 설정을 적용한다. 합성 로그인은 Debug에 한하며 루프백 및 에뮬레이터 호스트의 HTTP 예외도 Debug 매니페스트에만 있다.

`--application-id`, `--android-min`을 사용할 수 있다. 기능이 없는 생성물은 관련 권한을 추가하지 않는다. OFFLINE 디버그에서도 인터넷을 제거하므로 VM Service의 외부 연결에 의존하는 도구는 별도 디버그 구성에서 검증한다. 앱에 적용된 최종 매니페스트와 APK의 ZIP/ELF, AAB의 Alignment를 확인한다.
