# 충전금 · 결제(PG) 구조

2026년 11월 28일 기준. 지금은 **모의 PG**로 동작하며 실제 돈은 움직이지 않는다.

## 돈의 흐름

| 단계 | 셀러 충전금(사용 가능) | 예치금 | 원장 기록 |
| --- | --- | --- | --- |
| PG 결제 완료 | + 충전액 | | `charge` |
| 정가 광고 신청 | − 광고비 | + 광고비 | `hold` |
| 반려 · 취소 | + 광고비 | − 광고비 | `release` |
| 집행 시작(관리자) | | − 광고비 | `capture` (매출 확정) |
| 멤버십 구매 | − 요금 | | `purchase` |
| 관리자 환불 | − 환불액 | | `refund` (PG 취소 실패 시 `refund_reversal`로 복원) |
| 관리자 지급 · 차감 | ± 금액 | | `adjust_credit` / `adjust_debit` |

- 견적 상품(퀴즈·세일즈)은 신청 시 `결제 대기`이고, 관리자가 승인하면서 금액을 넣으면 셀러가 `내 광고`에서 충전금으로 결제(예치)한다. 결제 전에는 매체 예약을 할 수 없다.
- 모든 변동은 `ledger` 테이블에 한 줄씩 남고, `wallets.balance`는 원장 합계와 항상 같다.
- 환불은 셀러의 **사용 가능 충전금 안에서만** 가능하다(광고에 예치·사용된 돈은 제외).

## 충전 순서 (실제 PG와 같은 방식)

1. 셀러가 금액·결제수단 선택 → 서버가 주문번호(`LByyyymmdd…`)와 금액을 `payments`에 먼저 저장(`ready`)
2. PG 결제창 열기 (지금은 `/pay/mock` 모의 결제창)
3. 인증 성공 → PG가 `/pay/success?paymentKey&orderId&amount`로 돌려보냄
4. 서버가 **저장된 금액과 비교**한 뒤 PG 승인 API 호출 → 성공하면 충전금 적립. 금액이 다르면 승인하지 않고 실패 처리
5. 가상계좌는 발급 후 `입금 대기` → PG 웹훅(`/api/payments/webhook`, 서명 검증)이 오면 적립
6. 30분 안에 승인되지 않은 주문은 `만료`

## 실제 PG 붙이는 방법

1. PG사(토스페이먼츠, KG이니시스, NHN KCP, 나이스페이 등)와 계약하고 테스트 키를 받는다.
2. `src/lib/payments/` 에 새 파일(예: `toss-gateway.ts`)을 만들고 `gateway.ts`의 `PaymentGateway` 규격을 구현한다.
   - `createCheckout`: 결제창 정보(리다이렉트 URL 또는 SDK에 넘길 값)
   - `confirm`: 승인 API 호출
   - `cancel`: 전체·부분 취소 API 호출
   - `parseWebhook`: 웹훅 서명 검증
3. `src/lib/payments/index.ts`의 `gateways`에 등록한다.
4. `.env.local`에 키와 `PAYMENT_PROVIDER=<등록한 이름>`을 넣는다. 키는 절대 Git에 올리지 않는다.
5. PG 관리자 화면에 웹훅 주소 `https://<도메인>/api/payments/webhook`을 등록한다.
6. 테스트 결제 → 승인 → 부분 환불 → 웹훅까지 확인한 뒤 운영 키로 바꾼다.

SDK형 결제창(브라우저 스크립트)을 쓰는 PG라면 `createCheckout`이 `{ kind: "sdk", ... }`를 돌려주도록 하고, 충전 화면(`src/components/seller-center.tsx`의 `WalletView`)에서 SDK를 호출하도록 한 군데만 바꾸면 된다.

## 운영 전 확인할 것

- 충전 최소·최대 금액과 단위(`src/lib/catalog.ts`의 `chargePolicy`)는 시안이다.
- 충전금 이용약관, 환불 기준, 유효기간, 선불 충전금 관련 법적 검토가 필요하다.
- 세금계산서 · 현금영수증 발행 흐름은 아직 없다.
- 테스트 로그인과 모의 PG 화면은 개발 모드(`npm run dev`)에서만 동작한다. 운영 빌드에서는 `LIVEBOOST_TEST_TOOLS=true`를 넣지 않는 한 꺼진다.
