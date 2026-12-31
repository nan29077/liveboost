import { randomBytes, randomUUID } from "node:crypto";
import { chargePolicy, won } from "./catalog";
import { db, nowIso, transaction } from "./db";
import { gateway, gatewayById, GatewayError, paymentMethodLabel, type PaymentMethod, type WebhookEvent } from "./payments";
import { wallet, WalletError, walletSummary } from "./wallet";
import type { Payment } from "./workspace";

// 충전(결제) 흐름
// 1) createCharge: 서버가 주문번호와 금액을 먼저 저장 → PG 결제창 열기
// 2) 셀러가 결제창에서 인증 → PG가 successUrl로 paymentKey를 붙여 돌려보냄
// 3) confirmCharge: 저장한 금액과 비교한 뒤 PG 승인 API 호출 → 성공하면 충전금 적립
// 4) 가상계좌는 입금 시 PG 웹훅(handleWebhook)으로 적립

export class BillingError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

type Owner = { id: string; name: string };
type PaymentRow = Omit<Payment, "virtualAccount"> & { ownerId: string; paymentKey: string | null; virtualAccount: string | null };

const methods = Object.keys(paymentMethodLabel) as PaymentMethod[];

function orderId() {
  const date = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replace(/-/g, "");
  return `LB${date}${randomBytes(4).toString("hex").toUpperCase()}`;
}

function event(paymentId: string, kind: string, detail: unknown) {
  db().prepare("INSERT INTO payment_events VALUES (?,?,?,?,?)").run(randomUUID(), paymentId, kind, JSON.stringify(detail ?? null), nowIso());
}

function paymentBy(field: "id" | "orderId" | "paymentKey", value: string) {
  return db().prepare(`SELECT * FROM payments WHERE ${field} = ?`).get(value) as PaymentRow | undefined;
}

export function expireStalePayments() {
  const cutoff = new Date(Date.now() - chargePolicy.pendingMinutes * 60000).toISOString();
  db().prepare("UPDATE payments SET status = 'expired', updatedAt = ? WHERE status = 'ready' AND requestedAt < ?").run(nowIso(), cutoff);
  // 입금 기한이 지난 가상계좌. 기한 안에 입금된 알림이 늦게 오면 handleWebhook이 정상 적립한다.
  const now = nowIso();
  const overdue = db().prepare(`UPDATE payments SET status = 'expired', failReason = '입금 기한 만료', updatedAt = ?
    WHERE status = 'waiting_deposit' AND json_extract(virtualAccount, '$.dueAt') < ? RETURNING id`).all(now, now);
  for (const { id } of overdue) event(String(id), "deposit_expired", null);
}

export async function createCharge(owner: Owner, input: Record<string, unknown>) {
  const amount = input.amount;
  const method = input.method as PaymentMethod;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < chargePolicy.min || amount > chargePolicy.max || amount % chargePolicy.unit) {
    throw new BillingError(`충전 금액은 ${won(chargePolicy.min)}~${won(chargePolicy.max)}, ${won(chargePolicy.unit)} 단위로 입력해 주세요.`);
  }
  const pg = gateway();
  if (!methods.includes(method) || !pg.supportedMethods.includes(method)) throw new BillingError("결제 수단을 선택해 주세요.");
  expireStalePayments();
  const pending = db().prepare("SELECT COUNT(*) AS count FROM payments WHERE ownerId = ? AND status = 'ready'").get(owner.id) as { count: number };
  if (pending.count >= 5) throw new BillingError("진행 중인 결제가 너무 많아요. 잠시 후 다시 시도해 주세요.", 429);
  const id = randomUUID();
  const order = orderId();
  const orderName = `라이브부스트 충전금 ${won(amount)}`;
  const now = nowIso();
  db().prepare(`INSERT INTO payments (id,ownerId,orderId,orderName,amount,method,provider,status,requestedAt,updatedAt)
    VALUES (?,?,?,?,?,?,?,'ready',?,?)`).run(id, owner.id, order, orderName, amount, method, pg.id, now, now);
  event(id, "created", { amount, method, provider: pg.id });
  const checkout = await pg.createCheckout({
    orderId: order, orderName, amount, method, customerName: owner.name,
    successUrl: "/pay/success", failUrl: "/pay/fail",
  });
  return { orderId: order, checkout };
}

export async function confirmCharge(owner: Owner, input: Record<string, unknown>) {
  const { orderId: order, paymentKey, amount } = input;
  if (typeof order !== "string" || typeof paymentKey !== "string" || typeof amount !== "number") throw new BillingError("결제 결과를 확인할 수 없어요.");
  const payment = paymentBy("orderId", order);
  if (!payment || payment.ownerId !== owner.id) throw new BillingError("결제 정보를 찾을 수 없어요.", 404);
  if (payment.status === "paid" || payment.status === "waiting_deposit") return payment.status; // 새로고침 등 중복 요청
  if (payment.status !== "ready") throw new BillingError("이미 종료된 결제예요. 다시 충전해 주세요.", 409);
  if (payment.amount !== amount) {
    // 결제창 주소의 금액이 조작된 경우: 승인하지 않고 실패 처리
    db().prepare("UPDATE payments SET status = 'failed', failReason = ?, updatedAt = ? WHERE id = ?").run("결제 금액 불일치", nowIso(), payment.id);
    event(payment.id, "amount_mismatch", { expected: payment.amount, received: amount });
    throw new BillingError("결제 금액이 주문 금액과 달라 승인하지 않았어요.", 409);
  }
  const pg = gatewayById(payment.provider);
  if (!pg) throw new BillingError("결제사 설정을 확인해 주세요.", 500);
  let result;
  try {
    result = await pg.confirm({ paymentKey, orderId: order, amount });
  } catch (error) {
    const message = error instanceof GatewayError ? error.message : "결제 승인 중 오류가 발생했어요.";
    const failed = db().prepare("UPDATE payments SET status = 'failed', failReason = ?, updatedAt = ? WHERE id = ? AND status = 'ready'").run(message, nowIso(), payment.id);
    // 같은 결제의 승인 요청이 겹쳐 먼저 온 요청이 이미 끝난 경우에는 그 결과를 돌려준다.
    const current = paymentBy("id", payment.id)!.status;
    if (!failed.changes && (current === "paid" || current === "waiting_deposit")) return current;
    event(payment.id, "confirm_failed", { message });
    throw new BillingError(message, 402);
  }
  return transaction(() => {
    const fresh = paymentBy("id", payment.id)!;
    // PG가 승인한 결제는 그사이 만료·실패로 바뀌었어도 반영한다. 이미 처리된 결제만 건너뛴다.
    if (!["ready", "expired", "failed"].includes(fresh.status)) return fresh.status;
    const now = nowIso();
    if (result.status === "paid") {
      db().prepare("UPDATE payments SET status = 'paid', failReason = '', paymentKey = ?, approvedAt = ?, receiptUrl = ?, updatedAt = ? WHERE id = ?")
        .run(result.paymentKey, result.approvedAt, result.receiptUrl, now, payment.id);
      wallet.charge(owner.id, payment.amount, { refType: "payment", refId: payment.id, memo: `${paymentMethodLabel[payment.method as PaymentMethod]} 충전 (${order})`, actor: owner.name });
    } else {
      db().prepare("UPDATE payments SET status = 'waiting_deposit', failReason = '', paymentKey = ?, virtualAccount = ?, updatedAt = ? WHERE id = ?")
        .run(result.paymentKey, JSON.stringify(result.virtualAccount), now, payment.id);
    }
    event(payment.id, "confirmed", { status: result.status });
    return result.status;
  });
}

export function failCharge(owner: Owner, input: Record<string, unknown>) {
  const order = typeof input.orderId === "string" ? input.orderId : "";
  const message = typeof input.message === "string" ? input.message.slice(0, 200) : "결제가 취소되었어요.";
  const payment = paymentBy("orderId", order);
  if (!payment || payment.ownerId !== owner.id) return;
  const result = db().prepare("UPDATE payments SET status = 'failed', failReason = ?, updatedAt = ? WHERE id = ? AND status = 'ready'").run(message, nowIso(), payment.id);
  if (result.changes) event(payment.id, "failed", { code: input.code, message });
}

export function requestRefund(owner: Owner, input: Record<string, unknown>) {
  const id = typeof input.paymentId === "string" ? input.paymentId : "";
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 300) : "";
  if (!reason) throw new BillingError("환불 사유를 입력해 주세요.");
  const payment = paymentBy("id", id);
  if (!payment || payment.ownerId !== owner.id) throw new BillingError("결제 정보를 찾을 수 없어요.", 404);
  if (payment.status !== "paid" && payment.status !== "partial_refunded") throw new BillingError("환불을 요청할 수 있는 결제가 아니에요.", 409);
  if (payment.refundRequestedAt) throw new BillingError("이미 환불을 요청했어요. 관리자 확인을 기다려 주세요.", 409);
  db().prepare("UPDATE payments SET refundRequestedAt=?, refundReason=?, refundResponse='', updatedAt=? WHERE id=?").run(nowIso(), reason, nowIso(), id);
  event(id, "refund_requested", { reason });
}

export function rejectRefundRequest(adminName: string, input: Record<string, unknown>) {
  const id = typeof input.paymentId === "string" ? input.paymentId : "";
  const reason = typeof input.memo === "string" ? input.memo.trim().slice(0, 300) : "";
  if (!reason) throw new BillingError("셀러에게 안내할 반려 사유를 입력해 주세요.");
  transaction(() => {
    const result = db().prepare(`UPDATE payments SET refundRequestedAt=NULL, refundResponse=?, updatedAt=?
      WHERE id=? AND refundRequestedAt IS NOT NULL`).run(reason, nowIso(), id);
    if (!result.changes) throw new BillingError("처리할 환불 요청이 없어요.", 404);
    event(id, "refund_request_rejected", { by: adminName, memo: reason });
  });
}

/** 관리자 환불. 셀러의 사용 가능 충전금 안에서만 PG 취소를 진행한다. */
export async function refundCharge(adminName: string, input: Record<string, unknown>) {
  const id = typeof input.paymentId === "string" ? input.paymentId : "";
  const amount = input.amount;
  const reason = typeof input.reason === "string" && input.reason.trim() ? input.reason.trim().slice(0, 300) : "관리자 환불";
  const payment = paymentBy("id", id);
  if (!payment) throw new BillingError("결제 정보를 찾을 수 없어요.", 404);
  if ((payment.status !== "paid" && payment.status !== "partial_refunded") || !payment.paymentKey) throw new BillingError("환불할 수 있는 결제가 아니에요.", 409);
  const refundable = payment.amount - payment.refundedAmount;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 || amount > refundable) {
    throw new BillingError(`환불 금액은 1원 이상 ${won(refundable)} 이하로 입력해 주세요.`);
  }
  const pg = gatewayById(payment.provider);
  if (!pg) throw new BillingError("결제사 설정을 확인해 주세요.", 500);
  const ref = { refType: "payment" as const, refId: payment.id, memo: `환불 (${payment.orderId}) · ${reason}`, actor: adminName };
  // 1단계: 충전금을 먼저 회수해 그 사이에 광고비로 쓰이지 않게 한다.
  try {
    transaction(() => wallet.refund(payment.ownerId, amount, ref));
  } catch (error) {
    if (!(error instanceof WalletError)) throw error;
    // 셀러용 "먼저 충전해 주세요" 대신 관리자가 할 일을 안내한다.
    const available = walletSummary(payment.ownerId).balance;
    throw new BillingError(available > 0
      ? `회원의 사용 가능 충전금이 ${won(available)}이라 ${won(amount)}을 회수할 수 없어요. 환불 금액을 ${won(available)} 이하로 줄이거나, 예치 중인 광고를 정리한 뒤 다시 시도해 주세요.`
      : "회원의 사용 가능 충전금이 없어 환불할 수 없어요. 이미 광고비로 쓰였거나 예치 중인지 회원 원장을 확인해 주세요.", 409);
  }
  try {
    await pg.cancel({ paymentKey: payment.paymentKey, amount, reason });
  } catch (error) {
    // 2단계 실패: 회수한 충전금을 되돌린다.
    transaction(() => wallet.refundReversal(payment.ownerId, amount, { ...ref, memo: `환불 실패 복원 (${payment.orderId})` }));
    event(payment.id, "refund_failed", { amount, message: error instanceof Error ? error.message : "" });
    throw new BillingError(error instanceof GatewayError ? error.message : "PG 환불에 실패했어요.", 502);
  }
  transaction(() => {
    db().prepare(`UPDATE payments SET refundedAmount=refundedAmount+?,
      status=CASE WHEN refundedAmount+?=payments.amount THEN 'refunded' ELSE 'partial_refunded' END,
      refundRequestedAt=NULL, refundResponse='', updatedAt=? WHERE id=?`)
      .run(amount, amount, nowIso(), payment.id);
    event(payment.id, "refunded", { amount, reason, by: adminName });
  });
}

/** PG 웹훅 처리. 같은 알림이 여러 번 와도 한 번만 반영한다. */
export function handleWebhook(eventData: WebhookEvent) {
  const payment = paymentBy("paymentKey", eventData.paymentKey);
  if (!payment || payment.orderId !== eventData.orderId) return { ok: false, reason: "unknown payment" };
  if (eventData.type === "deposit_confirmed") {
    return transaction(() => {
      const fresh = paymentBy("id", payment.id)!;
      // 만료로 표시한 가상계좌라도 PG가 입금을 확인했다면 실제로 받은 돈이므로 적립한다.
      const depositable = fresh.status === "waiting_deposit" || (fresh.status === "expired" && fresh.virtualAccount);
      if (!depositable) return { ok: true, duplicate: true };
      if (fresh.amount !== eventData.amount) {
        event(payment.id, "deposit_amount_mismatch", eventData);
        return { ok: false, reason: "amount mismatch" };
      }
      const now = nowIso();
      db().prepare("UPDATE payments SET status = 'paid', approvedAt = ?, failReason = '', updatedAt = ? WHERE id = ?").run(now, now, payment.id);
      wallet.charge(payment.ownerId, payment.amount, { refType: "payment", refId: payment.id, memo: `가상계좌 입금 충전 (${payment.orderId})`, actor: "PG 웹훅" });
      event(payment.id, "deposit_confirmed", eventData);
      return { ok: true };
    });
  }
  event(payment.id, "pg_cancel_notice", eventData);
  return { ok: true };
}

export function paymentFromRow(row: Record<string, unknown>): Payment {
  const value = row as unknown as PaymentRow;
  return { ...value, virtualAccount: value.virtualAccount ? JSON.parse(value.virtualAccount) : null };
}
