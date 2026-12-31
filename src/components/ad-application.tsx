"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { adJson, adRequest, assetUrl } from "@/lib/ad-client";
import { adAnswerError, adFields, adTotal, type AdAnswers, type AdForm } from "@/lib/ad-products";
import type { AdAsset, AdDraft } from "@/lib/ad-store";
import { chargePolicy, clickTargetPerSlot, currentCatalog, number, offerPrice, platforms } from "@/lib/catalog";
import type { Channel, Workspace } from "@/lib/workspace";
import { Heading, krw, type Update } from "./ui";

type FormData = { form: AdForm; draft: AdDraft | null; assets: AdAsset[]; minimum: number; surchargeBps: number };
type Props = { workspace: Workspace; initialOffer?: string; initialChannel?: string; update: Update; busy: boolean };
type Choice = ReturnType<typeof currentCatalog>["offers"][number];

export function Apply({ workspace, initialOffer, initialChannel, update, busy }: Props) {
  const agency = workspace.user?.role === "agency";
  const { offers, packages } = currentCatalog(workspace.catalog);
  const choices = [...offers, ...packages].filter((item) => !agency || (item.agencyPrice !== null && workspace.agency?.sellers.some(
    (seller) => !seller.suspendedAt && (seller.prices[item.id] ?? item.price ?? 0) >= item.agencyPrice!,
  )));
  const offer = choices.find(({ id }) => id === initialOffer);
  const selected = offer?.id ?? (!agency && initialOffer === "membership" ? "membership" : "");
  const router = useRouter();
  return <>
    <Heading title={selected ? offer?.name ?? "멤버십 슬롯 광고 신청" : agency ? "소속 셀러 광고 신청" : "라이브 방송 광고 신청"}
      description={agency ? "홍보할 방송의 소속 셀러와 광고 상품을 선택하세요. 광고비는 에이전시 충전금에서 공급가로 예치돼요." : "홍보할 방송의 일정과 주소를 등록하고 광고 소재를 준비하세요. 신청하기 전에 집행 조건과 광고비를 확인할 수 있어요."} />
    <div className="card form-card stack">
      <label>광고 상품<select value={selected} onChange={(event) => {
        const id = event.target.value;
        const channel = initialChannel ? `&channel=${encodeURIComponent(initialChannel)}` : "";
        router.push(agency ? id ? `/agency/apply?offer=${id}` : "/agency/apply" : id ? `/apply/${id}${channel ? `?${channel.slice(1)}` : ""}` : "/apply");
      }}>
        <option value="">광고 상품을 선택하세요</option>
        <optgroup label="개별 광고">{choices.filter((item) => !item.includes).map((item) => <option value={item.id} key={item.id}>{item.name} · {agency ? krw(item.agencyPrice!) : offerPrice(item)}</option>)}</optgroup>
        <optgroup label="방송 패키지">{choices.filter((item) => item.includes).map((item) => <option value={item.id} key={item.id}>{item.name} · {agency ? krw(item.agencyPrice!) : offerPrice(item)}</option>)}</optgroup>
        {!agency && <option value="membership">멤버십 슬롯 사용</option>}
      </select></label>
      {!selected && <p className="subtle">{initialOffer ? "이번 방송에 신청할 수 있는 다른 상품을 선택해 주세요." : agency && !choices.length ? "소속 셀러와 에이전시 공급가가 등록되면 광고를 신청할 수 있어요." : "방송 예고, 당일 유입, 구매 유도 중 이번 광고의 목표에 맞는 상품을 선택하세요."}</p>}
    </div>
    {selected && <Wizard key={selected} {...{ workspace, initialChannel, update, busy }} offerId={selected} offer={offer} />}
  </>;
}

const initialValues = (workspace: Workspace, offer: Choice | undefined, channel?: Channel) => ({
  title: "", platform: channel?.platform ?? workspace.user?.platforms[0] ?? "", otherPlatform: channel?.otherPlatform ?? workspace.user?.otherPlatform ?? "",
  channelUrl: channel?.url ?? "", startsAt: "", creativeUrl: "", notes: "",
  sellerId: workspace.agency?.sellers.find(({ suspendedAt }) => !suspendedAt)?.id ?? "", quantity: String(offer?.minQuantity ?? 1), slots: "1",
});

function Wizard({ workspace, offerId, offer, initialChannel, update, busy }: Props & { offerId: string; offer?: Choice }) {
  const router = useRouter();
  const [config, setConfig] = useState<FormData | null>(null);
  const [values, setValues] = useState(() => initialValues(workspace, offer, workspace.channels.find(({ id }) => id === initialChannel)));
  const [answers, setAnswers] = useState<AdAnswers>({});
  const [assetId, setAssetId] = useState("");
  const [assets, setAssets] = useState<AdAsset[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [managedChannels, setManagedChannels] = useState<Channel[]>([]);
  const key = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const agency = workspace.user?.role === "agency";
  const sellers = workspace.agency?.sellers.filter((seller) => !seller.suspendedAt && offer?.agencyPrice != null && (seller.prices[offerId] ?? offer.price ?? 0) >= offer.agencyPrice) ?? [];
  const seller = sellers.find(({ id }) => id === values.sellerId);
  const pendingKey = `liveboost-ad:${workspace.user?.email ?? ""}:${agency ? values.sellerId : ""}:${offerId}`;
  const channels = agency ? managedChannels : workspace.channels;
  const slots = offerId === "membership";
  const unitPrice = agency ? offer?.agencyPrice : offer?.price;

  useEffect(() => {
    const controller = new AbortController();
    adRequest<FormData>(`offer=${offerId}`, { signal: controller.signal }).then((data) => {
      setConfig(data);
      setAssets(data.assets);
      if (data.draft) {
        const { version, step, answers, values, assetId, requestKey } = data.draft;
        // "이 채널로 광고 신청"으로 들어왔다면 저장한 초안보다 방금 고른 채널을 우선한다.
        const chosen = workspace.channels.find(({ id }) => id === initialChannel);
        setValues((current) => ({ ...current, ...values, ...(chosen ? { platform: chosen.platform, otherPlatform: chosen.otherPlatform, channelUrl: chosen.url } : {}) }));
        setAnswers(answers);
        setAssetId(data.assets.some(({ id }) => id === assetId) ? assetId! : "");
        setStep(version === data.form.version ? Math.min(step, data.form.steps.length + 4) : 0);
        key.current = requestKey;
        setMessage(version === data.form.version ? "임시 저장한 신청서를 불러왔어요." : "이전 입력을 불러왔어요. 변경된 양식을 처음부터 확인해 주세요.");
      }
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
    // 채널 목록은 신청서를 처음 열 때의 값만 사용한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerId]);

  useEffect(() => {
    if (!agency || !values.sellerId) return;
    const controller = new AbortController();
    adRequest<{ channels: Channel[] }>(`channelsFor=${encodeURIComponent(values.sellerId)}`, { signal: controller.signal })
      .then(({ channels }) => setManagedChannels(channels))
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [agency, values.sellerId]);

  if (!config) return error ? <p className="form-error" role="alert">{error}</p> : <p role="status">신청 양식을 불러오는 중…</p>;
  const recipe = config.form.steps;
  const times = offerId === "time" ? "희망 시작 일시" : "방송 또는 광고 시작 일시";
  const isLive = ["live", "live-quick", "alert", "membership"].includes(offerId) || !!offer?.includes;
  const steps = ["기본 정보", isLive ? "방송 정보" : "집행 일정 및 랜딩", ...recipe.map(({ title }) => title), "광고 소재", "예산 설정", "최종 확인"];
  const material = steps.length - 3;
  const budget = steps.length - 2;
  const final = steps.length - 1;
  const detail = recipe[step - 2];
  const selectedAsset = assets.find(({ id }) => id === assetId);
  const selectedAssetAllowed = selectedAsset && config.form.assetKinds.some((kind) => selectedAsset.mime.startsWith(`${kind}/`)) &&
    selectedAsset.length <= config.form.assetLimitMb * 1024 ** 2;
  const quantity = Number(values.quantity);
  const price = unitPrice && Number.isSafeInteger(quantity) && quantity > 0 ? adTotal(unitPrice, quantity, config.surchargeBps) : 0;
  const balance = workspace.wallet?.balance ?? 0;
  const shortage = Math.max(0, price - balance);
  const set = (field: keyof typeof values, value: string) => setValues((current) => ({ ...current, [field]: value }));
  const validHttps = (value: string) => URL.canParse(value) && new URL(value).protocol === "https:" && !new URL(value).username && !new URL(value).password;

  function stepError(index: number): string | null {
    if (index === 0 && (!values.title.trim() || (agency && !seller))) return "광고 이름과 신청할 계정을 확인해 주세요.";
    if (index === 1) {
      if (!platforms.includes(values.platform) || (values.platform === "기타" && !values.otherPlatform.trim())) return "방송 또는 판매 플랫폼을 선택해 주세요.";
      if (!validHttps(values.channelUrl)) return "방송 또는 상품 랜딩의 HTTPS 주소를 입력해 주세요.";
      if (!values.startsAt || !Number.isFinite(Date.parse(`${values.startsAt}:00+09:00`)) || Date.parse(`${values.startsAt}:00+09:00`) <= Date.now()) return "현재 이후의 시작 일시를 입력해 주세요.";
    }
    const configured = recipe[index - 2];
    if (configured) {
      for (const field of configured.fields) {
        const error = adAnswerError(field, answers[field.key]);
        if (error) return error;
      }
      if (configured.fields.some(({ key }) => key === "endTime") && answers.endTime && answers.endTime <= values.startsAt) return "종료 일시는 시작 이후로 지정해 주세요.";
    }
    if (index === material) {
      if (values.creativeUrl && !validHttps(values.creativeUrl)) return "광고 소재의 HTTPS 링크를 확인해 주세요.";
      if ((assetId || config?.form.assetRequired) && !selectedAssetAllowed) return "이 상품에 허용된 형식과 용량의 소재를 등록해 주세요.";
      if ((offerId === "shorts" || offer?.includes?.some((item) => item.includes("쇼츠") || item.includes("숏폼"))) &&
          !answers.videoUrl && !selectedAsset?.mime.startsWith("video/")) return "숏폼 영상 파일 또는 HTTPS 영상 링크를 등록해 주세요.";
    }
    if (index === budget) {
      if (slots) {
        if (!Number.isInteger(Number(values.slots)) || Number(values.slots) < 1 || Number(values.slots) > (workspace.membership?.remaining ?? 0)) return "사용할 수 있는 멤버십 슬롯 수를 확인해 주세요.";
      } else if (!offer || !Number.isSafeInteger(quantity) || quantity < offer.minQuantity || quantity > offer.maxQuantity) return "상품의 신청 수량 범위를 확인해 주세요.";
      if (!slots && unitPrice != null && price < config!.minimum) return `최소 신청 금액은 ${krw(config!.minimum)}이에요.`;
      if (seller?.monthlyAdBudget != null && seller.monthAllocated + price > seller.monthlyAdBudget) return "선택한 셀러의 월 광고 예산이 부족해요.";
      if (shortage) return "충전 잔액이 부족해요.";
    }
    return null;
  }

  function move(next: number) {
    setStep(next);
    setError("");
    setMessage("");
    setRemoving(false);
    requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: "nearest" }); });
  }

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = stepError(step);
    if (problem) { setError(problem); return; }
    if (step < final) { move(step + 1); return; }
    for (let index = 0; index < final; index++) {
      const error = stepError(index);
      if (error) { move(index); setError(error); return; }
    }
    try { key.current = sessionStorage.getItem(pendingKey) ?? key.current; } catch {}
    key.current ??= crypto.randomUUID();
    try { sessionStorage.setItem(pendingKey, key.current); } catch {}
    const result = await update({
      ...values, offerId, quantity, slots: Number(values.slots), expectedPrice: unitPrice, expectedTotal: price, action: "createCampaign",
      requestKey: key.current, application: { version: config?.form.version, answers, assetId: assetId || undefined },
    }, { success: "광고를 신청했어요." });
    const id = result?.result?.campaignId;
    if (typeof id === "string") {
      try { sessionStorage.removeItem(pendingKey); } catch {}
      router.push(agency ? `/agency/campaigns?campaign=${id}` : `/schedule?campaign=${id}`);
    }
  }

  async function persist() {
    setPending(true);
    setError("");
    setMessage("");
    key.current ??= crypto.randomUUID();
    try {
      await adRequest("", adJson({ action: "saveDraft", offer: offerId,
        draft: { version: config?.form.version, step, values, answers, assetId: assetId || undefined, requestKey: key.current } }));
      setMessage("임시 저장했어요. 이 상품을 다시 열면 이어서 작성할 수 있어요.");
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  async function upload(file?: File) {
    if (!file) return;
    setError("");
    if (!config || file.size > config.form.assetLimitMb * 1024 ** 2) {
      setError(`소재는 ${config?.form.assetLimitMb ?? 20}MB 이하로 등록해 주세요.`);
      return;
    }
    setPending(true);
    try {
      const { asset } = await adRequest<{ asset: AdAsset }>(`filename=${encodeURIComponent(file.name)}`, {
        method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
      });
      setAssets((prior) => [asset, ...prior]);
      setAssetId(asset.id);
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  async function removeAsset() {
    setPending(true);
    setError("");
    try {
      const { assets } = await adRequest<{ assets: AdAsset[] }>("", adJson({ action: "deleteAsset", asset: assetId }));
      setAssets(assets);
      setAssetId("");
      setMessage("저장한 소재를 삭제했어요.");
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); setRemoving(false); }
  }

  return <form className="form-columns" onSubmit={advance} noValidate>
    <section className="card form-card stack" aria-label="광고 신청 단계">
      <div className="panel-head"><h2 ref={heading} tabIndex={-1}>{steps[step]}</h2><span className="subtle">{step + 1} / {steps.length}단계</span></div>
      <progress value={step + 1} max={steps.length} aria-label="신청 단계 진행률" style={{ width: "100%" }} />
      {step === 0 && <>
        {agency && <label>소속 셀러<select value={values.sellerId} onChange={(event) => {
          const seller = sellers.find(({ id }) => id === event.target.value);
          key.current = undefined;
          setManagedChannels([]);
          setValues((current) => ({ ...current, sellerId: event.target.value, platform: seller?.platforms[0] ?? "", otherPlatform: seller?.otherPlatform ?? "", channelUrl: "" }));
        }}><option value="">셀러 선택</option>{sellers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label>광고 이름<input value={values.title} onChange={(event) => set("title", event.target.value)} maxLength={100} required placeholder="금요일 저녁 뷰티 특가" /></label>
        <label>요청 사항 <small>선택</small><textarea value={values.notes} onChange={(event) => set("notes", event.target.value)} maxLength={1000} /></label>
      </>}
      {step === 1 && <>
        {channels.length > 0 && <label>저장한 방송 채널 불러오기<select defaultValue="" onChange={(event) => {
          const channel = channels.find(({ id }) => id === event.target.value);
          if (channel) setValues((current) => ({ ...current, platform: channel.platform, otherPlatform: channel.otherPlatform, channelUrl: channel.url }));
        }}><option value="">직접 입력</option>{channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select></label>}
        <label>방송·판매 플랫폼<select value={values.platform} onChange={(event) => set("platform", event.target.value)} required>
          <option value="">선택하세요</option>{platforms.map((platform) => <option key={platform}>{platform}</option>)}
        </select></label>
        {values.platform === "기타" && <label>플랫폼 이름<input value={values.otherPlatform} onChange={(event) => set("otherPlatform", event.target.value)} maxLength={100} required /></label>}
        <label>방송 또는 상품 랜딩 URL<input type="url" value={values.channelUrl} onChange={(event) => set("channelUrl", event.target.value)} maxLength={2048} required placeholder="https://" /></label>
        <label>{times} <small>한국 시간</small><input type="datetime-local" value={values.startsAt} onChange={(event) => set("startsAt", event.target.value)} required /></label>
      </>}
      {detail?.fields.map(({ key, required, limit }) => {
        const { kind, label } = adFields[key];
        const input = { value: answers[key] ?? "", maxLength: limit, required, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setAnswers((current) => ({ ...current, [key]: event.target.value })) };
        return <label key={key}>{label}{!required && <small>선택</small>}{kind === "textarea" ? <textarea {...input} /> : <input type={kind} {...input} />}</label>;
      })}
      {step === material && <>
        <p className="subtle">라이브부스트 접수 기준 · {config.form.assetKinds.map((kind) => kind === "image" ? "PNG, JPG, WEBP" : "MP4").join(" / ")} · 최대 {config.form.assetLimitMb}MB</p>
        <label>광고 소재 파일<input type="file" accept={config.form.assetKinds.map((kind) => kind === "image" ? "image/png,image/jpeg,image/webp" : "video/mp4").join(",")} disabled={pending} onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => void upload(event.target.files?.[0])} /></label>
        {assets.length > 0 && <label>등록한 소재 다시 쓰기<select value={assetId} onChange={(event) => { setAssetId(event.target.value); setRemoving(false); }}>
          <option value="">파일 없음</option>{assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
        </select></label>}
        {selectedAsset && (removing ? <div className="summary-box stack"><strong>이 소재 파일을 삭제할까요?</strong><p>삭제한 파일은 되돌릴 수 없어요. 이미 신청에 사용한 소재는 삭제되지 않아요.</p>
          <div className="button-row"><button type="button" className="button primary compact" disabled={pending} onClick={() => void removeAsset()}>소재 삭제</button>
            <button type="button" className="button outline compact" onClick={() => setRemoving(false)}>돌아가기</button></div></div>
          : <div className="button-row"><button type="button" className="button outline compact" disabled={pending} onClick={() => setRemoving(true)}>선택한 소재 삭제</button></div>)}
        <label>외부 광고 소재 링크 <small>선택</small><input type="url" value={values.creativeUrl} onChange={(event) => set("creativeUrl", event.target.value)} maxLength={2048} placeholder="https://" /></label>
        {validHttps(values.creativeUrl) && <a className="inline-link" href={values.creativeUrl} target="_blank" rel="noreferrer">소재 링크 미리보기</a>}
      </>}
      {(step === material || step === final) && selectedAsset && <div>
        {selectedAsset.mime.startsWith("video/") ? <video controls preload="metadata" src={assetUrl(selectedAsset.id)} style={{ width: "100%", maxHeight: "20rem" }} /> :
          // 계정 권한으로 보호되는 사용자 소재는 브라우저에서 직접 표시합니다.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(selectedAsset.id)} alt={selectedAsset.name} style={{ maxWidth: "100%", maxHeight: "20rem", objectFit: "contain" }} />}
      </div>}
      {step === budget && (slots
        ? <label>사용할 슬롯 <small>남은 슬롯 {workspace.membership?.remaining ?? 0}개</small><input type="number" min={1} max={workspace.membership?.remaining ?? 0} value={values.slots} onChange={(event) => set("slots", event.target.value)} required /></label>
        : <label>광고 신청 수량 <small>{offer?.minQuantity}~{offer?.maxQuantity}</small><input type="number" min={offer?.minQuantity} max={offer?.maxQuantity} value={values.quantity} onChange={(event) => set("quantity", event.target.value)} required /></label>)}
      {step === final && <dl className="receipt">
        <div><dt>광고 이름</dt><dd>{values.title}</dd></div>
        {seller && <div><dt>소속 셀러</dt><dd>{seller.name}</dd></div>}
        <div><dt>시작 일시</dt><dd>{values.startsAt.replace("T", " ")} (한국 시간)</dd></div>
        <div><dt>랜딩 URL</dt><dd style={{ overflowWrap: "anywhere" }}>{values.channelUrl}</dd></div>
        {offer?.includes && <div><dt>패키지 구성</dt><dd>{offer.includes.join(", ")}</dd></div>}
        {recipe.flatMap(({ fields }) => fields).filter(({ key }) => answers[key]).map(({ key }) => <div key={key}><dt>{adFields[key].label}</dt><dd style={{ overflowWrap: "anywhere" }}>{key === "endTime" ? answers[key]?.replace("T", " ") : answers[key]}</dd></div>)}
        {values.notes && <div><dt>요청 사항</dt><dd>{values.notes}</dd></div>}
      </dl>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p role="status" className="subtle">{message}</p>}
      <div className="button-row">
        <button type="button" className="button soft" onClick={() => move(step - 1)} disabled={step === 0 || busy || pending}>이전</button>
        <button type="button" className="button soft" onClick={() => void persist()} disabled={busy || pending}>임시 저장</button>
        <button type="submit" className="button primary" disabled={busy || pending}>{busy ? "신청 중…" : step !== final ? "다음" : price ? `${krw(price)} 예치하고 신청` : "광고 신청 제출"}</button>
      </div>
    </section>
    <aside className="card form-card stack">
      <h2>광고 예산</h2>
      <dl className="receipt">
        <div><dt>현재 충전금</dt><dd>{krw(balance)}</dd></div>
        {slots ? <div><dt>광고 클릭 목표</dt><dd>{number((Number(values.slots) || 0) * clickTargetPerSlot)}회</dd></div>
          : <div><dt>{agency ? "에이전시 공급가 합계" : "예상 예치금"}</dt><dd>{unitPrice == null ? "검수 후 견적" : krw(price)}</dd></div>}
        {config.surchargeBps > 0 && !slots && <div><dt>상품 할증</dt><dd>{config.surchargeBps / 100}%</dd></div>}
        {config.minimum > 0 && !slots && <div><dt>최소 예산</dt><dd>{krw(config.minimum)}</dd></div>}
        {seller?.monthlyAdBudget != null && <div><dt>셀러의 이번 달 남은 예산</dt><dd>{krw(Math.max(0, seller.monthlyAdBudget - seller.monthAllocated))}</dd></div>}
        <div className="total"><dt>예치 후 예상 잔액</dt><dd className={shortage ? "minus" : ""}>{krw(balance - price)}</dd></div>
      </dl>
      {shortage > 0 && <Link className="button soft" href={`${agency ? "/agency/wallet" : "/wallet"}?amount=${Math.max(chargePolicy.min, shortage)}`}>충전하기</Link>}
      {slots && !workspace.membership?.remaining && <Link href="/membership" className="inline-link">사용할 수 있는 멤버십 슬롯 확인</Link>}
      <p className="small-note">임시 저장에는 요금이 발생하지 않아요. 최종 신청에서는 가격과 수량을 다시 확인해요.</p>
    </aside>
  </form>;
}
