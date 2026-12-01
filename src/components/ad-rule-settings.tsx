"use client";

import { useEffect, useState, type FormEvent } from "react";
import { adJson, adRequest } from "@/lib/ad-client";
import { adFields, type AdForm } from "@/lib/ad-products";
import type { AdOperations } from "@/lib/ad-store";

type Rule = { form: AdForm; operations: AdOperations };

export function AdRuleSettings({ offerId }: { offerId: string }) {
  const [rule, setRule] = useState<Rule | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    adRequest<Rule>(`offer=${offerId}`, { signal: controller.signal }).then(setRule).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [offerId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rule) return;
    const data = new FormData(event.currentTarget);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const steps = JSON.parse(String(data.get("steps")));
      const fieldMap = JSON.parse(String(data.get("fieldMap")));
      const statusMap = JSON.parse(String(data.get("statusMap")));
      const next = await adRequest<Rule>("", adJson({
        action: "saveRule", offer: offerId, version: rule.form.version,
        form: { steps, assetKinds: data.getAll("assetKinds"), assetLimitMb: Number(data.get("assetLimitMb")), assetRequired: data.has("assetRequired") },
        operations: { mode: data.get("mode"), provider: data.get("provider"), code: data.get("code"), fieldMap, statusMap,
          settlement: data.get("settlement"), minimum: Number(data.get("minimum")), surchargeBps: Math.round(Number(data.get("surcharge")) * 100) },
      }));
      setRule(next);
      setNotice(`버전 ${next.form.version}을 저장했어요. 이후 신청부터 적용돼요.`);
    } catch (failure) {
      setError(failure instanceof SyntaxError ? "단계 또는 매핑의 JSON 형식을 확인해 주세요." : (failure as Error).message);
    } finally { setBusy(false); }
  }

  if (!rule) return <p role={error ? "alert" : "status"}>{error || "광고 접수 규격을 불러오는 중…"}</p>;
  const { operations, form } = rule;
  return <form key={form.version} className="stack" onSubmit={save}>
    <h3>광고 접수 규격 · 버전 {form.version}</h3>
    <p className="subtle">라이브부스트 접수 양식이에요. 공급사 필드 매핑은 계약서와 기술 명세를 확인한 뒤 입력하세요.</p>
    <div className="field-pair">
      <label>공급사<select name="provider" defaultValue={operations.provider}><option value="buzzvil">버즈빌</option><option value="adpopcorn">애드팝콘</option></select></label>
      <label>공급사 상품 코드<input name="code" maxLength={100} defaultValue={operations.code} /></label>
      <label>집행 모드<select name="mode" defaultValue={operations.mode}>
        <option value="mock">MOCK · 테스트용</option><option value="manual">MANUAL · 수동 집행</option><option value="live">LIVE API · 리포트 조회</option>
      </select></label>
      <label>광고비 확정<select name="settlement" defaultValue={operations.settlement}>
        <option value="fixed">고정가 · 약정 금액 정산</option><option value="usage">집행분 · 종료 후 정산</option>
      </select></label>
      <label>최소 신청 예산 (원)<input name="minimum" type="number" min={0} max={100000000} defaultValue={operations.minimum} required /></label>
      <label>상품 할증률 (%)<input name="surcharge" type="number" min={0} max={100} step={0.01} defaultValue={operations.surchargeBps / 100} required /></label>
      <label>소재 최대 용량 (MB)<input name="assetLimitMb" type="number" min={1} max={20} defaultValue={form.assetLimitMb} required /></label>
    </div>
    <div className="button-row">
      <label><input name="assetKinds" type="checkbox" value="image" defaultChecked={form.assetKinds.includes("image")} /> 이미지 파일</label>
      <label><input name="assetKinds" type="checkbox" value="video" defaultChecked={form.assetKinds.includes("video")} /> 동영상 파일</label>
      <label><input name="assetRequired" type="checkbox" defaultChecked={form.assetRequired} /> 소재 파일 필수</label>
    </div>
    <label>신청 단계와 항목 (JSON)
      <textarea className="mono" name="steps" rows={8} defaultValue={JSON.stringify(form.steps, null, 2)} spellCheck={false} required />
    </label>
    <details><summary>사용할 수 있는 접수 항목 키</summary>
      <p className="small-note">{Object.entries(adFields).map(([key, { label }]) => `${key} (${label})`).join(" · ")}</p>
    </details>
    <label>API 필드 매핑 (JSON)<textarea className="mono" name="fieldMap" defaultValue={JSON.stringify(operations.fieldMap, null, 2)} spellCheck={false} required /></label>
    <label>외부 상태 매핑 (JSON)<textarea className="mono" name="statusMap" defaultValue={JSON.stringify(operations.statusMap, null, 2)} spellCheck={false} required /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <button type="submit" className="button primary compact" disabled={busy}>새 버전 저장</button>
  </form>;
}
