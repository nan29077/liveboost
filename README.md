# 라이브부스트

라이브커머스 셀러가 방송을 홍보할 광고 상품을 비교하고, 원하는 일정에 광고를 신청하는 로컬 웹앱입니다.

```powershell
Set-Location -LiteralPath 'E:\프로젝트\라이브 부스트'
npm.cmd ci
npm.cmd run dev
```

Node.js 24 이상이 필요합니다. [로컬 라이브부스트](http://127.0.0.1:3095)를 열어 서비스 안내를 보고, 셀러 계정을 만들어 광고를 신청할 수 있습니다. 로그인 화면의 체험 셀러·운영자 계정으로 모의 검수 흐름도 확인할 수 있습니다.

```powershell
npm.cmd run typecheck
npm.cmd run build
```

로컬 데이터는 `.data/liveboost.sqlite`에 저장합니다. 가입, 광고 신청, 일정, 슬롯과 체험 검수를 확인할 수 있습니다. 결제와 외부 매체 집행은 구현 계획에 포함되어 있습니다.

- [프로젝트 기획 기록](docs/PROJECT_CONTEXT.md)
- [클로드 인수인계서](docs/CLAUDE_HANDOFF.md)
- [GitHub 저장소](https://github.com/nan29077/liveboost)
