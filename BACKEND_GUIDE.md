# 백엔드

```sh
npm ci
npm run typecheck
npm run build:api
npm run dev
curl --fail http://127.0.0.1:8787/v1/ready
npm test
```

`tools/local.mjs`는 Miniflare Workers, D1 및 R2를 루프백으로 실행한다. 모든 로컬 상태는 `.local/worker`에 보존한다. 앱 스키마를 선택할 때 `tools/runtime.mjs`의 `community`, `photos`, `admin`을 지정한다. 사진에는 커뮤니티가 필요하다. 마이그레이션 시작 파일은 `server/*.sql`이다.

선택적 Firebase 검증은 승인된 기존 Firebase CLI로 `firebase emulators:start --only auth --project demo-foundation-auth --config firebase.local.json`을 실행한 뒤 `node tools/firebase-smoke.mjs`를 실행한다. 이 경로는 합성 이메일만 받아 D1용 앱 세션으로 교환한다. 필요할 때 `FOUNDATION_FIREBASE_EMULATOR=1 npm run dev`를 사용한다. 운영 Firebase 키를 로컬 예제에 넣지 않는다.

새 앱에서 Workers 서비스 이름, D1, R2 바인딩과 배치 실행은 독립적으로 정의한다. 제공된 실행 스크립트는 로컬 전용이며 호스팅 배포 및 실제 공급자 리소스를 만들지 않는다.
