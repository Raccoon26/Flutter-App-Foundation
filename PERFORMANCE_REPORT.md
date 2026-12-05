# 성능

원본 Android Debug 에뮬레이터에서 재빌드 3,168→84회, 원본 iPhone 서명 Profile에서 시작 응답성 5회 평균 0.862초, 합성 피드 카드 최초 표시 중앙값 5.255초가 기록되었다. 마지막 수치에는 XCTest와 화면 인식이 포함된다. 원본 측정은 Foundation의 시간과 개선율에 합산하지 않는다.

Foundation에서는 AudioTimeline을 `ValueListenableBuilder<AudioProgress>`에 한정하고, 위젯 시험으로 반복 진행 갱신 중 상위 콘텐츠가 다시 빌드되지 않는 것을 확인한다. API는 인증 토큰과 URI가 동일한 진행 중 GET을 병합한다. 커뮤니티 복귀 시 회원 상태를 재확인하고 새 응답이 도착할 때까지 데이터를 유지한다. 사진 처리 Isolate, Drift 지연 실행, 계정별 키를 유지한다.

실제 Foundation iPhone의 Profile 시작/프레임/CPU/메모리, Android 장시간 실행 및 열·배터리는 측정하지 않았다.

## FOUNDATION-02

같은 오디오 위젯의 진행 상태 시험을 재사용해 진행 갱신이 상위 UI를 빌드하지 않는지 확인한다. 인증 GET은 토큰·URI 단위로 병합한다. 갤러리는 처리 Isolate와 400px 썸네일을 사용한다. 보호 다운로드는 최대 512 KiB 단위 전송과 검증을 사용하며 전체 파일 검증·재생 버퍼는 최대 25 MiB의 메모리를 사용한다. 신규 iPhone 시작 프레임, Android 장시간 부하와 비용 한도 적용의 전후 응답 시간은 계측하지 않았다.
