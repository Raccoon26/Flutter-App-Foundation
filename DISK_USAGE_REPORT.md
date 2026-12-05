# 디스크 사용량

2026-12-05 JST. macOS에서 `du -sk .`와 `df -k .`로 숨김 폴더와 볼륨을 포함해 기록했다. 다음 수치는 KiB 블록 할당량이다.

| 측정 시점 | 신규 프로젝트 | 볼륨 가용 공간 |
| --- | ---: | ---: |
| 초기 독립 체크아웃 | 132 | 95,489,884 |
| 플랫폼 빌드 중 기록 | 5,129,864 | 80,730,664 |
| 산출물 정리 후 | 4,175,156 | 84,622,316 |

선별 정리 합계는 3,547,092 KiB였다. 초기 중복 생성 337,632 KiB, iOS 중간 출력 568,376 KiB, 중복 APK 204,272 KiB, 재생성 가능한 Android intermediates 2,436,472 KiB, 합성 Workers 저장소 340 KiB를 제거했다. 전체 볼륨의 증감에는 SDK 관리 도구와 다른 로컬 활동도 포함된다.

정리 후 Git 메타데이터는 784 KiB였다. 작업 후보의 추적 파일은 377,167바이트, 구현·시험 코드와 스타일·HTML은 198,023바이트였다. 최종 정리 기록의 문서 추가로 추적 바이트는 소폭 늘어난다.

Flutter, Android SDK와 시스템 이미지, Android Gradle 배포본, JDK, Firebase CLI, 기존 Pub 캐시를 재사용했다. Foundation 전용 Gradle 작업 캐시 약 2,160,796 KiB, npm 다운로드 캐시 303,468 KiB와 설치 디렉터리 282,700 KiB를 유지했다. 최신 iOS Simulator 앱·비서명 Media Release, Community/Media Debug APK와 Media AAB 및 합성 시험 로그를 보존했다. 산출물의 SHA-256은 Git 제외 경로 `.local/artifact-sha256.txt`에서 확인할 수 있다.

Foundation의 추가 운영 서버 비용은 0엔이다. 공개 저장소 검증은 표준 GitHub-hosted 러너를 사용한다. [GitHub Actions 무료 범위](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

## FOUNDATION-02

작업을 시작할 때 체크아웃은 4,175,368 KiB였다. 이전 APK/AAB 및 iOS 파일과 Pub·Gradle·npm 캐시를 보존했다. Flutter/Xcode/JDK, Android SDK와 API 36 에뮬레이터를 재사용했다. 선택형 생성물은 하나의 임시 폴더에 두었다. 정리 결과는 체크포인트를 참조한다. 유료 서버 및 CI 옵션을 활성화하지 않았다.
