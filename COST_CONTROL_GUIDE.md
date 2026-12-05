# 비용 제한

로컬 Worker의 `MEDIA_BUDGET`, `MEDIA_DIMENSION`, `MEDIA_ITEM_CAP`은 데모 환경 값이다. 사진 예약량은 D1에서 확인하고 R2 검역과 승인 사이의 상태를 추적한다. 한도 테스트는 `server/community.test.mjs`에 있다. 페이지 크기와 요청 그룹별 rate limit도 서버가 계산한다.

앱별 사용자·보관 기간·이미지 해상도·쓰기 빈도를 근거로 예상 요청량과 저장량을 산정한다. 실제 Cloudflare/Firebase 요금, API 제한과 초과 처리 동작은 운영 전 공급자 문서에서 재확인한다. Foundation의 로컬 실행은 외부 운영 리소스를 사용하지 않는다.

CI는 공개 저장소의 표준 GitHub-hosted 러너로 구성한다. 로그, 종속성 캐시와 산출물의 계정 비용을 주기적으로 확인한다. [GitHub Actions 과금](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

`MEDIA_MEMBER_CAP`은 전역 `MEDIA_BUDGET`과 별개인 사용자별 바이트 제한이다. `COST_CONTROL=1`과 `DAILY_MEDIA_REQUESTS`, `DAILY_COMMUNITY_WRITES`를 사용하면 지정된 인증 요청당 D1 카운터 작업이 1회 추가된다. 일간 80%에서 관리자 대시보드에 경고가 생긴다. 비상 제한은 독립 승인 흐름이며 신원·삭제·지원 경로를 유지한다. Cloudflare 공급자 총량이나 청구 항목은 별도 대사와 모델이 필요하다. 공급자 강제 한도에 도달하면 내부 정책이 이를 우회할 수 없다.
