# Flutter-App-Foundation

선택한 기능만 포함하는 Flutter 시작점입니다. 오프라인 앱, 로컬 커뮤니티, 미디어 데모를 같은 소스에서 생성합니다. 앱 식별자, 데이터, 개발 자격은 생성한 프로젝트마다 독립적입니다.

```sh
python3 tools/create-app.py ../foundation-demo --name foundation_demo \
  --app-id dev.example.foundationdemo --preset offline --label "Foundation Demo"
cd ../foundation-demo
flutter pub get --enforce-lockfile
flutter run
```

Flutter 3.50.1, Python 3.9 이상이 필요합니다. API 및 관리자 검증에는 Node 24를 사용합니다.

| 구성이 필요한 경우 | 안내 |
| --- | --- |
| 새 앱 초기화와 설정 | [NEW_PROJECT_GUIDE](NEW_PROJECT_GUIDE.md) · [CONFIGURATION_GUIDE](CONFIGURATION_GUIDE.md) |
| 모듈 선택 | [MODULE_CATALOG](MODULE_CATALOG.md) · [MODULE_DEPENDENCIES](MODULE_DEPENDENCIES.md) |
| 데모 | [Offline](OFFLINE_APP_GUIDE.md) · [Community](COMMUNITY_APP_GUIDE.md) · [Media](MEDIA_APP_GUIDE.md) |
| 배포 전 검토 | [SECURITY_GUIDE](SECURITY_GUIDE.md) · [PROJECT_STATUS](PROJECT_STATUS.md) · [TEST_REPORT](TEST_REPORT.md) |
| 코드 출처와 고지 | [SOURCE_PROVENANCE](SOURCE_PROVENANCE.md) · [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md) |

저장소 소스에 별도 오픈소스 라이선스가 부여되어 있지 않습니다. 신규 앱에서 코드와 의존성을 재사용할 권한을 각각 확인하세요.

## FOUNDATION-02

새 앱에 필요한 기능만 선택한다. 기본 프리셋 외에 `photo`, `local-media`, `minimal`, `protected`, `full-media`를 제공한다. 기존 데모 화면은 교체할 수 있다. [새 프로젝트](NEW_PROJECT_GUIDE.md) · [디자인](DESIGN_CUSTOMIZATION_GUIDE.md) · [원본 감사](REUSE_COVERAGE_MATRIX.md) · [운영 통합](PRODUCTION_INTEGRATION_CHECKLIST.md)
