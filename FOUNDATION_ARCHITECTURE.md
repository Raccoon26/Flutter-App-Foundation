# Foundation 아키텍처

`tools/create-app.py`가 Flutter SDK에서 새 네이티브 셸을 만든 뒤 선택한 여러 소스 디렉터리를 생성물에 합친다. 생성물의 Git 이력, 빌드 및 데이터는 이 저장소에서 분리한다. 재생성은 새 출력 경로를 지정한다. 공개 인터페이스는 [카탈로그](MODULE_CATALOG.md)에 정리되어 있다.

```mermaid
flowchart LR
  C[Core and local notes] --> D[Drift SQLite]
  T[Community] --> C
  T --> S[Secure documents]
  P[Photos] --> T
  A[Audio] --> C
  A --> S
  S --> D
  T --> W[Local Workers API]
  U[Admin web] --> W
  W --> DB[D1]
  W --> R2[Optional R2]
  W -. local only .-> F[Firebase Emulator]
```

Core는 경로·스크롤·폼 상태를 분기별로 보존하는 GoRouter 셸과 Riverpod 상태를 제공한다. HTTP 연결은 Community 화면 생명주기에 묶인다. 재접속 시 API가 현재 회원 상태를 다시 확인하며, 유효한 세션에서 새 목록을 받을 때 기존 목록을 유지한다. 오디오 타임라인 구독과 사진 작업 Isolate는 각 기능에 국한된다.

Workers의 회원과 직원은 별도 자격·세션·테이블을 사용한다. D1 스키마와 R2 바인딩은 로컬 실행 옵션으로 조합한다. 각 기능이나 인증 제공자를 도입할 때 해당 앱의 실제 공급자 설정, 보안 검토, 마이그레이션과 출시 시험이 필요하다.
