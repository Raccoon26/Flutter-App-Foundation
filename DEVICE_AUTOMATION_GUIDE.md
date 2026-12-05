# 기기 자동화

Flutter 위젯과 Golden은 생성된 프로젝트의 `test/`에서 실행한다. `StatefulShellRoute` 탭과 폼의 Semantics ID를 기본으로 사용한다. 각 앱에서 `foundation.tab.<route>`, `foundation.note`와 해당 기능 ID를 자동화 계약으로 관리한다.

Simulator는 `xcrun simctl install <simulator> build/ios/iphonesimulator/Runner.app`, `xcrun simctl launch <simulator> <Bundle-ID>`로 검사한다. 기본 화면에서 캡처할 경우 `simctl io <simulator> screenshot`을 사용한다. XCUITest는 생성 앱에 Runner UI Test Target을 한 번 추가하고 `native/ios/FoundationUITests.swift`를 포함한다. 탭 왕복과 메모 보존, 앱 시작 계측, 실패 캡처 예제를 제공한다. 대상의 테스트 설정에서 화면 식별자를 환경 변수로 바꿀 수 있다. 원본의 Profile 실행 도구와 실기기 스크립트는 해당 앱의 본인 서명·합성 서버에 묶여 있어 이 저장소에 포함하지 않는다.

Android는 프로젝트가 소유한 AVD와 `adb -s <emulator> install`을 사용한다. 실패 시 해당 앱의 PID 또는 태그로 로그를 제한한다. OS 권한과 실제 마이크·잠금 화면은 별도 기기 시험으로 관리한다. 장치 식별자, 스크린샷, 로그, `.xcresult` 전체는 로컬 증거 경로에 두고 확인된 수치만 문서에 기록한다.

```sh
python3 tools/android-smoke.py --serial emulator-5562 \
  --app-id dev.example.community --preset community
```

ADB 도구는 지정한 에뮬레이터의 대상 앱만 조작하며 루프백 API와 합성 이메일을 사용한다.

새 네이티브 조합에는 Photo 전용, Recording 전용 및 Playback 전용 생성물을 검사한다. 실제 기기는 신규 Bundle/Application ID의 카메라· 마이크·청취·잠금·Bluetooth 동작에 사용하고, 합성 이미지와 시뮬레이터 통과 기록은 해당 범위의 근거로 사용한다.
