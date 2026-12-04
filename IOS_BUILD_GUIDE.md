# iOS 빌드

새 앱은 고유 Bundle ID, URL scheme 및 채널 네임스페이스를 사용한다. 생성기는 감지된 Apple 팀 식별자를 프로젝트 파일에서 제거한다. 실제 서명은 Xcode에서 따로 관리한다.

```sh
flutter pub get --enforce-lockfile
flutter build ios --simulator --debug --no-pub
flutter build ios --release --no-pub --no-codesign
plutil -lint build/ios/iphoneos/Runner.app/PrivacyInfo.xcprivacy
```

iOS 사진은 선택된 경우에만 설명 문구와 HEIF 채널을 넣는다. 오디오는 마이크 요청과 백그라운드 오디오를 추가한다. 플러그인의 SPM/Xcode 구성을 SDK 기준으로 생성한다. Apple 개인정보 매니페스트에 필요한 앱별 수집 내역과 원인 API를 검토한다. 서명, 합성·실제 API 설정 격리, 권한 거부, HEIF, 시스템 오디오 제어를 앱별로 시험한다.
