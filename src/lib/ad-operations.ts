import { createHash, randomUUID } from "node:crypto";
import { adMetrics, deliveryStatuses, deliveryTransitions, type AdMetrics, type CampaignAdView, type DeliveryStatus, type DeliveryView } from "./ad-delivery";
import { adFields, type AdAnswers, type AdForm } from "./ad-products";
import { AdsError, isUuid, validateAdApplication, type AdOperations, type DeliveryMode } from "./ad-store";
import { buzzvilReport, ReportError, type ReportAdapter } from "./buzzvil";
import { findOffer } from "./catalog";
import { db, nowIso, transaction } from "./db";
import { gateway } from "./payments";
import { testToolsEnabled, usingPreviewData } from "./preview";
import { localMedia } from "./media";
import type { Account } from "./store";
import { wallet } from "./wallet";
import type { Billing, Status } from "./workspace";

type DeliveryRow = {
  id: string; campaignId: string; offerId: string; mode: DeliveryMode; provider: AdOperations["provider"];
  mapping: string; status: DeliveryStatus; reference: string | null; reportReference: string | null; externalStatus: string | null;
  metrics: string; reportMetrics: string; series: string; actualCost: number | null; reportedCost: number | null; updatedAt: string; syncedAt: string | null;
};
type CampaignRow = { id: string; title: string; ownerId: string; payerId: string | null; offerId: string; status: Status; startsAt: string; billing: Billing; chargedAmount: number };
type Application = {
  form: string; answers: string; assetId: string | null; settlementMode: "fixed" | "usage";
  settledBilled: number | null; actualCost: number | null; settledAt: string | null;
};

const terminal = new Set<DeliveryStatus>(["rejected", "cancelled", "completed", "stopped", "collecting", "settled"]);
const undelivered = new Set<DeliveryStatus>(["rejected", "cancelled"]);
const adapters: Partial<Record<AdOperations["provider"], ReportAdapter>> = { buzzvil: buzzvilReport };
const parentSteps: Partial<Record<Status, DeliveryStatus>> = { approved: "approved", rejected: "rejected", cancelled: "cancelled", scheduled: "scheduled", live: "live", completed: "completed" };

function campaignRow(id: unknown, account?: Account): CampaignRow {
  if (!isUuid(id)) throw new AdsError("광고를 선택해 주세요.", 404);
  const row = db().prepare("SELECT id,title,ownerId,payerId,offerId,status,startsAt,billing,chargedAmount FROM campaigns WHERE id=?").get(id) as CampaignRow | undefined;
  if (!row || (account?.role === "seller" && row.ownerId !== account.id) || (account?.role === "agency" && row.payerId !== account.id)) throw new AdsError("광고를 찾을 수 없어요.", 404);
  return row;
}

function deliveryRows(campaignId: string): DeliveryRow[] {
  return db().prepare("SELECT * FROM ad_deliveries WHERE campaignId=? ORDER BY rowid").all(campaignId) as DeliveryRow[];
}

function applicationRow(id: string): Application | undefined {
  return db().prepare("SELECT * FROM ad_applications WHERE campaignId=?").get(id) as Application | undefined;
}

function canRevise(campaign: CampaignRow, rows: DeliveryRow[], account: Account) {
  if (account.role === "admin" || account.agencyId || (campaign.payerId ?? campaign.ownerId) !== account.id) return false;
  if (rows.some(({ status }) => ["scheduled", "live", "stopped", "completed", "collecting", "settled", "error"].includes(status))) return false;
  return campaign.status === "requested" || (campaign.status === "approved" && rows.some(({ status }) => status === "needs_changes"));
}

function revisionKey(campaignId: string, rows: DeliveryRow[]) {
  const revision = db().prepare("SELECT COALESCE(MAX(id),0) AS revision FROM campaign_history WHERE campaignId=?").get(campaignId)?.revision;
  return createHash("sha256").update(JSON.stringify([revision, ...rows.map(({ updatedAt }) => updatedAt)])).digest("hex");
}

export function campaignAdView(id: string, account: Account, allowSimulation: boolean): CampaignAdView | null {
  const campaign = campaignRow(id, account);
  const app = applicationRow(id);
  if (!app) return null;
  const form: AdForm = JSON.parse(app.form);
  const answers: AdAnswers = JSON.parse(app.answers);
  const isAdmin = account.role === "admin";
  const history = db().prepare(`SELECT deliveryId,status,detail,createdAt,publicNote FROM ad_delivery_events WHERE deliveryId IN
    (SELECT id FROM ad_deliveries WHERE campaignId=?) ORDER BY createdAt DESC,rowid DESC LIMIT 100`).all(id) as
    { deliveryId: string; status: DeliveryStatus; detail: string; createdAt: string; publicNote: string }[];
  const byDelivery = Map.groupBy(history, ({ deliveryId }) => deliveryId);
  const rows = deliveryRows(id);
  const deliveries: DeliveryView[] = rows.map((row) => ({
    id: row.id, name: findOffer(row.offerId)?.name ?? "광고",
    simulation: row.mode === "mock",
    status: row.status, metrics: row.mode !== "mock" || isAdmin || allowSimulation ? effectiveMetrics(row) : {},
    series: JSON.parse(row.series), updatedAt: row.updatedAt, syncedAt: row.syncedAt,
    history: (byDelivery.get(row.id) ?? []).map(({ status, detail, createdAt, publicNote }) => ({
      status, createdAt, ...(publicNote ? { message: publicNote } : {}), ...(isAdmin ? { detail } : {}),
    })),
    ...(isAdmin ? { internal: {
      mode: row.mode, provider: row.provider, reference: row.reference, reportReference: row.reportReference, externalStatus: row.externalStatus, actualCost: row.actualCost,
      reportedCost: row.reportedCost, productCode: (JSON.parse(row.mapping) as AdOperations).code, reportMetricKeys: Object.keys(JSON.parse(row.reportMetrics)),
    } } : {}),
  }));
  return {
    version: form.version, answers: form.steps.flatMap(({ fields }) => fields).flatMap(({ key }) => answers[key] ? [{ label: adFields[key].label, value: answers[key]! }] : []),
    assetId: app.assetId, deliveries, summary: deliveryTotals(deliveries.filter((row) => !undelivered.has(row.status))), settledAt: app.settledAt,
    settledBilled: isAdmin || !campaign.payerId || account.role === "agency" ? app.settledBilled : null,
    ...(canRevise(campaign, rows, account) ? { revision: { form, answers, key: revisionKey(id, rows) } } : {}),
    ...(isAdmin ? { admin: { captureAllowed: captureAllowed(rows), awaitingCapture: campaign.billing === "held", settlementMode: app.settlementMode,
      actualCost: app.actualCost, walletId: campaign.payerId ?? campaign.ownerId,
      reserved: campaign.billing === "held" || campaign.billing === "captured" ? campaign.chargedAmount : 0 } } : {}),
  };
}

function effectiveMetrics(row: Pick<DeliveryRow, "metrics" | "reportMetrics">): AdMetrics {
  return { ...JSON.parse(row.metrics), ...JSON.parse(row.reportMetrics) };
}

function deliveryTotals(rows: Pick<DeliveryView, "metrics">[]): AdMetrics {
  const result: AdMetrics = {};
  for (const key of ["impressions", "clicks"] as const) {
    if (rows.length && rows.every(({ metrics }) => metrics[key] !== undefined)) {
      const sum = rows.reduce((total, { metrics }) => total + metrics[key]!, 0);
      if (Number.isSafeInteger(sum)) result[key] = sum;
    }
  }
  return result;
}

export function deliveryCampaignMetrics(scope: { role: Account["role"]; id: string }, allowSimulation: boolean) {
  const column = scope.role === "agency" ? "payerId" : "ownerId";
  const query = db().prepare(`SELECT d.campaignId,d.status,d.metrics,d.reportMetrics FROM ad_deliveries d JOIN campaigns c ON c.id=d.campaignId
    WHERE c.${column}=? AND (?=1 OR d.mode <> 'mock')`);
  const rows = query.all(scope.id, Number(allowSimulation)) as { campaignId: string; status: DeliveryStatus; metrics: string; reportMetrics: string }[];
  return new Map([...Map.groupBy(rows, (row) => row.campaignId)].map(([id, deliveries]) => {
    const active = deliveries.filter((row) => !undelivered.has(row.status)).map((row) => ({ metrics: effectiveMetrics(row) }));
    return [id, active.length === 1 ? active[0].metrics : deliveryTotals(active)];
  }));
}

function timestamp(row: DeliveryRow) {
  return new Date(Math.max(Date.now(), Date.parse(row.updatedAt) + 1)).toISOString();
}

function record(row: DeliveryRow, key: string, status: DeliveryStatus, detail: string, createdAt: string, message = "") {
  db().prepare("INSERT INTO ad_delivery_events VALUES (?,?,?,?,?,?)").run(row.id, key, status, detail, createdAt, message);
}

function setStage(row: DeliveryRow, stage: DeliveryStatus, reference: string | null, detail: string) {
  const now = timestamp(row);
  db().prepare("UPDATE ad_deliveries SET status=?,reference=?,updatedAt=? WHERE id=?").run(stage, reference, now, row.id);
  record(row, randomUUID(), stage, detail, now);
}

// Calls from the existing campaign state machine execute in the same wallet transaction.
export function advanceDeliveries(campaignId: string, next: Status): string | null {
  const stage = parentSteps[next];
  if (!stage) return null;
  const rows = deliveryRows(campaignId);
  if (!rows.length) return next === "scheduled" ? localMedia.reserve(campaignId).reference : null;
  const pending = rows.filter((row) => !undelivered.has(row.status));
  const active = pending.filter((row) => !terminal.has(row.status));
  if ((next === "rejected" || next === "cancelled") &&
      db().prepare(`SELECT 1 FROM ad_delivery_events WHERE status='live' AND deliveryId IN
        (SELECT id FROM ad_deliveries WHERE campaignId=?) LIMIT 1`).get(campaignId)) {
    throw new AdsError("집행 기록이 있는 광고는 종료한 뒤 집행분을 정산해 주세요.", 409);
  }
  if ((next === "rejected" || next === "cancelled") && active.some((row) => row.mode !== "mock" && (row.reference || row.reportReference))) {
    throw new AdsError("외부에 접수된 항목은 공급사 취소를 확인한 뒤 반환할 수 있어요.", 409);
  }
  if ((next === "scheduled" || next === "live") && !active.length) throw new AdsError("집행할 광고 항목이 없어요. 반려 또는 취소로 처리해 주세요.", 409);
  if (next === "scheduled" && active.some((row) => row.mode === "mock" ? row.status !== "approved" && row.status !== "scheduled" : row.status !== "scheduled")) {
    throw new AdsError("집행 항목별 검수와 외부 예약을 먼저 완료해 주세요.", 409);
  }
  if (next === "live" && active.some((row) => row.mode === "mock" ? row.status !== "scheduled" && row.status !== "live" : row.status !== "live")) {
    throw new AdsError("집행 항목별 시작 상태를 먼저 확인해 주세요.", 409);
  }
  if (next === "completed" && active.some((row) => row.mode !== "mock" || row.status !== "live")) throw new AdsError("집행 항목별 종료·중단 상태를 먼저 기록해 주세요.", 409);
  let reference: string | null = null;
  for (const row of active) {
    if (row.status === stage || (row.mode !== "mock" && next !== "rejected" && next !== "cancelled")) continue;
    if (next === "approved" && !deliveryTransitions[row.status].includes(stage)) continue;
    const nextRef = row.reference ?? (next === "scheduled" ? localMedia.reserve(row.id).reference : null);
    if (next === "scheduled") reference ??= nextRef;
    setStage(row, stage, nextRef, "신청 단계에서 반영");
  }
  return reference;
}

function simulationWallet(rows: DeliveryRow[]) {
  return testToolsEnabled() && gateway().testMode && rows.every((row) => row.mode === "mock");
}

function captureAllowed(rows: DeliveryRow[]) {
  if (rows.length && rows.every((row) => row.mode === "mock")) return simulationWallet(rows);
  return !usingPreviewData() && process.env.LIVEBOOST_AD_BILLING_CONFIRMED === "true";
}

export function deferCapture(campaignId: string) {
  const app = applicationRow(campaignId);
  const rows = deliveryRows(campaignId);
  if (app) return app.settlementMode === "usage" || !simulationWallet(rows);
  // 이전 신청서는 별도 최종 정산 화면이 없어 기존 집행 시작 차감 경로에서 확인한다.
  if (!simulationWallet(rows) && !captureAllowed(rows)) throw new AdsError("공급 계약과 광고비 차감 조건 확인이 필요해요.", 409);
  return false;
}

type Input = Record<string, unknown>;

export function reviseAdCampaign(input: Input, account: Account) {
  return transaction(() => {
    const campaign = campaignRow(input.campaign, account);
    const app = applicationRow(campaign.id);
    const rows = deliveryRows(campaign.id);
    if (!app || !canRevise(campaign, rows, account) || revisionKey(campaign.id, rows) !== input.revision) {
      throw new AdsError("신청 내용 또는 검수 상태가 변경됐어요. 다시 확인해 주세요.", 409);
    }
    const form: AdForm = JSON.parse(app.form);
    const next = validateAdApplication(campaign.offerId, account.id, { version: form.version, answers: input.answers, assetId: input.assetId },
      campaign.startsAt, "manual", form);
    db().prepare("UPDATE ad_applications SET answers=?,assetId=? WHERE campaignId=?").run(JSON.stringify(next.answers), next.assetId, campaign.id);
    for (const row of rows.filter(({ status }) => status === "needs_changes")) setStage(row, "reviewing", row.reference, "신청서 수정 제출");
    db().prepare("INSERT INTO campaign_history (campaignId,status,action,message,internalNote,actor,createdAt) VALUES (?,?,'edited','','',?,?)")
      .run(campaign.id, campaign.status, account.name, nowIso());
  });
}

function deliveryInput(input: Input) {
  const campaign = campaignRow(input.campaign);
  const row = deliveryRows(campaign.id).find(({ id }) => id === input.delivery);
  if (!row || !isUuid(input.key)) throw new AdsError("집행 항목을 확인해 주세요.", 404);
  const key = input.key;
  return { campaign, row, key };
}

function alreadyHandled(row: DeliveryRow, key: string) {
  return !!db().prepare("SELECT 1 FROM ad_delivery_events WHERE deliveryId=? AND requestKey=?").get(row.id, key);
}

function checkedCost(value: unknown) {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 100000000000000) throw new AdsError("0원 이상의 정수 비용을 입력해 주세요.");
  return value;
}

export function updateDelivery(input: Input) {
  return transaction(() => {
    const { campaign, row, key } = deliveryInput(input);
    if (alreadyHandled(row, key)) return;
    if (row.updatedAt !== input.revision || applicationRow(campaign.id)?.settledAt) throw new AdsError("집행 내역이 변경됐어요. 최신 상태를 다시 확인해 주세요.", 409);
    const mapping = JSON.parse(row.mapping) as AdOperations;
    const external = typeof input.externalStatus === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(input.externalStatus) ? input.externalStatus : null;
    const status = external && Object.hasOwn(mapping.statusMap, external) ? mapping.statusMap[external] : input.status;
    if (typeof status !== "string" || !Object.hasOwn(deliveryStatuses, status) ||
        (status !== row.status && !deliveryTransitions[row.status].includes(status as DeliveryStatus))) throw new AdsError("이 단계에서 선택할 수 없는 집행 상태예요.", 409);
    const stage = status as DeliveryStatus;
    const message = typeof input.message === "string" ? input.message.trim().slice(0, 300) : "";
    if (stage === "needs_changes" && stage !== row.status && !message) throw new AdsError("신청자에게 표시할 수정 요청 사유를 입력해 주세요.");
    const reference = typeof input.reference === "string" ? input.reference.trim() : row.reference;
    if (reference && !/^[a-zA-Z0-9:_-]{1,100}$/.test(reference)) throw new AdsError("외부 광고 ID 형식을 확인해 주세요.");
    if (row.reference && row.reference !== reference && (row.syncedAt || row.status === "live" || terminal.has(row.status))) {
      throw new AdsError("동기화 또는 집행 이후에는 외부 광고 ID를 변경할 수 없어요.", 409);
    }
    // 기존 LIVE 신청에서는 외부 ID 한 개로 접수와 리포트를 함께 연결했다.
    const reportReference = row.mode === "live" ? reference :
      typeof input.reportReference === "string" ? input.reportReference.trim() || null : row.reportReference;
    if (row.syncedAt && reportReference !== row.reportReference) throw new AdsError("조회한 리포트 연결은 변경할 수 없어요.", 409);
    if (reportReference) {
      if (row.mode === "mock" || row.provider !== "buzzvil" || !/^[1-9][0-9]{0,19}(?::[1-9][0-9]{0,19})?$/.test(reportReference)) {
        throw new AdsError("리포트에는 버즈빌 광고그룹 ID 또는 그룹 ID:라이브 캠페인 ID를 입력해 주세요.");
      }
      const group = reportReference.split(":")[0];
      const collision = db().prepare(`SELECT 1 FROM ad_deliveries WHERE id<>? AND provider=?
        AND (reportReference=? OR reportReference=? OR (?=? AND reportReference LIKE ?)) LIMIT 1`)
        .get(row.id, row.provider, reportReference, group, reportReference, group, `${group}:%`);
      if (collision) throw new AdsError("다른 집행 항목과 중복되는 리포트 연결이에요.", 409);
    }
    if (["scheduled", "live"].includes(stage) && (campaign.status === "requested" || campaign.billing === "unpaid" || (stage === "live" && campaign.status === "approved"))) {
      throw new AdsError("신청 승인과 광고비 예치를 확인한 뒤 예약하고, 광고를 예약 상태로 변경한 뒤 집행해 주세요.", 409);
    }
    if (row.mode !== "mock" && ["scheduled", "live"].includes(stage) && !reference) throw new AdsError("외부 예약 또는 접수 번호를 입력해 주세요.");
    const metrics: AdMetrics = JSON.parse(row.metrics);
    if (input.metrics && typeof input.metrics === "object") {
      const reported: AdMetrics = JSON.parse(row.reportMetrics);
      for (const [key, value] of Object.entries(input.metrics)) {
        if (!Object.hasOwn(adMetrics, key)) continue;
        if (Object.hasOwn(reported, key)) {
          if (reported[key as keyof AdMetrics] !== value) throw new AdsError("리포트에서 조회한 지표는 수동으로 변경할 수 없어요.", 409);
          continue;
        }
        if (value === null) delete metrics[key as keyof AdMetrics];
        else metrics[key as keyof AdMetrics] = checkedCost(value) ?? undefined;
      }
    }
    const cost = Object.hasOwn(input, "actualCost") ? checkedCost(input.actualCost) : row.actualCost;
    const updatedAt = timestamp(row);
    db().prepare("UPDATE ad_deliveries SET status=?,reference=?,reportReference=?,externalStatus=?,metrics=?,actualCost=?,updatedAt=? WHERE id=?")
      .run(stage, reference || null, reportReference, external, JSON.stringify(metrics), cost, updatedAt, row.id);
    const note = typeof input.note === "string" ? input.note.trim().slice(0, 300) : "";
    record(row, key, stage, note || "관리자 수동 확인", updatedAt, message);
  });
}

function reportAlreadyRead(row: DeliveryRow, key: string) {
  const event = db().prepare("SELECT detail FROM ad_delivery_events WHERE deliveryId=? AND requestKey=?").get(row.id, key);
  if (!event) return false;
  if (event.detail === "공급사 리포트 조회 성공") return true;
  if (String(event.detail).startsWith("리포트 조회 실패")) throw new AdsError("이 조회에 실패했어요. 리포트 조회를 다시 요청해 주세요.", 502);
  throw new AdsError("다른 처리에 사용한 요청 번호예요.", 409);
}

export async function syncDelivery(input: Input) {
  const { campaign, row, key } = deliveryInput(input);
  if (reportAlreadyRead(row, key)) return;
  if (applicationRow(campaign.id)?.settledAt) throw new AdsError("이미 정산한 광고예요.", 409);
  const adapter = adapters[row.provider];
  if (row.mode === "mock" || !adapter || !row.reportReference) throw new AdsError("조회 연동 모드와 외부 광고 ID를 확인해 주세요.", 409);
  let report;
  try { report = await adapter.report(row.reportReference, campaign.startsAt); }
  catch (error) {
    const fault = error instanceof ReportError ? error : new ReportError("response");
    const sameRequestSucceeded = transaction(() => {
      if (reportAlreadyRead(row, key)) return true;
      if (applicationRow(campaign.id)?.settledAt) throw new AdsError("이미 정산한 광고예요.", 409);
      const current = deliveryRows(campaign.id).find(({ id }) => id === row.id)!;
      if (current.updatedAt !== row.updatedAt) throw new AdsError("다른 변경이 먼저 반영됐어요. 다시 조회해 주세요.", 409);
      record(current, key, "error", `리포트 조회 실패 · ${fault.reason}${fault.upstreamStatus ? ` · HTTP ${fault.upstreamStatus}` : ""}`, nowIso());
      return false;
    });
    if (sameRequestSucceeded) return;
    throw new AdsError(fault.reason === "configuration" ? "버즈빌 조회 권한과 서버 설정을 확인해 주세요." : "공급사 보고서를 가져오지 못했어요. 집행 관리의 조회 기록에서 확인할 수 있어요.", 502);
  }
  transaction(() => {
    if (reportAlreadyRead(row, key)) return;
    if (applicationRow(campaign.id)?.settledAt) throw new AdsError("이미 정산한 광고예요.", 409);
    const current = deliveryRows(campaign.id).find(({ id }) => id === row.id)!;
    if (current.updatedAt !== row.updatedAt) throw new AdsError("다른 변경이 먼저 반영됐어요. 다시 조회해 주세요.", 409);
    const now = timestamp(current);
    db().prepare("UPDATE ad_deliveries SET reportMetrics=?,series=?,reportedCost=?,updatedAt=?,syncedAt=? WHERE id=?")
      .run(JSON.stringify(report.metrics), JSON.stringify(report.series), report.reportedCost, now, now, row.id);
    record(row, key, row.status, "공급사 리포트 조회 성공", now);
  });
}

export function completeSettlementCost(input: Input, actor: string) {
  transaction(() => {
    const { campaign, row, key } = deliveryInput(input);
    if (alreadyHandled(row, key)) return;
    const app = applicationRow(campaign.id);
    const cost = checkedCost(input.actualCost);
    if (!app?.settledAt || app.actualCost !== null || row.actualCost !== null || cost === null) {
      throw new AdsError("이전 정산에서 누락된 매입 비용만 보완할 수 있어요.", 409);
    }
    const now = timestamp(row);
    db().prepare("UPDATE ad_deliveries SET actualCost=?,updatedAt=? WHERE id=?").run(cost, now, row.id);
    const rows = deliveryRows(campaign.id);
    if (rows.every((item) => item.actualCost !== null)) {
      const total = rows.reduce((sum, item) => sum + item.actualCost!, 0);
      db().prepare("UPDATE ad_applications SET actualCost=? WHERE campaignId=?").run(total, campaign.id);
    }
    record(row, key, "settled", `${actor} · 누락 매입 비용 ${cost}원 보완`, now);
  });
}

export function settleAdCampaign(input: Input, actor: string) {
  return transaction(() => {
    const campaign = campaignRow(input.campaign);
    const app = applicationRow(campaign.id);
    if (!app) throw new AdsError("정산할 신청 정보를 찾을 수 없어요.", 404);
    const charge = checkedCost(input.charge);
    if (charge === null) throw new AdsError("확정 차감액을 입력해 주세요.");
    if (app.settledAt) {
      if (charge === app.settledBilled) return;
      throw new AdsError("이미 최종 정산한 광고예요.", 409);
    }
    const rows = deliveryRows(campaign.id);
    if (!["completed", "cancelled", "rejected"].includes(campaign.status) || !rows.length || rows.some(({ status }) => !terminal.has(status))) {
      throw new AdsError("광고와 모든 집행 항목을 종료한 뒤 정산해 주세요.", 409);
    }
    if (rows.some((row) => row.status === "collecting" || row.actualCost === null)) {
      throw new AdsError("결과 수집을 마치고 항목별 매입 비용을 확인해 주세요. 미집행 비용은 0원으로 입력하세요.", 409);
    }
    if (campaign.billing === "held") {
      if (charge && !captureAllowed(rows)) throw new AdsError("공급 계약과 광고비 차감 조건 확인 전에는 확정 차감할 수 없어요.", 409);
      if (app.settlementMode === "fixed" && charge !== campaign.chargedAmount) throw new AdsError("고정가 광고는 신청 당시 예치한 금액으로 정산해 주세요.");
      if (charge > campaign.chargedAmount || (charge > 0 && rows.every(({ status }) => undelivered.has(status)))) throw new AdsError("확정 차감액은 예치 한도와 실제 집행 내역 안에서 등록해 주세요.");
      const unused = campaign.chargedAmount - charge;
      const payer = campaign.payerId ?? campaign.ownerId;
      const ref = { refType: "campaign" as const, refId: campaign.id, memo: `광고 최종 정산 · ${campaign.title}`, actor };
      if (charge) wallet.capture(payer, charge, ref);
      if (unused) wallet.release(payer, unused, ref);
      db().prepare("UPDATE campaigns SET billing=?, chargedAmount=? WHERE id=?").run(charge ? "captured" : "released", charge, campaign.id);
    } else if (charge !== (campaign.billing === "captured" ? campaign.chargedAmount : 0)) {
      throw new AdsError("확정된 고정가 또는 반환 완료된 광고비와 일치해야 해요.");
    }
    const actualCost = rows.reduce((sum, row) => sum + row.actualCost!, 0);
    const settledAt = nowIso();
    db().prepare("UPDATE ad_applications SET settledAt=?,settledBilled=?,actualCost=? WHERE campaignId=?").run(settledAt, charge, actualCost, campaign.id);
    const key = createHash("sha256").update(`settlement:${campaign.id}`).digest("hex");
    for (const row of rows) record(row, key, "settled", "최종 정산 확정", settledAt);
  });
}
