"use client";

import { useEffect, useState, type FormEvent } from "react";
import { adJson, adRequest, assetUrl } from "@/lib/ad-client";
import { adMetrics, deliveryStatuses, deliveryTransitions, type CampaignAdView, type DeliveryView } from "@/lib/ad-delivery";
import { adFields } from "@/lib/ad-products";
import type { AdAsset } from "@/lib/ad-store";
import { dateTime, fmt, krw } from "./ui";

const metricEntries = Object.entries(adMetrics) as [keyof typeof adMetrics, string][];
const modeLabels = { mock: "MOCK · 테스트용", manual: "MANUAL · 수동 집행", live: "LIVE API · 조회" };

export function AdCampaignOperations({ campaignId, version, admin = false, onSettled }: {
  /** 신청 내용이나 상태가 바뀌면 값이 달라져 집행 기록을 다시 불러온다 */
  version?: number;
  campaignId: string; admin?: boolean; onSettled?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return <details className="stack" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{admin ? "집행 항목 · 연동 기록 · 최종 정산" : "신청서와 광고별 집행 성과"}</summary>
    {open && <AdResult {...{ campaignId, version, admin, onSettled }} />}
  </details>;
}

function AdResult({ campaignId, version, admin, onSettled }: {
  campaignId: string; version?: number; admin: boolean; onSettled?: () => void;
}) {
  const [result, setResult] = useState<CampaignAdView | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    adRequest<{ campaign: CampaignAdView | null }>(`campaign=${campaignId}`, { signal: controller.signal })
      .then(({ campaign }) => setResult(campaign))
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [campaignId, version, revision]);

  async function update(action: string, data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { campaign } = await adRequest<{ campaign: CampaignAdView }>("", adJson({ action, campaign: campaignId, key: crypto.randomUUID(), ...data }));
      setResult(campaign);
      setNotice(action === "settle" ? "정산을 확정했어요." : action === "revise" ? "수정한 신청서를 제출했어요." : "집행 정보를 갱신했어요.");
      if (action === "settle" || action === "revise") onSettled?.();
    } catch (failure) { setError((failure as Error).message); setRevision((value) => value + 1); }
    finally { setBusy(false); }
  }

  if (result === undefined) return <p role={error ? "alert" : "status"}>{error || "집행 기록을 불러오는 중…"}</p>;
  if (result === null) return <p className="subtle">이전 양식으로 접수한 광고예요. 기본 진행 기록에서 확인할 수 있어요.</p>;
  const processed = result.deliveries.filter(({ status }) => ["completed", "stopped", "rejected", "cancelled", "settled"].includes(status)).length;
  const total = result.deliveries.length;
  const missingCosts = result.deliveries.some((row) => row.internal?.actualCost === null);
  const captureLocked = result.admin?.awaitingCapture && !result.admin.captureAllowed;
  const fixedCharge = result.admin?.settlementMode === "fixed" || !result.admin?.awaitingCapture;
  return <div className="campaign-details stack">
    <p className="subtle">접수 양식 버전 {result.version} · 집행 항목 {total}개 · 종료·반려·취소 {processed}개</p>
    {result.answers.length > 0 && <dl className="receipt">{result.answers.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd style={{ overflowWrap: "anywhere" }}>{value}</dd></div>)}</dl>}
    {result.assetId && <a className="inline-link" href={assetUrl(result.assetId)} target="_blank" rel="noreferrer">제출 소재 보기</a>}
    {result.revision && !admin && <AdRevisionForm key={result.revision.key} revision={result.revision} originalAsset={result.assetId} busy={busy} update={update} />}
    {total > 1 && <>
      <dl className="receipt">
        <div><dt>패키지 광고 노출 합계</dt><dd>{result.summary.impressions === undefined ? "집계 대기" : fmt(result.summary.impressions)}</dd></div>
        <div><dt>패키지 광고 클릭 합계</dt><dd>{result.summary.clicks === undefined ? "집계 대기" : fmt(result.summary.clicks)}</dd></div>
      </dl>
      <p className="small-note">구매, 순도달 및 실제 방송 시청자는 집행 항목별 리포트에서 확인해 주세요.</p>
    </>}
    {result.deliveries.map((delivery) => <section className="card panel stack" key={delivery.id}>
      <div className="panel-head"><h3>{delivery.name}</h3><span className="status">{deliveryStatuses[delivery.status]}{result.settledAt && " · 정산 완료"}</span></div>
      {delivery.simulation && <p className="subtle">테스트 집행 기록</p>}
      {delivery.syncedAt && <p className="subtle">마지막 조회 {dateTime(delivery.syncedAt)}</p>}
      {delivery.history[0]?.status === "error" && <p className="form-error">연동 상태 확인이 필요해요.</p>}
      <dl className="metrics">
        {metricEntries.filter(([key]) => delivery.metrics[key] !== undefined || ["clicks", "impressions", "liveViewers"].includes(key)).map(([key, label]) => {
          const value = delivery.metrics[key];
          return <div key={key}><dt>{label}</dt><dd>{value === undefined ? "미집계" : key === "revenue" ? krw(value) : fmt(value)}</dd></div>;
        })}
        {!!delivery.metrics.impressions && delivery.metrics.clicks !== undefined && <div><dt>클릭률 (CTR)</dt><dd>{(delivery.metrics.clicks / delivery.metrics.impressions * 100).toFixed(2)}%</dd></div>}
        {!!delivery.metrics.target && delivery.metrics.delivered !== undefined && <div><dt>목표 대비 집행률</dt><dd>{(delivery.metrics.delivered / delivery.metrics.target * 100).toFixed(1)}%</dd></div>}
        {total === 1 && !!result.settledBilled && <>
          {!!delivery.metrics.clicks && <div><dt>클릭당 확정 광고비</dt><dd>{krw(Math.round(result.settledBilled / delivery.metrics.clicks))}</dd></div>}
          {!!delivery.metrics.impressions && <div><dt>1,000회 노출당 확정 광고비</dt><dd>{krw(Math.round(result.settledBilled * 1000 / delivery.metrics.impressions))}</dd></div>}
          {delivery.metrics.revenue !== undefined && <div><dt>광고비 대비 매출 (ROAS)</dt><dd>{(delivery.metrics.revenue / result.settledBilled * 100).toFixed(1)}%</dd></div>}
        </>}
      </dl>
      {delivery.series.length > 0 && <details><summary>날짜별 광고 성과</summary><ul className="timeline">
        {delivery.series.map(({ date, metrics }) => <li key={date}><time dateTime={date}>{date}</time>
          <span>{Object.entries(metrics).map(([key, value]) => `${adMetrics[key as keyof typeof adMetrics]} ${fmt(value)}`).join(" · ") || "집계 없음"}</span></li>)}
      </ul></details>}
      {delivery.history[0]?.message && <p className="memo">{delivery.history[0].message}</p>}
      {delivery.history.length > 0 && <details><summary>상태 변경 및 조회 기록</summary><ul className="timeline">{delivery.history.map(({ createdAt, status, detail, message }, index) => <li key={`${createdAt}-${index}`}>
        <time dateTime={createdAt}>{dateTime(createdAt)}</time><span>{deliveryStatuses[status]}{message && ` · ${message}`}{detail && ` · ${detail}`}</span>
      </li>)}</ul></details>}
      {admin && delivery.internal && <DeliveryControls key={delivery.updatedAt} delivery={delivery} locked={!!result.settledAt} busy={busy} update={update} />}
    </section>)}
    {result.settledAt && <p>최종 정산 {dateTime(result.settledAt)}{result.settledBilled !== null && ` · 확정 광고비 ${krw(result.settledBilled)}`}</p>}
    {result.admin && <>
      {result.settledBilled !== null && result.admin.actualCost !== null && <p>확인 매입 비용 {krw(result.admin.actualCost)} · 판매 차익 {krw(result.settledBilled - result.admin.actualCost)}</p>}
      {!result.settledAt && processed === total && <form className="stack summary-box" onSubmit={(event) => {
        event.preventDefault();
        void update("settle", { charge: Number(new FormData(event.currentTarget).get("charge")) });
      }}>
        {missingCosts && <p>항목별 확인 매입 비용을 입력하세요. 미집행 비용은 0원으로 기록하세요.</p>}
        {captureLocked && <p>계약 및 광고비 차감 조건 확인 전에는 예치금의 유료 정산이 잠겨 있어요.</p>}
        <p>정산 방식 · {result.admin.settlementMode === "usage" ? "종료 후 집행분 확정" : "고정가"} · 현재 광고비 기준 {krw(result.admin.reserved)}</p>
        <label>최종 차감액 (원)<input name="charge" type="number" min={0} max={captureLocked ? 0 : result.admin.reserved} step={1} required readOnly={fixedCharge} defaultValue={fixedCharge ? result.admin.reserved : undefined} /></label>
        <button className="button primary compact" type="submit" disabled={busy || missingCosts || (captureLocked && fixedCharge && result.admin.reserved > 0)}>최종 정산 확정</button>
      </form>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

function AdRevisionForm({ revision, originalAsset, busy, update }: {
  revision: NonNullable<CampaignAdView["revision"]>; originalAsset: string | null; busy: boolean;
  update: (action: string, input: Record<string, unknown>) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [asset, setAsset] = useState<AdAsset>();
  const { form, answers, key } = revision;
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    if (file.size > form.assetLimitMb * 1024 ** 2) { setError(`파일은 ${form.assetLimitMb}MB 이하로 등록해 주세요.`); return; }
    setUploading(true);
    try {
      setAsset((await adRequest<{ asset: AdAsset }>(`filename=${encodeURIComponent(file.name)}`, {
        method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
      })).asset);
    } catch (failure) { setError((failure as Error).message); }
    finally { setUploading(false); }
  }
  return <details><summary>상품별 신청 정보와 소재 수정</summary>
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void update("revise", { revision: key, answers: Object.fromEntries(new FormData(event.currentTarget)), assetId: asset?.id ?? originalAsset });
    }}>
      {form.steps.map(({ title, fields }) => <fieldset className="stack" key={fields[0].key}>
        <legend>{title}</legend>
        {fields.map(({ key, limit, required }) => {
          const { label, kind } = adFields[key];
          const input = { name: key, defaultValue: answers[key] ?? "", maxLength: limit, required };
          return <label key={key}>{label}{kind === "textarea" ? <textarea {...input} /> : <input type={kind} {...input} />}</label>;
        })}
      </fieldset>)}
      <label>교체할 소재<input type="file" accept={form.assetKinds.map((kind) => kind === "video" ? "video/mp4" : "image/png,image/jpeg,image/webp").join(",")}
        disabled={uploading} onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => void upload(event.target.files?.[0])} /></label>
      {asset && <a className="inline-link" href={assetUrl(asset.id)} target="_blank" rel="noreferrer">{asset.name} 확인</a>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary compact" disabled={busy || uploading}>수정한 신청서 제출</button>
    </form>
  </details>;
}

function DeliveryControls({ delivery, busy, locked, update }: {
  delivery: DeliveryView; busy: boolean; locked: boolean; update: (action: string, input: Record<string, unknown>) => Promise<void>;
}) {
  const info = delivery.internal!;
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const metrics = Object.fromEntries(metricEntries.flatMap(([key]) => {
      const value = data.get(key) === "" ? null : Number(data.get(key));
      return value === (delivery.metrics[key] ?? null) ? [] : [[key, value]];
    }));
    void update("updateDelivery", { delivery: delivery.id, revision: delivery.updatedAt, status: data.get("status"),
      reference: data.get("reference"), reportReference: data.get("reportReference"), externalStatus: data.get("externalStatus"), note: data.get("note"),
      message: data.get("message"),
      actualCost: data.get("actualCost") === "" ? null : Number(data.get("actualCost")), metrics });
  }
  return <div className="stack">
    <p className="subtle">{modeLabels[info.mode]} · {info.provider}{info.productCode && ` · 상품 ${info.productCode}`}
      {info.reference && ` · 외부 ID ${info.reference}`}{info.reportedCost !== null && ` · 조회 집계 비용 ${krw(info.reportedCost)}`}</p>
    {locked && info.actualCost === null && <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void update("completeSettlementCost", { delivery: delivery.id, actualCost: Number(new FormData(event.currentTarget).get("cost")) });
    }}>
      <label>이전 정산의 누락 매입 비용 (원)<input type="number" name="cost" min={0} step={1} required /></label>
      <button className="button soft compact" disabled={busy}>매입 비용 보완</button>
    </form>}
    {!locked && <details><summary>집행 상태·검증된 성과 등록</summary>
      <form className="stack" onSubmit={save}>
        <div className="field-pair">
          <label>진행 상태<select name="status" defaultValue={delivery.status}>
            {[delivery.status, ...deliveryTransitions[delivery.status]].map((status) => <option key={status} value={status}>{deliveryStatuses[status]}</option>)}
          </select></label>
          <label>외부 광고 ID<input name="reference" maxLength={100} defaultValue={info.reference ?? ""} placeholder={info.mode === "live" ? "그룹 ID 또는 그룹 ID:라이브 캠페인 ID" : undefined} /></label>
          {info.mode === "manual" && info.provider === "buzzvil" && <label>버즈빌 리포트 ID<input name="reportReference" maxLength={41} readOnly={!!delivery.syncedAt} defaultValue={info.reportReference ?? ""} placeholder="그룹 ID 또는 그룹 ID:라이브 캠페인 ID" /></label>}
          <label>외부 원본 상태 코드<input name="externalStatus" maxLength={64} defaultValue={info.externalStatus ?? ""} /></label>
          <label>확인 매입 비용 (원)<input name="actualCost" type="number" min={0} defaultValue={info.actualCost ?? ""} /></label>
          {metricEntries.map(([key, label]) => <label key={key}>{label}{info.reportMetricKeys.includes(key) && " · 리포트 조회값"}
            <input type="number" name={key} min={0} readOnly={info.reportMetricKeys.includes(key)} defaultValue={delivery.metrics[key] ?? ""} /></label>)}
        </div>
        <label>내부 처리 메모<input name="note" maxLength={300} /></label>
        <label>신청자에게 보일 수정·반려 사유<input name="message" maxLength={300} /></label>
        <button className="button primary compact" disabled={busy}>집행 기록 저장</button>
      </form>
    </details>}
    {!locked && info.mode !== "mock" && info.reportReference && <button type="button" className="button soft compact" disabled={busy}
      onClick={() => void update("syncDelivery", { delivery: delivery.id })}>버즈빌 리포트 조회</button>}
  </div>;
}
