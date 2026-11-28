# 라이브부스트 클로드 인수인계서

2026년 11월 28일 기준

| 항목 | 값 |
| --- | --- |
| 프로젝트 | 라이브부스트 LIVE BOOST |
| 로컬 작업 폴더 | `E:\프로젝트\라이브 부스트` |
| GitHub | [nan29077/liveboost](https://github.com/nan29077/liveboost) |
| Git 원격 | `origin` · `https://github.com/nan29077/liveboost.git` |
| 로컬 브랜치 | `main` |
| 로컬 포트와 주소 | `3095` · `http://127.0.0.1:3095` |
| 환경 | Windows · PowerShell · Node.js 24 이상 · npm |
| 앱 구조 | Next.js App Router · TypeScript · React · Node.js 내장 SQLite · 모의 PG 어댑터 |

사용자가 승인한 제품 방향과 이전 기획 수치는 [프로젝트 기록](PROJECT_CONTEXT.md)에 있다. 작업 전 저장소의 `AGENTS.md`를 읽는다. GitHub에 푸시할 새 커밋은 제목과 본문을 모두 한글로 작성한다. Codex와 클로드가 동시에 수정할 때는 먼저 `git status`를 확인하고 같은 파일의 동시 수정을 피한다.

## 실행과 확인

```powershell
Set-Location -LiteralPath 'E:\프로젝트\라이브 부스트'
npm.cmd ci
npm.cmd run dev
```

브라우저에서 [메인](http://127.0.0.1:3095)을 연다. `npm.cmd run typecheck`와 `npm.cmd run build`로 변경을 검증한다. 개발과 빌드는 별도 실행하며 이미 실행 중인 3095 포트의 서버를 재사용한다.

첫 버전의 타입 검사와 프로덕션 빌드를 통과했다. 데스크톱과 390px 모바일 브라우저에서 메인과 스크롤을 확인했다. 브라우저 가입에서 그립·인스타그램·기타 입력을 함께 저장했고, API 검증에서 재로그인, 계정별 접근 제한, 중복 신청 방지, 슬롯 복원, 모의 운영 검수와 성과 저장을 확인했다. 테스트 데이터는 `LIVEBOOST_DATA_DIR`을 `.data/verification`으로 설정해 격리했다.

GitHub 주소는 로컬 `origin`에 연결되어 있다. 작업 결과는 로컬 `main`에서 확인할 수 있다.

## 구현한 기능

- 메인 `/`에 전체 화면 이미지가 이어지는 다섯 섹션이 있다. 소개, 지원 플랫폼, 광고 상품과 월정액, 성과, 가입 안내 순서다. 스크롤, 우측 섹션 표시, 다음 안내 링크로 이동한다.
- `/signup`에서 이름과 이메일, 비밀번호로 가입하고 사용 중인 플랫폼을 복수 선택한다. 그립·클릭메이트·네이버·유튜브·틱톡·페이스북·인스타그램 등을 포함하며, 기타는 플랫폼명을 직접 입력한다.
- `/login`에서 재로그인할 수 있다. `/dashboard`에는 가입 시 선택한 플랫폼이 표시된다. 체험 셀러와 체험 운영자는 운영 흐름 점검용 계정이다.
- `/catalog`에 개별 광고 8종과 패키지 4종, `/membership`에 월정액 4종이 있다. 가격과 클릭 수는 기획안 기준이다. `/calculator`는 예상 구매, ROAS, 구매당 비용, 손익분기 전환율과 공헌이익을 계산한다.
- `/apply`에서 방송 플랫폼·주소·시작 시간·요청 사항·광고를 입력하거나 멤버십 슬롯을 배정한다. `/schedule`에서 신청과 성과를 보여준다. 대기 중에 취소하거나 체험 운영자가 반려하면 사용 슬롯을 복원한다.
- `/operations`에서 체험 셀러의 신청을 승인·반려하고, 예약·집행·완료 상태와 성과를 등록한다. 등록된 일반 셀러 데이터는 다른 셀러와 체험 운영자에게 노출하지 않는다.

## 코드와 데이터

- `src/components/landing.tsx`와 `src/app/styles.css`가 메인 섹션, 공통 스타일과 반응형 구성을 맡는다.
- `src/components/account.tsx`가 가입·로그인 화면을, `src/components/seller-center.tsx`가 광고 상품과 셀러·운영자 화면을 맡는다.
- `src/lib/catalog.ts`에 플랫폼, 상품, 가격, 슬롯 정책의 시안을 모았다. `src/lib/workspace.ts`는 공유 타입과 효율 계산을 제공한다.
- `src/app/api/workspace/route.ts`가 로컬 API 경계다. `src/lib/store.ts`가 가입, 해시 비밀번호, 세션, 신청과 슬롯 저장을 처리한다. `src/lib/media.ts`는 모의 예약 어댑터다.
- `.data/liveboost.sqlite`와 관련 WAL 파일은 Git에서 제외한다. 테스트에는 가상 셀러 정보를 사용한다.
- `public/visuals`의 WebP 5장은 기본 ImageGen으로 제작했다. 남색·코발트 조명의 한국인 라이브 셀러, 멀티 기기 방송 스튜디오, 광고 상품 촬영 세트, 광고 성과를 확인하는 셀러, 첫 방송을 준비하는 두 셀러를 각각 생성했다. 화면의 문구는 HTML로 유지한다.

## 2026-11-28 클로드 작업 (충전금·대시보드 고도화)

- 미리보기: 폴더의 `미리보기.bat` 더블클릭 → 3095 서버 실행 후 브라우저 자동 열림. `미리보기-종료.bat`으로 종료.
- 개발 서버는 `next dev --webpack`으로 실행한다. 이 경로(한글·공백 포함)에서 기본 Turbopack 개발 서버가 요청마다 다시 컴파일하며 브라우저를 무한 새로고침하는 문제가 있었다. 프로덕션 빌드는 기본 설정으로 통과한다.
- 로그인 화면의 테스트 계정 버튼: `최고관리자`(→ `/admin`), `라이브셀러`(→ `/dashboard`). 개발 모드에서만 동작하며 운영 빌드는 `LIVEBOOST_TEST_TOOLS=true`일 때만 켜진다. 역할 이름은 `operator` → `admin`으로 바꿨고 `/operations`는 `/admin/campaigns`로 이동한다.
- 공통 셸 `src/components/app-shell.tsx`: 왼쪽 메뉴, 하단 `메인으로`·`로그아웃`. 1023px 이하에서는 상단 바 + 서랍 메뉴 + 하단 탭바, 760px 이하에서 표는 카드 목록으로 바뀐다.
- 셀러 화면 `src/components/seller-center.tsx`: 대시보드(충전금, 지표, 다가오는 방송, 시작 가이드, 광고비 대비 매출 차트, 최근 내역), `/wallet` 충전·결제 내역·환불 요청·가상계좌 입금 시뮬레이션, 신청 시 충전금 예치, 견적 결제, 멤버십 충전금 구매, `/profile`.
- 관리자 화면 `src/components/admin-center.tsx`, 경로 `src/app/admin/[[...tab]]`: overview, campaigns, sellers(충전금 지급·차감), payments(PG 환불·요청 반려), ledger, products, integrations.
- 데이터: `src/lib/db.ts`(연결·`PRAGMA user_version` 마이그레이션), `src/lib/wallet.ts`(지갑·원장), `src/lib/billing.ts`(충전·승인·환불·웹훅), `src/lib/payments/`(PG 규격 `gateway.ts`, 모의 PG `mock-gateway.ts`, 선택 `index.ts`). API는 `/api/workspace`, `/api/mock-pg`(모의 PG 서버), `/api/payments/webhook`.
- 결제 흐름과 실제 PG 연결 방법은 [충전금 · 결제 구조](PAYMENTS.md)에 정리했다.
- 검증: 타입 검사·프로덕션 빌드 통과. 격리된 데이터 폴더로 충전→승인, 금액 위조 차단, 잔액 부족 차단, 예치→집행 차감, 취소 반환, 견적 결제, 멤버십 구매, 가상계좌 웹훅 적립, 서명 없는 웹훅 거부(401), 전체·부분 환불, 관리자 지급, 셀러 권한 차단, 원장 합계 = 잔액을 API로 확인했다. 데스크톱과 375px 모바일에서 화면과 모의 결제창을 확인했다.
- PostgreSQL 이관은 아직이다. PC의 PostgreSQL 16(5432)은 비밀번호가 필요해 연결하지 않았다. DB 이름(`liveboost` 제안)과 접속 계정을 정하면 같은 테이블 구조로 옮긴다.

## 메인 화면과 공개 광고 상품 안내

- 메인의 다섯 장면은 각각 브라우저의 실제 높이를 채운다. 휠 한 동작 또는 세로 터치 스와이프 한 번마다 인접한 장면으로 이동한다. 우측 장면 표시, 다음 화면 링크, 키보드 이동도 유지한다.
- 공개 메뉴는 `/products`의 상품 비교에서 `/products/ads` 개별 광고 8종, `/products/packages` 패키지 4종, `/products/membership` 월정액 4종으로 연결된다. `/guide/platforms`에서 가입할 때 등록할 수 있는 방송 플랫폼을 확인할 수 있다.
- 공개 상품 안내와 셀러 센터의 상품 카드는 `src/lib/catalog.ts`의 같은 정보를 사용한다. 상품을 선택한 방문자가 가입하거나 로그인한 뒤에도 신청 화면에 선택이 유지된다.
- 모바일 사진은 기본 ImageGen에서 기존 다섯 사진을 참고해 세로 2:3으로 재구성한 이미지다. 소재는 화장품 라이브, 패션 셀러의 여러 채널, 두 진행자의 제품 소개, 방송 성과 확인, 선물 상자를 소개하는 두 셀러로 유지했다. 얼굴과 상품, 주요 촬영 장비는 화면 안쪽에 두고 아래쪽은 남색으로 어둡게 구성했다. `public/visuals/mobile/`의 WebP를 작은 화면에서 선택해 사진 전체가 드러나도록 배치한다.
- 로고는 `public/brand/mark.png`, 브라우저 파비콘은 `src/app/favicon.ico`, 카카오톡 등 링크 공유 이미지는 `public/brand/share-card.jpg`다. 공개 서버에서 빌드할 때 `LIVEBOOST_SITE_URL`에 공개 주소를 설정하면 공유 메타데이터의 이미지 주소도 이 주소를 사용한다.

## 서비스 정보와 고객지원

- 메인 5개 장면은 원본 비율을 유지하는 사진 영역을 사용한다. 데스크톱과 모바일의 연분홍·하늘색 촬영 이미지는 `public/visuals/pastel/`과 `public/visuals/pastel/mobile/`에 있다. 기본 ImageGen에 각 원본 사진의 인물과 상품을 유지하고 파우더 하늘색·꽃잎 연분홍 스튜디오 조명으로 조정하도록 지시했다. 사진 옆 콘텐츠 컨테이너의 포커스 테두리가 세로선으로 보이지 않게 했으며 링크와 버튼의 키보드 포커스는 유지한다.
- 공통 테마는 `src/app/theme.css`에 있다. 메인과 로그인, 셀러·최고관리자 대시보드, 아이콘에 적용된다. 로고는 `public/brand/mark-pastel.png`, 파비콘은 `src/app/favicon.ico`, 공유 이미지는 `public/brand/share-pastel.jpg`다.
- 최고관리자 메뉴의 `/admin/site`에서 사업자 정보, 이용약관·개인정보처리방침, 공지사항을 저장하고 게시한다. 공개 페이지는 `/information/business`, `/information/terms`, `/information/privacy`, `/information/notices`다. 운영자의 실제 사업자 정보와 정책 문구가 들어오기 전까지 공개 정보는 비어 있다.
- 오른쪽 아래 문의하기에서 자주 묻는 질문을 보고 유형별 문의를 접수한다. 로그인한 셀러는 자기 문의를 확인하며 비회원은 접수 코드를 보관해 조회한다. 답변은 사이트에서 확인한다. `/admin/inquiries`에서 상태와 유형을 검색·필터링하고 답변, 처리 상태, 비공개 내부 메모를 관리한다.
- SQLite 마이그레이션 3번이 사이트 정보와 문의 테이블을 도입한다. 기능 연동은 `/api/service`와 `src/lib/site-content.ts`, `src/lib/inquiries.ts`에 있다. 비회원 코드는 해시로 저장한다. 상태 관리와 문서 편집은 기존 최고관리자 세션을 요구한다.

## 다음 작업

최고관리자 실계정 인증(비밀번호·2단계 인증)과 운영관리자 역할을 설계한다. 이후 PostgreSQL 이관, 실제 PG 어댑터 연결, 광고 소재 업로드와 예약 변경, 정기결제, 세금계산서, 실제 매체 연동을 이어간다. 이메일 인증과 비밀번호 재설정은 운영 공개 전 구현 범위에 포함한다.

버즈빌은 1차, 애드팝콘은 후속 매체 후보로 기록되어 있다. 실제 캠페인, 견적, 화이트라벨·재판매 권한, 공급 조건, 연동 범위와 플랫폼 심사는 계약 및 기술 문서 확보 뒤 확정한다. 외부 매체 식별자와 인증정보는 서버 내부에 유지한다. 광고 클릭과 실제 시청자·구매자 수를 구분한다.
