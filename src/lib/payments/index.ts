import type { PaymentGateway } from "./gateway";
import { mockGateway } from "./mock-gateway";
import { usingPreviewData } from "../preview";

// 사용할 PG를 환경변수 PAYMENT_PROVIDER로 고른다. 기본값은 모의 PG.
// 실제 PG를 붙이는 방법은 docs/PAYMENTS.md 참고.
const gateways: Record<string, PaymentGateway> = {
  mock: mockGateway,
  // toss: tossGateway,  ← 실제 PG 어댑터를 만들면 여기에 등록
};

export function gateway(): PaymentGateway {
  if (usingPreviewData()) return mockGateway;
  const id = process.env.PAYMENT_PROVIDER || "mock";
  const selected = gateways[id];
  if (!selected) throw new Error(`등록되지 않은 PAYMENT_PROVIDER: ${id}`);
  return selected;
}

export function gatewayById(id: string): PaymentGateway | undefined {
  return gateways[id];
}

export * from "./gateway";
