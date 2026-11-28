import { randomUUID } from "node:crypto";
import { db, nowIso } from "./db";
import type { LedgerType, Wallet } from "./workspace";

// 충전금 지갑. balance = 바로 쓸 수 있는 금액, held = 광고 신청으로 묶어 둔(예치) 금액.
// 모든 변동은 ledger(원장)에 한 줄씩 남는다. 반드시 transaction() 안에서 호출한다.

export class WalletError extends Error {
  constructor(message: string, public readonly status = 409) { super(message); }
}

type Ref = { refType: "payment" | "campaign" | "membership" | "admin"; refId: string; memo: string; actor: string };

function ensure(ownerId: string) {
  db().prepare("INSERT INTO wallets (ownerId, balance, held, updatedAt) VALUES (?, 0, 0, ?) ON CONFLICT(ownerId) DO NOTHING").run(ownerId, nowIso());
  return db().prepare("SELECT balance, held FROM wallets WHERE ownerId = ?").get(ownerId) as { balance: number; held: number };
}

function apply(ownerId: string, type: LedgerType, amount: number, balanceDelta: number, heldDelta: number, ref: Ref) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new WalletError("금액을 확인해 주세요.", 400);
  const current = ensure(ownerId);
  const balance = current.balance + balanceDelta;
  const held = current.held + heldDelta;
  if (balance < 0) throw new WalletError(`충전금이 ${new Intl.NumberFormat("ko-KR").format(-balance)}원 부족해요. 먼저 충전해 주세요.`);
  if (held < 0) throw new WalletError("예치금 정보가 맞지 않아요. 관리자에게 문의해 주세요.");
  const now = nowIso();
  db().prepare("UPDATE wallets SET balance = ?, held = ?, updatedAt = ? WHERE ownerId = ?").run(balance, held, now, ownerId);
  db().prepare("INSERT INTO ledger VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(randomUUID(), ownerId, type, amount, balance, held, ref.refType, ref.refId, ref.memo, ref.actor, now);
  return { balance, held };
}

export const wallet = {
  /** PG 결제 완료 → 충전 */
  charge: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "charge", amount, amount, 0, ref),
  /** 광고 신청 시 광고비를 예치(사용 가능 금액에서 빼서 묶어 둠) */
  hold: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "hold", amount, -amount, amount, ref),
  /** 반려·취소 시 예치금을 돌려줌 */
  release: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "release", amount, amount, -amount, ref),
  /** 광고 집행 시작 → 예치금을 실제 광고비로 확정(차감) */
  capture: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "capture", amount, 0, -amount, ref),
  /** 멤버십 등 즉시 결제 */
  purchase: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "purchase", amount, -amount, 0, ref),
  /** PG 환불(카드 취소 등)로 충전금을 회수 */
  refund: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "refund", amount, -amount, 0, ref),
  /** PG 환불이 실패해 회수한 충전금을 되돌림 */
  refundReversal: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "refund_reversal", amount, amount, 0, ref),
  /** 관리자 수동 지급·차감 (보상, 오류 정정 등) */
  adjustCredit: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "adjust_credit", amount, amount, 0, ref),
  adjustDebit: (ownerId: string, amount: number, ref: Ref) => apply(ownerId, "adjust_debit", amount, -amount, 0, ref),
};

export function walletSummary(ownerId: string): Wallet {
  const current = db().prepare("SELECT balance, held FROM wallets WHERE ownerId = ?").get(ownerId) as { balance: number; held: number } | undefined;
  const totals = db().prepare(`SELECT
      COALESCE(SUM(CASE WHEN type = 'charge' THEN amount END), 0) AS charged,
      COALESCE(SUM(CASE WHEN type IN ('capture','purchase') THEN amount END), 0) AS spent,
      COALESCE(SUM(CASE WHEN type = 'refund' THEN amount WHEN type = 'refund_reversal' THEN -amount END), 0) AS refunded,
      COALESCE(SUM(CASE WHEN type = 'adjust_credit' THEN amount WHEN type = 'adjust_debit' THEN -amount END), 0) AS adjusted
    FROM ledger WHERE ownerId = ?`).get(ownerId) as { charged: number; spent: number; refunded: number; adjusted: number };
  return {
    balance: current?.balance ?? 0,
    held: current?.held ?? 0,
    totalCharged: totals.charged,
    totalSpent: totals.spent,
    totalRefunded: totals.refunded,
    totalAdjusted: totals.adjusted,
  };
}
