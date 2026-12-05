# 커뮤니티 앱

저장소 루트에 Node 24를 준비한 뒤 `npm ci`, `npm run build:api`, `npm run dev`를 실행한다. `community` 프로필을 생성하고 `flutter run --dart-define=FOUNDATION_LOCAL_DEMO=true`로 시작한다. Community 탭에서 `demo@example.invalid`처럼 합성 이메일을 입력한다.

합성 게시물을 작성하고 검색·댓글·좋아요·보관·알림함을 확인한다. 사진을 사용하면 합성 이미지만 선택한다. 업로드는 서버 검역과 권리 확인을 거치며 R2 URL을 직접 공개하지 않는다. 일반 회원과 직원은 [별도 인증](ADMIN_GUIDE.md)을 사용한다.

프로덕션 회원 가입, 푸시 전달, 게시물 편집과 댓글 답글의 완성 UI, 프로필 사진, 갤러리 편집은 각 앱이 추가해야 한다. Firebase Emulator 검증은 [서버 가이드](BACKEND_GUIDE.md)를 참조한다.

`CommunityRepository`로 서버 게시판 조회·발행과 초안을 새 UI에서 호출할 수 있다. `COMMUNITY_BOARDS=general,observations`처럼 보드를 설정하고 목록에 `board`, `tag`, `q`, `order`, 커서를 사용한다. 생성된 글의 원래 `Idempotency-Key`를 재전송에 유지한다. 수정에는 조회에서 받은 ETag를 `If-Match`로 전달한다. 글과 댓글을 숨기거나 삭제한 뒤 검색·첨부·알림 경로가 차단되는지 확인한다.
