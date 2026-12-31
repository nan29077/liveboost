import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { db, nowIso } from "../db";
import { GatewayError, type PaymentGateway, type PaymentMethod, type VirtualAccount, type WebhookEvent } from "./gateway";

// 모의 PG. 실제 PG사의 서버 역할을 흉내 내며, 자체 거래 기록(mock_pg_transactions)을 따로 가진다.
// 결제창은 /pay/mock 페이지가 대신한다. 실제 돈은 움직이지 않는다.

const secret = () => process.env.MOCK_PG_WEBHOOK_SECRET || "liveboost-local-mock-webhook-secret";
export const mockSignatureHeader = "x-mockpg-signature";

type MockRow = {
  paymentKey: string; checkoutToken: string; orderId: string; orderName: string; amount: number; method: PaymentMethod;
  customerName: string; status: "pending" | "authorized" | "failed" | "done" | "waiting_deposit" | "cancelled" | "partial_cancelled";
  cancelledAmount: number; successUrl: string; failUrl: string; virtualAccount: string | null; createdAt: string;
};

function find(field: "paymentKey" | "checkoutToken" | "orderId", value: string) {
  return db().prepare(`SELECT * FROM mock_pg_transactions WHERE ${field} = ?`).get(value) as MockRow | undefined;
}

function setStatus(paymentKey: string, status: MockRow["status"], extra: { virtualAccount?: VirtualAccount; cancelledAmount?: number } = {}) {
  db().prepare("UPDATE mock_pg_transactions SET status = ?, virtualAccount = COALESCE(?, virtualAccount), cancelledAmount = COALESCE(?, cancelledAmount), updatedAt = ? WHERE paymentKey = ?")
    .run(status, extra.virtualAccount ? JSON.stringify(extra.virtualAccount) : null, extra.cancelledAmount ?? null, nowIso(), paymentKey);
}

export function signMockWebhook(body: string) {
  return createHmac("sha256", secret()).update(body).digest("hex");
}

function issueVirtualAccount(): VirtualAccount {
  const digits = Array.from({ length: 12 }, () => Math.floor(Math.random() * 10)).join("");
  return { bank: "모의은행", accountNumber: `${digits.slice(0, 3)}-${digits.slice(3, 9)}-${digits.slice(9)}`, holder: "라이브부스트(모의)", dueAt: new Date(Date.now() + 3 * 86400000).toISOString() };
}

export const mockGateway: PaymentGateway = {
  id: "mock",
  displayName: "모의 PG (테스트)",
  testMode: true,
  supportedMethods: ["card", "easy_pay", "transfer", "virtual_account"],

  async createCheckout(request) {
    const paymentKey = `mock_pk_${randomUUID().replace(/-/g, "")}`;
    const token = randomBytes(18).toString("base64url");
    const now = nowIso();
    db().prepare(`INSERT INTO mock_pg_transactions (paymentKey,checkoutToken,orderId,orderName,amount,method,customerName,status,successUrl,failUrl,createdAt,updatedAt)
      VALUES (?,?,?,?,?,?,?,'pending',?,?,?,?)`)
      .run(paymentKey, token, request.orderId, request.orderName, request.amount, request.method, request.customerName, request.successUrl, request.failUrl, now, now);
    return { kind: "redirect", url: `/pay/mock?token=${token}` };
  },

  async confirm({ paymentKey, orderId, amount }) {
    const row = find("paymentKey", paymentKey);
    if (!row || row.orderId !== orderId) throw new GatewayError("결제 정보를 찾을 수 없어요.", "NOT_FOUND_PAYMENT");
    if (row.amount !== amount) throw new GatewayError("결제 금액이 일치하지 않아요.", "INVALID_AMOUNT");
    if (row.status === "done") return { status: "paid", paymentKey, approvedAt: nowIso(), receiptUrl: `/pay/mock/receipt?key=${paymentKey}`, raw: row };
    if (row.status !== "authorized") throw new GatewayError("인증되지 않은 결제예요.", "NOT_AUTHORIZED");
    if (row.method === "virtual_account") {
      const virtualAccount = issueVirtualAccount();
      setStatus(paymentKey, "waiting_deposit", { virtualAccount });
      return { status: "waiting_deposit", paymentKey, virtualAccount, raw: { ...row, virtualAccount } };
    }
    setStatus(paymentKey, "done");
    return { status: "paid", paymentKey, approvedAt: nowIso(), receiptUrl: `/pay/mock/receipt?key=${paymentKey}`, raw: row };
  },

  async cancel({ paymentKey, amount, reason }) {
    const row = find("paymentKey", paymentKey);
    if (!row || (row.status !== "done" && row.status !== "partial_cancelled")) throw new GatewayError("취소할 수 있는 결제가 아니에요.", "NOT_CANCELABLE");
    const cancelled = row.cancelledAmount + amount;
    if (amount <= 0 || cancelled > row.amount) throw new GatewayError("취소 금액이 결제 금액을 넘어요.", "INVALID_CANCEL_AMOUNT");
    setStatus(paymentKey, cancelled === row.amount ? "cancelled" : "partial_cancelled", { cancelledAmount: cancelled });
    return { cancelledAmount: amount, cancelledAt: nowIso(), raw: { paymentKey, reason, cancelled } };
  },

  parseWebhook(rawBody, headers) {
    const signature = headers.get(mockSignatureHeader) ?? "";
    const expected = signMockWebhook(rawBody);
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    try {
      const event = JSON.parse(rawBody) as WebhookEvent;
      if (event.type === "deposit_confirmed" || event.type === "cancelled") return event;
    } catch {}
    return null;
  },
};

// ---- 아래는 모의 결제창(/pay/mock)과 테스트 버튼이 호출하는 "PG 서버 내부" 동작 ----

export function mockCheckoutInfo(token: string) {
  const row = find("checkoutToken", token);
  if (!row) return null;
  return { orderId: row.orderId, orderName: row.orderName, amount: row.amount, method: row.method, customerName: row.customerName, status: row.status };
}

export function mockDecide(token: string, decision: "approve" | "fail" | "cancel") {
  const row = find("checkoutToken", token);
  if (!row) throw new GatewayError("결제창 정보가 만료되었어요.", "NOT_FOUND");
  if (row.status !== "pending") throw new GatewayError("이미 처리된 결제창이에요.", "ALREADY_PROCESSED");
  if (decision === "approve") {
    setStatus(row.paymentKey, "authorized");
    const url = new URL(row.successUrl, "http://local");
    url.searchParams.set("paymentKey", row.paymentKey);
    url.searchParams.set("orderId", row.orderId);
    url.searchParams.set("amount", String(row.amount));
    return `${url.pathname}${url.search}`;
  }
  setStatus(row.paymentKey, "failed");
  const url = new URL(row.failUrl, "http://local");
  url.searchParams.set("code", decision === "fail" ? "REJECT_CARD_PAYMENT" : "PAY_PROCESS_CANCELED");
  url.searchParams.set("message", decision === "fail" ? "카드사에서 승인을 거절했어요. (모의 실패)" : "결제를 취소했어요.");
  url.searchParams.set("orderId", row.orderId);
  return `${url.pathname}${url.search}`;
}

/** 가상계좌 입금을 흉내 내고, 실제 PG처럼 서명한 웹훅 본문을 만든다. */
export function mockDeposit(paymentKey: string) {
  const row = find("paymentKey", paymentKey);
  if (!row || row.status !== "waiting_deposit") throw new GatewayError("입금 대기 중인 가상계좌가 아니에요.", "NOT_WAITING");
  if (row.virtualAccount && (JSON.parse(row.virtualAccount) as VirtualAccount).dueAt < nowIso()) {
    throw new GatewayError("입금 기한이 지난 가상계좌예요. 다시 충전해 주세요.", "EXPIRED_ACCOUNT");
  }
  setStatus(paymentKey, "done");
  const body = JSON.stringify({ type: "deposit_confirmed", paymentKey, orderId: row.orderId, amount: row.amount } satisfies WebhookEvent);
  return { body, signature: signMockWebhook(body) };
}

export function mockReceipt(paymentKey: string) {
  const row = find("paymentKey", paymentKey);
  return row ? { ...row, virtualAccount: row.virtualAccount ? JSON.parse(row.virtualAccount) as VirtualAccount : null } : null;
}
