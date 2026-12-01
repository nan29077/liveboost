import { AdsError } from "./ad-store";
import { db, nowIso } from "./db";

function agencyMonthStart() {
  const kst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7);
  return new Date(`${kst}-01T00:00:00+09:00`).toISOString();
}

export function agencyAdUsage(agencyId: string) {
  const values = db().prepare(`SELECT ownerId,SUM(chargedAmount) AS amount FROM campaigns WHERE payerId=? AND createdAt>=?
    AND billing IN ('held','captured') GROUP BY ownerId`).all(agencyId, agencyMonthStart());
  return new Map(values.map((row) => [String(row.ownerId), Number(row.amount)]));
}

export function saveAgencyAdBudget(agencyId: string, sellerId: string, limit: unknown) {
  if (!db().prepare("SELECT 1 FROM sellers WHERE id=? AND agencyId=? AND role='seller' AND suspendedAt IS NULL").get(sellerId, agencyId)) {
    throw new AdsError("예산을 설정할 수 있는 소속 셀러를 선택해 주세요.", 404);
  }
  if (limit === null) {
    db().prepare("DELETE FROM agency_ad_budgets WHERE agencyId=? AND sellerId=?").run(agencyId, sellerId);
    return;
  }
  if (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 0 || limit > 100000000000) throw new AdsError("월 광고 한도를 원 단위로 입력해 주세요.");
  db().prepare(`INSERT INTO agency_ad_budgets VALUES (?,?,?,?) ON CONFLICT(agencyId,sellerId) DO UPDATE SET
    monthlyLimit=excluded.monthlyLimit,updatedAt=excluded.updatedAt`).run(agencyId, sellerId, limit, nowIso());
}

export function enforceAgencyAdBudget(agencyId: string, sellerId: string, amount: number) {
  const row = db().prepare("SELECT monthlyLimit FROM agency_ad_budgets WHERE agencyId=? AND sellerId=?").get(agencyId, sellerId);
  if (row && (agencyAdUsage(agencyId).get(sellerId) ?? 0) + amount > Number(row.monthlyLimit)) {
    throw new AdsError("이 소속 셀러의 월 광고 예산이 부족해요.", 409);
  }
}
