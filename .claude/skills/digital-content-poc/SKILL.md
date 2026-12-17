---
name: digital-content-poc
description: Windows에서 정리책방 전자책 판매 실습을 시작한다. Node.js 확인, 토스페이먼츠 테스트 키 안내, 서버 실행과 환불 실습 페이지 확인에 사용한다.
---

# 정리책방 실습 시작

1. `package.json`, `server.mjs`, `start-local.ps1`이 있는 정리책방 프로젝트 폴더를 찾고 `README.md`를 읽는다. 터미널 작업 폴더를 그 프로젝트로 설정한다.
2. PowerShell에서 `powershell -NoProfile -ExecutionPolicy Bypass -File .\start-local.ps1`을 실행한다. 스크립트는 Node.js 24 이상과 npm을 확인하고, 필요하면 `winget`으로 설치한다. 기존 `.env` 파일은 그대로 쓰고 파일이 없으면 `.env.example`을 복사한다.
3. `http://127.0.0.1:4600/health`에서 `app`이 `digital-content-poc`, `status`가 `ok`인지 확인한다. 사용자가 브라우저를 열어 달라고 하면 설치된 Ego Lite와 그 안내를 우선 사용한다.
4. 책방 `http://127.0.0.1:4600/`과 환불 시나리오 `http://127.0.0.1:4600/scenarios`를 알려 준다. 환불 시나리오 화면에서 사례별 실습 계정을 확인한다. 19,000원 테스트 결제를 진행하려면 README의 테스트 키 설정 순서를 안내한다.

테스트 결제에는 토스페이먼츠 주문서형·결제창형 키 `test_gck_`, `test_gsk_` 한 쌍만 쓴다. `TOSS_SECRET_KEY`의 값은 파일에 보관하고 대화, 명령 출력, 브라우저에 노출하지 않는다. 서버 설정을 바꾼 뒤에는 `start-local.ps1 -Stop`으로 서버를 종료하고 같은 시작 명령으로 다시 켠다. 자동 점검은 프로젝트 폴더에서 `npm.cmd test`를 실행한다.
