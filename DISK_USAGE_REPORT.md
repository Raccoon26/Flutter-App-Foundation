# 디스크 사용량

2026-12-04 JST에 초기 독립 체크아웃의 블록 할당량은 132KiB, 같은 볼륨 가용 공간은 95,489,884KiB였다. 측정은 숨김 파일을 포함하여 `du -sk .`와 `df -k .`로 한다.

Flutter, Android SDK, Java, 설치된 Firebase CLI, Android API 36 시스템 이미지 및 Pub 다운로드 캐시를 기존 환경에서 사용했다. Git 이력, 사용자 데이터, SDK 사본, 개인 서명, 원본 검증 앱은 복사하지 않았다. Foundation의 임시 빌드, Node 설치 및 Gradle 캐시는 새 프로젝트에 둔다. 최종 수치와 정리 결과는 완료 시 측정한다.
