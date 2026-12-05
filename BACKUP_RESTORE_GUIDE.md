# 백업과 복원

`tools/archive.mjs`의 `sealArchive`는 이름과 순서, 앱 범위, 크기에 바인딩된 AES-256-GCM 청크와 인증된 매니페스트를 만든다. `openArchive`가 순서와 크기, 서명과 인증 태그를 확인한 뒤 메모리에 반환한다. 지원 보관 크기는 256MiB까지다. `reapply`는 검증한 저널을 격리 복원 DB에 트랜잭션으로 적용한다.

```sh
node --test tools/archive.test.mjs
```

프로젝트별 키와 안전한 백업 위치를 준비하고 별도의 테스트 DB에서 계정 삭제, 세션 철회, 게시물 숨김이 살아 있는지 확인한다. 실제 D1 export, R2 인벤토리/동시 스냅샷, 내구 저널 운영 및 안전한 복원 전환은 각 앱의 운영 계획으로 추가한다. 운영 DB에 데모 절차를 그대로 실행하지 않는다.

`sealSnapshot`은 동결한 SQLite 사본과 객체 읽기 어댑터를 받아 같은 SHA-256의 객체를 한 번만 보존한다. `restoreSnapshot`에 독립 보관소에서 읽은 최신 저널 SHA-256을 전달한다. 백업과 저널을 확인한 뒤 새 경로에서만 복구하며, 세션·보류 승인·푸시 토큰을 폐기하고 SQLite 무결성과 외래 키를 확인한다. `restore.json`에 검증한 head 및 복구 파일이 기록된다. 자동 보존과 운영 D1/R2 반영, 주기와 RPO/RTO는 새 서비스에서 검증한다.

### 보관 자동화

`rotateSnapshot`은 서명된 생성 시각으로 세대 이름을 만든다. `pruneSnapshots`는 지정 앱의 서명된 세대 중 보존 개수보다 오래되고 보존 기간을 지난 항목을 선택한다. CLI는 기본적으로 계획을 출력한다. 적용 시에는 남길 세대를 먼저 복호화·검증한다. 이전 형식의 수동 보관본이나 다른 범위의 데이터는 별도로 관리한다.

~~~sh
node tools/backup-retention.mjs --directory /private/app-backup --scope dev.example.app \
  --keep 3 --max-age-days 30
~~~

실제 제거는 보호된 키 환경과 `--apply`가 필요하다. 회전·복구가 중단된 경로의 잠금이나 서명 불일치는 먼저 작업 진행 여부와 최신 백업을 확인한다. Firebase가 연결된 앱의 복구는 `firebaseProject`를 명시해 삭제 저널에서 제공자 폐기 큐를 이어갈 수 있다.
