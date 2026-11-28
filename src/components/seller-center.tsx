"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { BarChart3, Bell, CalendarDays, CircleHelp, ClipboardList, House, Layers3, LogOut, Plus, Radio, Repeat2, Shield, ShoppingCart, Sparkles, Star, Ticket, Video } from "lucide-react";
import { clickTargetPerSlot, findOffer, number, offerPrice, offers, packages, plans, platforms, won, type Offer } from "@/lib/catalog";
import { estimate, seoulTime, statusLabel, type Campaign, type Section, type Status, type Workspace } from "@/lib/workspace";
import { workspaceAction } from "./account";
import { Brand } from "./brand";

const nav = [
  { id: "dashboard", name: "셀러 홈", icon: House },
  { id: "catalog", name: "광고 상품", icon: Layers3 },
  { id: "membership", name: "월정액 슬롯", icon: Ticket },
  { id: "schedule", name: "광고 일정", icon: CalendarDays },
  { id: "calculator", name: "효율 계산기", icon: BarChart3 },
] as const;
const icons = { radio: Radio, bell: Bell, video: Video, ticket: Ticket, sparkles: Sparkles, cart: ShoppingCart, repeat: Repeat2, star: Star, layers: Layers3 };
const localDate = (iso: string) => seoulTime(iso, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "numeric" });
type Update = (input: Record<string, unknown>) => Promise<boolean>;
const emptyWorkspace: Workspace = { user: null, campaigns: [], membership: null };

function OfferCard({ offer }: { offer: Offer }) {
  const Icon = icons[offer.icon as keyof typeof icons];
  return <article className="card offer-card">
    <span className={`offer-icon ${offer.color}`}><Icon size={22} aria-hidden /></span>
    <span className="offer-category">{offer.category}</span>
    <h2>{offer.name}</h2>
    <p>{offer.description}</p>
    {offer.includes && <ul>{offer.includes.map((value) => <li key={value}>{value}</li>)}</ul>}
    <div className="offer-outcome">{offer.clicks && offer.includes ? `광고 클릭 ${number(offer.clicks)}회 목표` : offer.outcome}</div>
    <div className="offer-bottom"><strong>{offerPrice(offer)}</strong><Link href={`/apply?offer=${offer.id}`} className="button soft compact">{offer.price === null ? "견적 신청" : "신청하기"}</Link></div>
  </article>;
}

function Catalog() {
  const [mode, setMode] = useState<"single" | "package">("single");
  const [category, setCategory] = useState("전체");
  const visible = mode === "package" ? packages : offers.filter((offer) => category === "전체" || offer.category === category);
  return <>
    <Heading title="광고 상품" description="방송 목표에 맞춰 개별 광고나 패키지를 고르세요." />
    <div className="segmented" aria-label="상품 형태">
      <button aria-pressed={mode === "single"} onClick={() => setMode("single")}>개별 광고</button>
      <button aria-pressed={mode === "package"} onClick={() => setMode("package")}>방송 패키지</button>
    </div>
    {mode === "single" && <div className="filters" aria-label="광고 목적">{["전체", "방송 유입", "사전 홍보", "콘텐츠", "구매 전환"].map((item) =>
      <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
    )}</div>}
    <div className="cards-grid">{visible.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
    <p className="small-note">표시 가격과 클릭 수는 기획안 기준입니다. 목표 클릭 수는 시청자 또는 구매자 수와 다릅니다.</p>
  </>;
}

function Heading({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>;
}

function SignInCard({ next, title = "셀러 계정으로 계속하세요" }: { next: string; title?: string }) {
  return <div className="card empty-card"><Radio size={26} aria-hidden /><h2>{title}</h2>
    <div className="button-row"><Link className="button primary" href={`/signup?next=${encodeURIComponent(next)}`}>라이브셀러로 가입하기</Link><Link className="button soft" href={`/login?next=${encodeURIComponent(next)}`}>로그인</Link></div>
  </div>;
}

function MembershipView({ workspace, update, busy }: { workspace: Workspace; update: Update; busy: boolean }) {
  const { user, membership } = workspace;
  const [confirm, setConfirm] = useState("");
  const plan = plans.find(({ id }) => id === confirm);
  return <>
    <Heading title="월정액 슬롯" description="정기 방송 일정에 필요한 광고 슬롯을 배정하세요." />
    {membership && <section className="membership-banner">
      <div><span>이용 중인 멤버십</span><h2>{membership.name}</h2><p>남은 슬롯 {membership.remaining}개 / {membership.slots}개 · {localDate(membership.expiresAt)}까지</p></div>
      <Link className="button primary" href="/apply?offer=membership">방송에 슬롯 배정</Link>
    </section>}
    <div className="cards-grid plan-grid">{plans.map((item) => <article className="card plan-card" key={item.id}>
      <span className="offer-icon blue"><Ticket size={22} aria-hidden /></span>
      <h2>{item.name}</h2><p>{item.description}</p><strong>{won(item.price)} <small>/ 월</small></strong>
      <ul><li>월 {item.slots}개 슬롯</li><li>월 {number(item.slots * clickTargetPerSlot)}회 광고 클릭 목표</li>{item.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
      {user?.role === "seller" ? <button className="button soft full" disabled={busy || !!membership} onClick={() => setConfirm(item.id)}>체험 시작</button>
        : <Link href="/login?next=%2Fmembership" className="button soft full">로그인 후 이용</Link>}
    </article>)}</div>
    {plan && !membership && <section className="card confirmation"><h2>{plan.name} 체험 멤버십 시작</h2>
      <p>실제로 결제하지 않고 30일간 사용할 수 있는 슬롯 {plan.slots}개를 지급해요.</p>
      <div className="button-row"><button className="button primary" disabled={busy} onClick={async () => {
        if (await update({ action: "activateMembership", planId: plan.id })) setConfirm("");
      }}>체험 멤버십 활성화</button><button className="button soft" disabled={busy} onClick={() => setConfirm("")}>닫기</button></div>
    </section>}
    <p className="small-note">표시 가격과 클릭 수는 기획안 기준입니다. 한 방송에 여러 슬롯을 사용할 수 있어요.</p>
  </>;
}

function Apply({ workspace, initialOffer, update, busy }: { workspace: Workspace; initialOffer?: string; update: Update; busy: boolean }) {
  const [offerId, setOffer] = useState(initialOffer === "membership" || findOffer(initialOffer ?? "") ? initialOffer! : "live");
  const [platform, setPlatform] = useState(workspace.user?.platforms[0] ?? "");
  const [slotCount, setSlotCount] = useState(1);
  const key = useRef<string | null>(null);
  const router = useRouter();
  const offer = findOffer(offerId);
  const membership = workspace.membership;
  const slots = offerId === "membership";
  const returnTo = `/apply?offer=${offerId}`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    key.current ??= crypto.randomUUID();
    if (await update({ ...values, notes: values.notes ?? "", action: "createCampaign", offerId, slots: slotCount, requestKey: key.current })) {
      router.push("/schedule");
    }
  }
  return <>
    <Heading title="광고 신청" description="홍보할 방송 정보와 집행할 광고를 등록하세요." />
    {workspace.user?.role !== "seller" ? <SignInCard next={returnTo} /> :
      <form className="form-columns" onSubmit={submit}>
        <div className="card form-card stack">
          <h2>방송 정보</h2>
          <label>방송 이름<input name="title" maxLength={100} required placeholder="예: 금요일 저녁 뷰티 특가" /></label>
          <label>방송 플랫폼<select name="platform" value={platform} onChange={(event) => setPlatform(event.target.value)} required>
            <option value="">플랫폼을 선택하세요</option>{platforms.map((item) => <option key={item}>{item}</option>)}
          </select></label>
          {platform === "기타" && <label>기타 플랫폼 이름<input name="otherPlatform" defaultValue={workspace.user.otherPlatform} maxLength={100} required /></label>}
          <label>방송 또는 쇼핑 페이지 주소<input type="url" name="channelUrl" placeholder="https://" maxLength={2048} required /></label>
          <label>방송 시작 일시 <small>한국 시간</small><input type="datetime-local" name="startsAt" required /></label>
          <label>광고 요청 사항 <small>선택</small><textarea name="notes" maxLength={1000} placeholder="홍보할 상품, 할인 혜택, 희망 타깃 등을 알려주세요." /></label>
        </div>
        <div className="card form-card stack">
          <h2>신청 내용</h2>
          <label>광고 상품<select value={offerId} onChange={(event) => setOffer(event.target.value)}>
            <optgroup label="개별 광고">{offers.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</optgroup>
            <optgroup label="방송 패키지">{packages.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</optgroup>
            <option value="membership">멤버십 슬롯</option>
          </select></label>
          {slots && <label>사용할 슬롯<input type="number" min={1} max={membership?.remaining || 1} value={slotCount} onChange={(event) => setSlotCount(Number(event.target.value))} required /></label>}
          <div className="summary-box">
            <span>{slots ? "예상 클릭 목표" : "제안 가격"}</span>
            <strong>{slots ? `${number(slotCount * clickTargetPerSlot)}회` : offer && offerPrice(offer)}</strong>
            <span>{slots ? `현재 사용 가능 ${membership?.remaining ?? 0}개` : offer?.outcome}</span>
          </div>
          {slots && !membership?.remaining && <Link href="/membership" className="inline-link">사용할 수 있는 멤버십 슬롯 확인</Link>}
          <p className="small-note">로컬 체험 신청입니다. 실제 결제와 광고 집행은 진행되지 않아요.</p>
          <button className="button primary full" type="submit" disabled={busy || (slots && !membership?.remaining)}>{busy ? "신청 중…" : "광고 신청 제출"}</button>
        </div>
      </form>}
  </>;
}

const operationSteps: Partial<Record<Status, [Status, string][]>> = {
  requested: [["approved", "승인"], ["rejected", "반려"]],
  approved: [["scheduled", "모의 예약"], ["cancelled", "취소"]],
  scheduled: [["live", "집행 시작"], ["cancelled", "취소"]],
  live: [["completed", "집행 완료"]],
};

function CampaignRow({ campaign, admin, busy, update }: { campaign: Campaign; admin: boolean; busy: boolean; update: Update }) {
  const [metric, setMetric] = useState(false);
  const [confirm, setConfirm] = useState<[Status, string] | null>(null);
  const steps = admin ? operationSteps[campaign.status] ?? [] : campaign.status === "requested" ? [["cancelled", "신청 취소"]] as [Status, string][] : [];
  const metrics = [["clicks", "광고 클릭"], ["visits", "상품 방문"], ["orders", "구매 건수"], ["revenue", "구매 매출"]] as const;
  const renderMetric = (field: typeof metrics[number][0]) => {
    const value = campaign[field];
    return value !== null ? field === "revenue" ? won(value) : number(value) : "미등록";
  };
  async function submitMetrics(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = new FormData(event.currentTarget);
    const fields = Object.fromEntries(metrics.map(([key]) => [key, submitted.get(key) === "" ? null : Number(submitted.get(key))]));
    if (await update({ action: "saveMetrics", id: campaign.id, ...fields })) setMetric(false);
  }
  return <article className="card campaign-row">
    <div className="campaign-top"><div>
      <span className={`status ${campaign.status}`}>{statusLabel[campaign.status]}</span>
      <h2>{campaign.title}</h2><p>{campaign.platform} · {localDate(campaign.startsAt)}</p>
    </div><div className="campaign-product"><strong>{campaign.offerName}</strong><p>{campaign.slots ? `슬롯 ${campaign.slots}개` : campaign.price === null ? "견적 대기" : won(campaign.price)}</p></div></div>
    <details><summary>신청 및 성과 상세</summary>
      <div className="campaign-details">
        <a className="inline-link" href={campaign.channelUrl} target="_blank" rel="noreferrer">방송 또는 쇼핑 페이지 열기</a>
        {campaign.notes && <p>{campaign.notes}</p>}
        {campaign.clickTarget !== null && <p>광고 클릭 목표 {number(campaign.clickTarget)}회</p>}
        <dl className="metrics">{metrics.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{renderMetric(field)}</dd></div>)}</dl>
      </div>
    </details>
    <div className="button-row">
      {steps.map(([status, label]) => <button key={status} disabled={busy} className={`button compact ${status === "cancelled" || status === "rejected" ? "outline" : "soft"}`} onClick={async () => {
        if (status === "cancelled" || status === "rejected") setConfirm([status, label]);
        else await update({ action: "changeStatus", id: campaign.id, status });
      }}>{label}</button>)}
      {admin && (campaign.status === "live" || campaign.status === "completed") && <button className="button soft compact" onClick={() => setMetric(!metric)}>{metric ? "성과 입력 닫기" : "성과 입력"}</button>}
    </div>
    {confirm && <div className="summary-box" role="group" aria-label="신청 상태 변경 확인"><strong>{confirm[1]}할까요?</strong>
      <div className="button-row"><button className="button primary compact" disabled={busy} onClick={async () => {
        if (await update({ action: "changeStatus", id: campaign.id, status: confirm[0] })) setConfirm(null);
      }}>확인</button><button disabled={busy} className="button outline compact" onClick={() => setConfirm(null)}>돌아가기</button></div></div>}
    {metric && <form className="stack metrics-form" onSubmit={submitMetrics}>
      <div className="field-pair">{metrics.map(([field, label]) => <label key={field}>{label}<input type="number" min={0} step={1} name={field} defaultValue={campaign[field] ?? ""} /></label>)}</div>
      <button type="submit" className="button primary compact" disabled={busy}>성과 저장</button>
    </form>}
  </article>;
}

function Schedule({ workspace, update, busy, admin }: { workspace: Workspace; update: Update; busy: boolean; admin: boolean }) {
  const [tab, setTab] = useState("전체");
  const filters = admin ? ["전체", "검수 대기", "예약 완료", "집행 중", "완료"] : ["전체", "검수 대기", "예약 완료", "완료"];
  const campaigns = workspace.campaigns.filter(({ status }) => tab === "전체" || statusLabel[status] === tab);
  const allowed = admin ? workspace.user?.role === "operator" : workspace.user?.role === "seller";
  return <>
    <Heading title={admin ? "광고 검수" : "광고 일정"} description={admin ? "체험 신청을 검수하고 모의 집행 상태와 성과를 기록하세요." : "신청 내역, 방송 일정, 광고 성과를 확인하세요."}>
      {!admin && <Link href="/apply" className="button primary"><Plus size={18} aria-hidden />새 광고 신청</Link>}
    </Heading>
    {!allowed ? (admin ? <div className="card empty-card"><Shield size={26} aria-hidden /><h2>운영자 계정으로 로그인하세요</h2><Link href="/login" className="button primary">로그인</Link></div> : <SignInCard next="/dashboard" />) :
      <><div className="filters">{filters.map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
        <div className="stack">{campaigns.length ? campaigns.map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} admin={admin} busy={busy} update={update} />) :
          <div className="card empty-card"><CalendarDays size={30} aria-hidden /><h2>{tab === "전체" ? "아직 등록된 광고가 없어요" : "이 상태의 광고가 없어요"}</h2>{!admin && <Link className="button soft" href="/catalog">광고 상품 보기</Link>}</div>}</div></>}
  </>;
}

function Calculator() {
  const [adCost, setAdCost] = useState(99000);
  const [clicks, setClicks] = useState(5000);
  const [conversion, setConversion] = useState(0.3);
  const [orderValue, setOrderValue] = useState(40000);
  const [margin, setMargin] = useState(25);
  const result = estimate(adCost, clicks, conversion, orderValue, margin);
  const pct = (value: number | null) => value === null ? "—" : `${Number(value.toFixed(3)).toLocaleString("ko-KR")}%`;
  const fields = [
    ["광고비 (원)", adCost, setAdCost, 1, 1000000000],
    ["예상 광고 클릭 (회)", clicks, setClicks, 1, 100000000],
    ["가정 구매 전환율 (%)", conversion, setConversion, 0.01, 100],
    ["평균 주문 금액 (원)", orderValue, setOrderValue, 1, 100000000],
    ["광고비 차감 전 공헌이익률 (%)", margin, setMargin, 0.1, 100],
  ] as const;
  return <>
    <Heading title="광고 효율 계산기" description="광고비와 판매 조건을 바꿔 예상 손익을 비교해 보세요. 아래 결과는 입력값을 바탕으로 한 추정치예요." />
    <div className="form-columns calculator-layout">
      <div className="card form-card stack"><h2>광고와 판매 조건</h2>{fields.map(([label, value, set, step, max]) =>
        <label key={label}>{label}<input type="number" min={0} max={max} step={step} value={value} onChange={(event) => set(Math.min(max, Math.max(0, Number(event.target.value))))} /></label>)}</div>
      <div className="card form-card calc-result"><BarChart3 size={26} aria-hidden /><h2>예상 결과</h2>
        <dl>{[
          ["예상 구매", `${number(result.orders)}건`], ["예상 구매 매출", won(result.revenue)],
          ["예상 광고비 대비 매출 (ROAS)", pct(result.roas)], ["예상 구매 1건당 광고비", result.acquisitionCost === null ? "—" : won(result.acquisitionCost)],
          ["손익분기 구매 전환율", pct(result.breakEven)], ["광고비 차감 후 공헌이익", won(result.contribution)],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>
    </div>
  </>;
}

function Dashboard({ workspace }: { workspace: Workspace }) {
  const { user, campaigns, membership } = workspace;
  return <>
    <Heading title={user ? `${user.name}님, 안녕하세요` : "라이브부스트 셀러 센터"} description="광고 상품을 찾고 방송 일정과 신청 내역을 관리하세요.">
      <Link href="/apply" className="button primary"><Plus size={18} aria-hidden />새 광고 신청</Link>
    </Heading>
    {user?.platforms.length ? <section className="card dashboard-profile"><h2>내 방송 플랫폼</h2><div className="filters">{user.platforms.map((platform) => <span key={platform}>{platform === "기타" ? user.otherPlatform : platform}</span>)}</div></section> : null}
    <div className="cards-grid stats">
      {[["등록한 광고", `${campaigns.length}건`, ClipboardList], ["집행 중 광고", `${campaigns.filter(({ status }) => status === "live").length}건`, Radio], ["남은 월정액 슬롯", membership ? `${membership.remaining}개` : "미사용", Ticket]].map(([label, value, Icon]) => {
        const StatIcon = Icon as typeof Radio;
        return <div className="card stat" key={String(label)}><span className="offer-icon blue"><StatIcon size={21} aria-hidden /></span><span>{String(label)}</span><strong>{String(value)}</strong></div>;
      })}
    </div>
    <div className="list-heading"><h2>방송에 맞는 광고</h2><Link href="/catalog" className="inline-link">전체 상품 보기</Link></div>
    <div className="cards-grid">{[offers[0], offers[1], packages[1]].map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
    {!user && <SignInCard next="/dashboard" title="가입하면 내 방송 광고를 신청할 수 있어요" />}
  </>;
}

export function SellerCenter({ section, initialOffer }: { section: Section; initialOffer?: string }) {
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/workspace", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("셀러 센터 정보를 불러올 수 없어요.");
        setWorkspace(await response.json());
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const update: Update = async (input) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      setWorkspace(await workspaceAction(input));
      if (input.action !== "signOut" && input.action !== "createCampaign") setNotice("변경 사항을 저장했어요.");
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "잠시 후 다시 시도해 주세요.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return <div className="workspace-shell">
    <a className="skip" href="#main-content">본문으로 이동</a>
    <header className="workspace-header"><Brand /><span>셀러 센터</span>
      <div className="workspace-account">{workspace.user
        ? <><span>{workspace.user.name}</span><button className="button outline compact" disabled={busy} onClick={() => update({ action: "signOut" })}><LogOut size={16} aria-hidden />로그아웃</button></>
        : <><Link href="/login">로그인</Link><Link className="button primary compact" href="/signup">셀러 가입</Link></>}</div>
    </header>
    <aside className="workspace-sidebar"><nav aria-label="셀러 센터 메뉴">
      {nav.map(({ id, name, icon: Icon }) => <Link href={`/${id}`} key={id} aria-current={section === id ? "page" : undefined}><Icon size={19} aria-hidden />{name}</Link>)}
      {workspace.user?.role === "operator" && <Link href="/operations" aria-current={section === "operations" ? "page" : undefined}><Shield size={19} aria-hidden />광고 검수</Link>}
    </nav><Link href="/" className="sidebar-help"><CircleHelp size={18} aria-hidden />서비스 안내</Link></aside>
    <main className="workspace-main" id="main-content">
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-success" role="status">{notice}</p>}
      {loading && (section === "apply" || section === "operations" || section === "schedule") ? <p role="status">불러오는 중…</p> : <>
        {section === "dashboard" && <Dashboard workspace={workspace} />}
        {section === "catalog" && <Catalog />}
        {section === "membership" && <MembershipView workspace={workspace} update={update} busy={busy} />}
        {section === "apply" && <Apply key={initialOffer} workspace={workspace} initialOffer={initialOffer} update={update} busy={busy} />}
        {(section === "schedule" || section === "operations") && <Schedule workspace={workspace} update={update} busy={busy} admin={section === "operations"} />}
        {section === "calculator" && <Calculator />}
      </>}
    </main>
  </div>;
}
