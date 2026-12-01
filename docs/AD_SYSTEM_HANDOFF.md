# 라이브부스트 광고 시스템 변경 및 검수

기준 커밋은 `9e64265`다. 작업 시작 시 로컬 `main`과 `origin/main`이 일치했고 확인 가능한 추가 워크트리와 미커밋 변경은 없었다. 기존 홈페이지, 브랜드, 로그인·가입, 공통 레이아웃, 회원 권한, 지갑·PG, 패키지·멤버십 기본 가격을 유지했다.

## 적용 범위

- 기존 개별 광고 8종을 재사용했다. 라이브 퀵, 쇼핑·브랜드·프리미엄·타임·퀴즈 라이트·미션·앱 부스터 8종을 더했다. 신규 상품은 상담 접수로 노출되고 최고관리자가 판매 상태와 가격을 승인한 뒤 신청할 수 있다. 운영 설정에서 판매 중지한 기존 상품은 기존처럼 공개 목록에서 제외된다.
- 개별 광고 16종의 공개 상세와 상품별 `/apply/[offer]` 신청을 추가했다. 패키지 4종과 멤버십 슬롯에도 단계형 양식을 적용했다. 에이전시는 `/agency/apply?offer=상품코드`에서 소속 셀러와 등록 채널을 선택한다. 상품별 소재 예시는 가상의 노출 예시로 표시한다.
- 신청서에는 필수 검증, 진행 표시, 기존 채널, 임시 저장 및 이어 쓰기, 이미지·영상 파일 재사용·미리보기, 수량·예치 후 잔액 계산, 완료 후 신청 상세 이동을 적용했다. 접수 당시 양식·과금 조건을 저장하고 검수 단계의 수정 요청은 저장된 양식으로 다시 제출한다.
- 최고관리자는 상품의 판매가, 공급가, 원가와 수량 범위에 더해 최소 예산·할증, 양식 단계·필수 항목·글자 수·파일 형식·용량, 외부 상품 코드와 필드·상태 매핑, 집행 모드를 설정한다. 양식과 매핑은 버전별로 보존한다. 외부 식별자, 매입 비용과 내부 로그는 최고관리자 응답으로 제한한다.
- 직접 셀러는 본인 지갑, 에이전시 대리 신청은 에이전시 지갑을 사용한다. 에이전시 월별 셀러 한도는 한국 시간 기준으로 그 달에 신청한 건의 예치금과 확정액을 합해 적용한다. 에이전시는 예치금과 확정비용, 집계 클릭을 셀러별로 조회할 수 있다.
- 정가 상품은 최종 신청 시 한 번 예치하고, 고정가 상품은 집행 시작 시 차감한다. 집행분 정산 상품과 기본 패키지는 항목이 종료된 뒤 예치 한도 내에서 확정 차감하고 남은 금액을 반환한다. 견적 상품은 검수 후 예치한다. 기존 멤버십은 슬롯을 사용하며 미집행 반려·취소 때 복원한다.
- 패키지는 한 신청과 한 예치 기록을 유지하면서 개별 집행 항목을 생성한다. 공통 상품·방송 정보는 한 번 입력하고, 추가 필요 항목을 단계에 포함한다. 각 집행 항목은 개별 상태와 성과를 기록하며 패키지에서 확인 가능한 노출·클릭만 합산한다. 실제 방송 시청자는 광고 클릭과 구분한다.

## 공급사 운영

| 모드 | 적용 |
| --- | --- |
| MOCK | 로컬 모의 상태와 예치·정산 검증. 화면에 테스트 기록으로 표시한다. |
| MANUAL | 광고센터에서 처리한 접수·심사·예약·집행 사항과 검증된 성과·비용을 최고관리자가 기록한다. 외부 접수 번호가 있으면 취소 확인 후 예치금을 반환한다. |
| LIVE API | 버즈빌 공개 OpenAPI의 광고그룹 일반 리포트와 라이브커머스 리포트 조회를 구현했다. 최고관리자가 기존 광고그룹 ID 또는 광고그룹 ID와 라이브 캠페인 ID를 연결한 뒤 조회한다. API 오류와 마지막 성공 시각을 기록한다. |

버즈빌 리포트 조회에는 `LIVEBOOST_BUZZVIL_REPORTS=true`와 `LIVEBOOST_BUZZVIL_AD_TOKEN`이 필요하다. 조회 토큰은 서버 환경에만 둔다. 광고그룹 전체 리포트는 전용 그룹, 라이브커머스 캠페인별 리포트는 그룹과 내부 캠페인 조합으로 연결한다. 공급사 리포트 집계 비용 및 예상 지급액은 최종 매입 비용과 구분한다. 기존 원가·수량 연동 서비스에는 등록된 경우 외부 상품 코드를 함께 보낸다. [버즈빌 공개 OpenAPI](https://apidoc.buzzvil.com/) · [광고주 연동 가이드](https://buzzvil.atlassian.net/wiki/spaces/BDG/pages/405635097/BuzzAd)

실제 계약 및 인증정보 확보 후 캠페인·소재 생성·수정·중단 권한, 심사 상태와 반려 사유 API, 전환 이벤트 인증과 서명된 웹훅, 자동 동기화 주기, 실제 비용·정산 규격을 확정해야 한다. 상품별 정확한 소재 해상도·길이 제한, 재판매·화이트라벨 고지, 통합 구매와 분할 집행, 계약 원가도 확인 대상이다. 이번 작업에서는 광고와 결제를 실제로 집행한 내역이 없다.

## SQLite

스키마 v7은 기존 테이블을 재작성하지 않고 다음을 추가한다.

| 테이블 | 데이터 |
| --- | --- |
| `ad_offer_rules` | 상품별 양식과 운영 설정 버전 |
| `ad_drafts`, `ad_assets` | 계정별 임시 신청서와 인증이 필요한 소재 |
| `ad_applications` | 캠페인 신청 당시 양식·답변 및 정산 기록 |
| `ad_deliveries`, `ad_delivery_events` | 집행 항목, 상태, 외부 참조, 성과, 이력과 중복 처리 키 |
| `agency_ad_budgets` | 에이전시 소속 셀러별 월간 광고 한도 |

## 검수

- `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:workspace` 통과. 기존 계정·권한, 충전·환불, 문의, 채널, 개별가, 슬롯과 함께 신청·소재 접근 차단, 버전 충돌, 수정 재제출, 패키지 부분 정산과 중복 차감, 에이전시 한도를 격리 DB에서 확인했다.
- Chrome 데스크톱 1440px에서 공개 상세, 필수 검증, 저장한 채널과 초안 복원, 최고관리자 양식 버전 저장을 확인했다. 모바일 390px에서 퀴즈 신청, 파일 미리보기, 예산 확인, 상세 이동, 가로 넘침 및 에이전시 예산 저장을 확인했다.
- 기존 v6 SQLite의 복사본에서 v7 마이그레이션, 회원·광고·지갑·원장·슬롯 레코드 수 보존과 무결성을 확인했다. 버즈빌 어댑터는 공식 응답 예제에 맞춘 테스트 데이터로 검증했다.
- 공개 미리보기의 라이브 퀵 상세와 상담 버튼 응답을 확인했다. 공유 코드인 `db.ts`, `store.ts`, `workspace.ts`, 카탈로그와 셀러·에이전시·관리자 센터는 병렬 작업에서 같은 구간을 수정했다면 병합 시 함께 비교해야 한다.

## 실제 변경 파일

| 범위 | 파일 |
| --- | --- |
| 화면 경로 | `src/app/[section]/page.tsx`, `src/app/agency/[[...tab]]/page.tsx`, `src/app/apply/[offer]/page.tsx`, `src/app/products/[category]/[offer]/page.tsx` |
| 서버 엔드포인트 | `src/app/api/ads/route.ts`, `src/app/api/workspace/route.ts` |
| 공개·계정 화면 | `src/components/offer-card.tsx`, `src/components/product-guide.tsx`, `src/components/seller-center.tsx`, `src/components/agency-center.tsx`, `src/components/admin-center.tsx` |
| 광고 컴포넌트 | `src/components/ad-application.tsx`, `src/components/ad-campaign-operations.tsx`, `src/components/ad-rule-settings.tsx` |
| 상품·신청·운영 | `src/lib/catalog.ts`, `src/lib/catalog-store.ts`, `src/lib/ad-products.ts`, `src/lib/ad-store.ts`, `src/lib/ad-client.ts`, `src/lib/ad-delivery.ts`, `src/lib/ad-operations.ts`, `src/lib/agency-ad-budget.ts` |
| 공급사·DB·공용 값 | `src/lib/buzzvil.ts`, `src/lib/media.ts`, `src/lib/db.ts`, `src/lib/store.ts`, `src/lib/workspace.ts` |
| 검증 및 인수인계 | `scripts/verify-workspace.mjs`, `docs/AD_SYSTEM_HANDOFF.md` |
