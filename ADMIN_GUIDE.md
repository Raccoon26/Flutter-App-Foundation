# 관리자 웹

루프백 Worker 실행 후 루트에서 `npm exec -- vite --config admin/vite.config.ts --host 127.0.0.1 --port 8790`를 실행하거나 `npm run build:admin`으로 결과를 만든다. Vite CLI를 쓸 때 `admin`을 루트 경로로 지정한다.

```sh
npm exec -- vite admin --host 127.0.0.1 --port 8790
```

로컬 WebAuthn의 Origin과 RP ID는 `http://127.0.0.1:8790`, `127.0.0.1`이다. 첫 패스키 등록은 서버의 `.local/worker/admin-enroll.key`를 해당 브라우저에 직접 넣어 진행한다. 키와 실제 자격을 Git·로그·스크린샷에 남기지 않는다. 이후 직원 세션으로 신고 검토, 숨김, 정지, 감사와 사용량을 확인한다.

실제 HTTPS 운영 도메인, 직원 승인·복구 절차, 브라우저 및 인증기, 요청 감사와 다중 관리자 거버넌스는 서비스를 도입할 때 검증한다.
