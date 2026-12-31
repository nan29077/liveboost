import { randomUUID } from "node:crypto";
import { adAnswerError, adFields, defaultAdForm, packageOffers, type AdAnswers, type AdField, type AdForm } from "./ad-products";
import { deliveryStatuses, type DeliveryStatus } from "./ad-delivery";
import { findOffer } from "./catalog";
import { db, nowIso, transaction } from "./db";
import type { Account } from "./store";

export class AdsError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

export type DeliveryMode = "mock" | "manual" | "live";
export type Provider = "buzzvil" | "adpopcorn";
export type AdOperations = {
  mode: DeliveryMode; provider: Provider; code: string;
  fieldMap: Partial<Record<AdField, string>>;
  statusMap: Record<string, DeliveryStatus>;
  settlement: "fixed" | "usage"; minimum: number; surchargeBps: number;
};

export type AdAsset = { id: string; name: string; mime: string; length: number };
export type AdDraft = { version: number; step: number; values: Record<string, string>; answers: AdAnswers; assetId?: string; requestKey?: string };
export const isAdId = (value: unknown): value is string => typeof value === "string" && (value === "membership" || !!findOffer(value));
export const isUuid = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const boundedInt = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

export function adRule(offerId: string, defaultMode: DeliveryMode = "manual") {
  const row = db().prepare("SELECT version,form,operations FROM ad_offer_rules WHERE offerId=? ORDER BY version DESC LIMIT 1").get(offerId);
  if (row) return { form: JSON.parse(String(row.form)) as AdForm, operations: JSON.parse(String(row.operations)) as AdOperations };
  const operations: AdOperations = { mode: defaultMode, provider: "buzzvil", code: "", fieldMap: {}, statusMap: {}, settlement: packageOffers[offerId] ? "usage" : "fixed", minimum: 0, surchargeBps: 0 };
  return { form: defaultAdForm(offerId), operations };
}

export function saveAdRule(offerId: string, version: unknown, value: unknown, settings: unknown) {
  if (!isAdId(offerId)) throw new AdsError("광고 상품을 선택해 주세요.");
  const form = object(value);
  const config = object(settings);
  if (!Array.isArray(form.steps) || form.steps.length > 15 || !Array.isArray(form.assetKinds) || !form.assetKinds.length ||
      form.assetKinds.some((kind) => kind !== "image" && kind !== "video") || !boundedInt(form.assetLimitMb, 1, 20) ||
      typeof form.assetRequired !== "boolean") throw new AdsError("신청 양식 또는 소재 용량 설정을 확인해 주세요.");
  const assetKinds = form.assetKinds as AdForm["assetKinds"];
  const assetLimitMb = form.assetLimitMb;
  const assetRequired = form.assetRequired;
  const seen = new Set<AdField>();
  const steps = form.steps.map((value) => {
    const { title, fields } = object(value);
    if (typeof title !== "string" || !title.trim() || title.length > 60 || !Array.isArray(fields) || !fields.length) throw new AdsError("단계 제목과 항목을 입력해 주세요.");
    return { title: title.trim(), fields: fields.map((value) => {
      const { key, required, limit } = object(value);
      if (typeof key !== "string" || !Object.hasOwn(adFields, key) || seen.has(key as AdField) || typeof required !== "boolean" || !boundedInt(limit, 1, 2048)) {
        throw new AdsError("항목 키, 필수 여부, 글자 수를 확인해 주세요. 항목 키는 중복될 수 없어요.");
      }
      seen.add(key as AdField);
      return { key: key as AdField, required, limit };
    }) };
  });
  const { mode, provider, code, settlement, minimum, surchargeBps } = config;
  if ((mode !== "mock" && mode !== "manual" && mode !== "live") || (provider !== "buzzvil" && provider !== "adpopcorn") ||
      typeof code !== "string" || code.length > 100 || (settlement !== "fixed" && settlement !== "usage") ||
      !boundedInt(minimum, 0, 100000000) || !boundedInt(surchargeBps, 0, 10000)) throw new AdsError("운영 모드, 상품 코드와 과금 조건을 확인해 주세요.");
  if (mode === "live" && provider !== "buzzvil") throw new AdsError("현재 선택 가능한 조회 연동 공급사는 버즈빌이에요.");
  const fieldMap: AdOperations["fieldMap"] = {};
  for (const [key, field] of Object.entries(object(config.fieldMap))) {
    if (!Object.hasOwn(adFields, key) || typeof field !== "string" || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,99}$/.test(field)) throw new AdsError("API 필드 매핑을 확인해 주세요.");
    fieldMap[key as AdField] = field;
  }
  const statuses = Object.entries(object(config.statusMap));
  if (statuses.length > 40 || statuses.some(([key, value]) => !/^[a-zA-Z0-9_-]{1,64}$/.test(key) || typeof value !== "string" || !Object.hasOwn(deliveryStatuses, value))) {
    throw new AdsError("외부 상태 매핑 값을 확인해 주세요.");
  }
  const operations = { mode, provider, code: code.trim(), fieldMap, statusMap: Object.fromEntries(statuses), settlement, minimum, surchargeBps } as AdOperations;
  return transaction(() => {
    const current = adRule(offerId);
    if (version !== current.form.version) throw new AdsError("설정이 변경됐어요. 다시 불러와 주세요.", 409);
    if (version === 1) db().prepare("INSERT INTO ad_offer_rules VALUES (?,?,?,?,?)").run(offerId, version, JSON.stringify(current.form), JSON.stringify(current.operations), nowIso());
    const updated: AdForm = { version: version + 1, steps, assetKinds: [...new Set(assetKinds)], assetLimitMb, assetRequired };
    db().prepare("INSERT INTO ad_offer_rules VALUES (?,?,?,?,?)").run(offerId, updated.version, JSON.stringify(updated), JSON.stringify(operations), nowIso());
    return { form: updated, operations };
  });
}

export function assetList(authorId: string): AdAsset[] {
  return db().prepare("SELECT id,name,mime,length FROM ad_assets WHERE authorId=? ORDER BY createdAt DESC LIMIT 200").all(authorId) as AdAsset[];
}

/** 신청에 쓰지 않은 소재만 지워 저장 한도를 비운다. */
export function deleteAsset(authorId: string, id: unknown) {
  if (!isUuid(id)) throw new AdsError("삭제할 광고 소재를 선택해 주세요.");
  transaction(() => {
    if (!db().prepare("SELECT 1 FROM ad_assets WHERE id=? AND authorId=?").get(id, authorId)) throw new AdsError("광고 소재를 찾을 수 없어요.", 404);
    if (db().prepare("SELECT 1 FROM ad_applications WHERE assetId=? LIMIT 1").get(id)) throw new AdsError("이미 광고 신청에 사용한 소재는 삭제할 수 없어요.", 409);
    db().prepare("DELETE FROM ad_assets WHERE id=? AND authorId=?").run(id, authorId);
  });
}

export function saveAsset(authorId: string, name: string, bytes: Uint8Array): AdAsset {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mime = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png"
    : buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? "image/jpeg"
    : buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" ? "image/webp"
    : buffer.toString("ascii", 4, 8) === "ftyp" && /^(isom|iso[2-9]|mp4[12]|avc1|dash|M4V )$/.test(buffer.toString("ascii", 8, 12)) ? "video/mp4" : null;
  if (!mime || bytes.length < 12 || bytes.length > 20 * 1024 ** 2) throw new AdsError("PNG, JPG, WEBP 또는 MP4 파일을 20MB 이하로 올려 주세요.");
  return transaction(() => {
    const quota = db().prepare("SELECT COALESCE(SUM(length),0) AS used FROM ad_assets WHERE authorId=?").get(authorId);
    if (Number(quota?.used) + bytes.length > 100 * 1024 ** 2) throw new AdsError("광고 소재 저장 한도(계정당 100MB)를 초과했어요.", 413);
    const asset = { id: randomUUID(), name: name.replace(/[\r\n\x00-\x1f]/g, "").trim().slice(0, 120) || "광고 소재", mime, length: bytes.length };
    db().prepare("INSERT INTO ad_assets VALUES (?,?,?,?,?,?,?)").run(asset.id, authorId, asset.name, mime, asset.length, bytes, nowIso());
    return asset;
  });
}

export function campaignAsset(account: Account, id: string) {
  return db().prepare(`SELECT a.content,a.mime,a.length FROM ad_assets a WHERE a.id=? AND (a.authorId=? OR ?='admin' OR EXISTS(
    SELECT 1 FROM ad_applications app JOIN campaigns c ON c.id=app.campaignId WHERE app.assetId=a.id AND (c.ownerId=? OR c.payerId=?)))`)
    .get(id, account.id, account.role, account.id, account.id) as { content: Uint8Array; mime: string; length: number } | undefined;
}

export function readDraft(authorId: string, offerId: string): AdDraft | null {
  const row = db().prepare("SELECT content FROM ad_drafts WHERE authorId=? AND offerId=?").get(authorId, offerId);
  return row ? JSON.parse(String(row.content)) as AdDraft : null;
}

export function writeDraft(authorId: string, offerId: string, value: unknown) {
  const { version, step, values, answers, assetId, requestKey } = object(value);
  const input = Object.fromEntries(Object.entries(object(values)).filter(([key, value]) =>
    ["title", "platform", "otherPlatform", "channelUrl", "startsAt", "creativeUrl", "notes", "sellerId", "quantity", "slots"].includes(key) && typeof value === "string" && value.length <= 2048));
  const details = Object.fromEntries(Object.entries(object(answers)).filter(([key, value]) => Object.hasOwn(adFields, key) && typeof value === "string" && value.length <= 2048));
  if (!boundedInt(version, 1, 10000000) || !boundedInt(step, 0, 25) || (assetId && !assetList(authorId).some((asset) => asset.id === assetId))) throw new AdsError("저장할 신청서를 확인해 주세요.");
  const draft = { version, step, values: input, answers: details, ...(assetId ? { assetId } : {}), ...(isUuid(requestKey) ? { requestKey } : {}) };
  db().prepare("INSERT INTO ad_drafts VALUES (?,?,?,?) ON CONFLICT(authorId,offerId) DO UPDATE SET content=excluded.content, updatedAt=excluded.updatedAt")
    .run(authorId, offerId, JSON.stringify(draft), nowIso());
}

export function validateAdApplication(offerId: string, authorId: string, value: unknown, startsAt: string, mode: DeliveryMode, original?: AdForm) {
  const rule = adRule(offerId, mode);
  const form = original ?? rule.form;
  const { version, answers: rawAnswers, assetId } = object(value);
  if (version !== form.version) throw new AdsError("신청 양식이 변경됐어요. 새로고침해서 확인해 주세요.", 409);
  const details = object(rawAnswers);
  const answers: AdAnswers = {};
  for (const { fields } of form.steps) {
    for (const field of fields) {
      const value = details[field.key];
      const answer = typeof value === "string" ? value.trim() : "";
      const error = adAnswerError(field, answer);
      if (error) throw new AdsError(error);
      if (answer) answers[field.key] = answer;
    }
  }
  if (answers.endTime) {
    const end = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(answers.endTime) ? new Date(`${answers.endTime}:00+09:00`) : null;
    if (!end || !Number.isFinite(end.getTime()) || new Date(end.getTime() + 9 * 3600000).toISOString().slice(0, 16) !== answers.endTime || end.toISOString() <= startsAt) {
      throw new AdsError("종료 일시는 시작 이후로 입력해 주세요.");
    }
  }
  const asset = isUuid(assetId) ? db().prepare("SELECT id,mime,length FROM ad_assets WHERE id=? AND authorId=?").get(assetId, authorId) as AdAsset | undefined : undefined;
  if (assetId && (!asset || !form.assetKinds.some((kind) => asset.mime.startsWith(`${kind}/`)) || asset.length > form.assetLimitMb * 1024 ** 2)) {
    throw new AdsError("등록한 광고 소재의 파일 형식 또는 용량을 확인해 주세요.");
  }
  if (form.assetRequired && !asset) throw new AdsError("광고 소재 파일을 등록해 주세요.");
  if ((offerId === "shorts" || packageOffers[offerId]?.includes("shorts")) && !answers.videoUrl && !asset?.mime.startsWith("video/")) {
    throw new AdsError("숏폼 영상 파일 또는 HTTPS 영상 링크를 등록해 주세요.");
  }
  return { form, operations: rule.operations, answers, assetId: asset?.id ?? null };
}

export function saveAdApplication(id: string, offerId: string, authorId: string, data: ReturnType<typeof validateAdApplication>, mode: DeliveryMode) {
  db().prepare("INSERT INTO ad_applications (campaignId,form,answers,assetId,settlementMode,minimum) VALUES (?,?,?,?,?,?)")
    .run(id, JSON.stringify(data.form), JSON.stringify(data.answers), data.assetId, data.operations.settlement, data.operations.minimum);
  const products = packageOffers[offerId] ?? [offerId === "membership" ? "live" : offerId];
  for (const product of products) {
    const ops = product === offerId ? data.operations : adRule(product, mode).operations;
    const deliveryId = randomUUID();
    const createdAt = nowIso();
    db().prepare("INSERT INTO ad_deliveries (id,campaignId,offerId,mode,provider,mapping,status,updatedAt) VALUES (?,?,?,?,?,?,'queued',?)")
      .run(deliveryId, id, product, ops.mode, ops.provider, JSON.stringify(ops), createdAt);
    db().prepare("INSERT INTO ad_delivery_events (deliveryId,requestKey,status,detail,createdAt) VALUES (?,?,'queued',?,?)").run(deliveryId, randomUUID(), "신청 접수", createdAt);
  }
  db().prepare("DELETE FROM ad_drafts WHERE authorId=? AND offerId=?").run(authorId, offerId);
}
