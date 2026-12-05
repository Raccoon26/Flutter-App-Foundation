# 최소 오프라인 앱

[생성 가이드](NEW_PROJECT_GUIDE.md)에서 `offline`을 선택한다. 실행 중 앱의 설정 화면에서 탭을 이동하고 Home에서 메모를 기록한다. 탭 복귀와 프로세스 재실행 후 메모를 확인한다. SDK와 Pub 잠금 설치가 끝난 뒤 디바이스의 네트워크를 끊어도 사용할 수 있는 구성이다.

오프라인 프로필에는 Firebase, 서버 연결, 사진, 오디오, 마이크, 보안 저장소 플러그인이 포함되지 않는다. 공개 네트워크로 이어지는 기능이 필요한 경우 앱 모듈을 별도로 추가한다.

`offline` 또는 `minimal`은 debug/profile/release Android 매니페스트에서 인터넷을 선언하지 않는다. `--design custom`과 로컬 DB만 사용할 수 있다. `photo`로 Gallery를 쓰거나 `local-media`로 기기 재생과 녹음을 추가한다.
