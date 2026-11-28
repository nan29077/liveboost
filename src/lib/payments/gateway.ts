// PG(결제대행사) 어댑터 공통 규격.
// 실제 PG(토스페이먼츠, KG이니시스, NHN KCP, 나이스페이 등)를 붙일 때는
// 이 인터페이스를 구현한 파일을 하나 추가하고 `index.ts`의 선택 로직에 등록하면 된다.
// 앱의 나머지 코드(충전, 환불, 웹훅 처리)는 이 규격만 사용한다.

export type PaymentMethod = "card" | "easy_pay" | "transfer" | "virtual_account";

export const paymentMethodLabel: Record<PaymentMethod, string> = {
  card: "신용·체크카드",
  easy_pay: "간편결제",
  transfer: "계좌이체",
  virtual_account: "가상계좌",
};

export type VirtualAccount = { bank: string; accountNumber: string; holder: string; dueAt: string };

export type CheckoutRequest = {
  orderId: string;
  orderName: string;
  amount: number;
  method: PaymentMethod;
  customerName: string;
  successUrl: string; // 결제 인증 성공 시 PG가 돌려보낼 주소 (paymentKey, orderId, amount가 붙는다)
  failUrl: string; // 실패·취소 시 돌아올 주소 (code, message, orderId가 붙는다)
};

// 결제창을 여는 방식. 리다이렉트형 PG는 url, SDK형 PG는 브라우저 SDK에 넘길 값을 돌려준다.
export type CheckoutSession =
  | { kind: "redirect"; url: string }
  | { kind: "sdk"; clientKey: string; params: Record<string, unknown> };

export type ConfirmResult =
  | { status: "paid"; paymentKey: string; approvedAt: string; receiptUrl: string | null; raw: unknown }
  | { status: "waiting_deposit"; paymentKey: string; virtualAccount: VirtualAccount; raw: unknown };

export type CancelResult = { cancelledAmount: number; cancelledAt: string; raw: unknown };

// PG가 서버로 보내는 비동기 알림(가상계좌 입금, PG 측 취소 등)
export type WebhookEvent =
  | { type: "deposit_confirmed"; paymentKey: string; orderId: string; amount: number }
  | { type: "cancelled"; paymentKey: string; orderId: string; cancelledAmount: number };

export class GatewayError extends Error {
  constructor(message: string, public readonly code = "GATEWAY_ERROR") { super(message); }
}

export interface PaymentGateway {
  id: string;
  displayName: string;
  testMode: boolean;
  supportedMethods: PaymentMethod[];
  /** 결제창 준비 */
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  /** 결제 승인. 반드시 서버에서 저장한 금액과 비교한 뒤 호출한다. */
  confirm(input: { paymentKey: string; orderId: string; amount: number }): Promise<ConfirmResult>;
  /** 전체·부분 취소(환불) */
  cancel(input: { paymentKey: string; amount: number; reason: string }): Promise<CancelResult>;
  /** 웹훅 서명 검증 및 해석. 검증에 실패하면 null */
  parseWebhook(rawBody: string, headers: Headers): WebhookEvent | null;
}
