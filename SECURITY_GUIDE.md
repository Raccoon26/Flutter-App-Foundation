# 보안

생성 시 앱마다 독자 Bundle/Application ID와 Keychain/Keystore 범위를 사용한다. `PrivateDocuments`는 앱·사용자·레코드를 AAD로 사용한다. 계정 키와 관련 앱 데이터 삭제 및 데모 세션 폐기는 실제 플랫폼에서도 검사한다.

네트워크 계층의 원격 주소 기본값은 없다. 합성 로그인은 `kDebugMode`와 명시된 앱 플래그, 그리고 로컬 Worker 모드를 모두 요구한다. 테스트 주소는 루프백만 허용한다. 스태프 세션과 회원 세션은 독립된 서버 권한이다.

사진은 크기·픽셀·포맷 확인과 재인코딩을 거친다. 미디어 스토리지는 권리를 검사한 API를 거쳐 접근하며 직접 공개 권한을 부여하지 않는다. 관리자 RPID, 암호화 키, Firebase, 원격 푸시, 서명, 운영 주소 및 백업을 앱 사이에 공유하지 않는다.

Foundation 구현 범위와 실제 출시 요구의 차이는 [프로젝트 상태](PROJECT_STATUS.md) 및 [카탈로그](MODULE_CATALOG.md)를 따른다. 새 프로젝트에서는 법적 문서, 운영 권리·보호 미디어, 실제 인증 및 삭제 정책을 서비스별로 검증한다.

개발 도구도 전체 npm 잠금 감사에 포함한다. Miniflare 전이 WebSocket 의존성은 패치 버전으로 잠갔다. [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
