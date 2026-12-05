# 디자인 교체

`--design custom`으로 생성하면 앱 입구에 데모 셸을 연결하지 않는다. `lib/main.dart`에 앱의 `MaterialApp` 또는 `CupertinoApp`, 라우터, 지역화 리소스를 구성한다. `lib/project.dart`의 앱 ID와 옵션을 사용할 수 있다. `LocalGallery`, `CommunityRepository`, `ApiClient`, `FoundationDatabase`, `MemberSession`, `FoundationPlayer`는 각각 만들 수 있다. 서버 없는 앱은 요청 클라이언트를 초기화할 필요가 없다.

~~~sh
python3 tools/create-app.py ../sky-tool --name sky_tool --app-id dev.example.skytool \
  --preset photo --design custom --no-camera --language ja
~~~

`--design rail`은 하단 탐색 대신 왼쪽 탐색을 쓰는 예시다. 탐색 상태를 재사용하는 앱은 `FoundationConfig.shellBuilder`에서 `StatefulNavigationShell`을 감싸고, `pages`로 각 화면을 바꾼다. `theme`, `darkTheme`, `themeMode`로 색·글꼴·버튼·카드를 정한다. 메뉴, 전환, 애니메이션, 언어와 방향을 앱 요구에 맞게 구성한다.

~~~dart
final db = FoundationDatabase.local(project.storageNamespace ?? project.id);
final gallery = LocalGallery(Directory(appPrivateGalleryPath));
final photo = await processPhotoBytes(pickedBytes, namespace: project.id);
final entry = await gallery.save('Observations', photo);
~~~

인증 앱은 `MemberSession.client`를 데이터 계층에 주입한다. 계정이나 권리가 바뀌면 표시 목록과 이미지 캐시를 버리고 서버에서 다시 읽는다. 오디오 시간 UI만 `FoundationPlayer.progress`를 구독한다.

`core_test.dart`는 같은 저장 데이터를 하단 탐색과 Rail에서 표시하는지 확인한다. 독립 갤러리 시험은 화면이나 서버를 초기화하지 않고 공개용 변환 파일과 비공개 원본을 구분하는지 확인한다.

### 앱 연결

보호 오디오 화면에서 `MemberProtectedAudio.open`을 호출하고 멤버십 세션과 새 설치 UUID를 전달한다. 화면에는 필요한 상태만 표시하고 재연결 시 `onReconnect`를 호출한다. 계정을 종료하거나 제어기를 교체할 때 `close`를 사용한다. 기존에 내려받은 AAC는 디스크에 평문으로 저장되지 않는다.

푸시 UI는 앱에서 디자인한다. `FirebasePushPlatform.connect`에 명시적으로 해당 앱의 `FirebaseOptions`를 제공하고, 설정 화면의 선택에 따라 `lifecycle.enable`, `restoreOptIn`, `disable`을 호출한다. 알림 딥링크 대상은 서버에서 액세스를 확인한 뒤 앱 라우터에 전달된다.
