# 새 프로젝트 생성

Template Repository의 **Use this template**로 새로운 소스 저장소를 만들거나 권한 있는 작업 환경에서 이 저장소를 내려받는다. 새 저장소가 필요한 경우 이름과 소유자가 정해진 뒤 생성한다. Flutter 3.50.1 SDK를 PATH에 두고, Python 3.9 이상을 사용한다. Windows에서 Python 시작 명령이 다르면 `py -3`, Flutter 경로가 필요한 경우 `--flutter C:\sdk\flutter\bin\flutter.bat`를 지정한다.

```sh
python3 tools/create-app.py ../learning-demo --name learning_demo \
  --app-id dev.example.learning --preset offline --language ko --locales ko,ja,en
python3 tools/create-app.py ../community-demo --name community_demo \
  --app-id dev.example.community --preset community --color '#546AA9'
python3 tools/create-app.py ../media-demo --name media_demo \
  --app-id dev.example.media --preset media --tabs home,audio,settings
```

각 경로는 사전에 존재하지 않아야 한다. 생성 경로에서 `flutter pub get --enforce-lockfile`, `flutter analyze`, `flutter test`를 수행한다. iOS/Android의 개별 구성과 빌드 절차는 [iOS](IOS_BUILD_GUIDE.md) 및 [Android](ANDROID_BUILD_GUIDE.md)를 참조한다. 커뮤니티와 미디어의 실제 실행은 각 데모 가이드를 따른다.

SDK와 다운로드 캐시는 공유할 수 있다. 각 앱의 데이터와 미디어, 서명, API, WebAuthn RP, Firebase, D1/R2, 키, 백업과 푸시 환경은 새로 지정한다. 새 저장소의 네이티브 채널, 권한, 데이터 분리와 앱별 Provider 인증 경계를 출시 전에 다시 검사한다.
