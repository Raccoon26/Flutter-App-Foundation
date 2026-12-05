# Foundation 아키텍처

`tools/create-app.py`는 새 목적지에 Flutter 네이티브 셸을 만든 뒤 선택한 소스·패키지·권한을 조합한다. 앱의 시작 위젯과 데모 화면은 바꿀 수 있다. 헤드리스 기능은 UI의 레이아웃을 읽지 않는다. [디자인 교체](DESIGN_CUSTOMIZATION_GUIDE.md)

~~~mermaid
flowchart LR
   UI[앱 화면과 탐색] --> Store[SQLite 및 보안 저장]
   UI --> Repo[CommunityRepository]
   UI --> Photo[Photo 처리와 LocalGallery]
   UI --> Player[FoundationPlayer 및 Recorder]
   Repo --> Net[ApiClient]
   Auth[MemberSession 또는 앱 인증] --> Net
   Download[ProtectedDownloads] --> Net
   Net --> Worker[Workers API]
   Worker --> D1[D1]
   Worker --> R2[선택 사설 R2]
   Admin[React WebAuthn] --> Worker
   Worker --> Outbox[선택 푸시 작업]
~~~

서버는 회원·직원 세션을 분리해 검증한다. 글 가시성은 상세·검색·첨부·알림과 푸시 확인에서 재사용한다. 보호 미디어는 앱 세션·권리·R2 객체 버전이 맞는 범위만 스트리밍한다. 다중 관리자 승인, 기록, 동결된 스냅샷은 변경 뒤 증거를 보존한다.

앱의 SQLite와 파일, 보안 저장소, Native 채널, 백업과 테스트 데이터는 앱 단위로 분리한다. 자세한 공개 진입점은 [모듈 카탈로그](MODULE_CATALOG.md)를 참조한다.
