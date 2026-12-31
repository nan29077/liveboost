"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Building2, CalendarDays, Copy, House, Plus, Search, Share2, UserRound, Users, Wallet } from "lucide-react";
import { agencyCommission, billingLabel, statusLabel, type AgencyTab, type Campaign, type Status, type Workspace } from "@/lib/workspace";
import { PlatformOptions } from "./account";
import { Avatar } from "./avatar";
import { AppShell, type NavGroup } from "./app-shell";
import { CampaignHistory } from "./campaign-details";
import { SellerProfile } from "./seller-settings";
import { WalletView } from "./seller-center";
import { Apply } from "./ad-application";
import { AdCampaignOperations } from "./ad-campaign-operations";
import { Empty, fullDate, Heading, krw, Notices, Stat, useHashScroll, useWorkspace, type Update } from "./ui";

const groups: NavGroup[] = [
  { title: "에이전시", items: [
    { href: "/agency", name: "대시보드", short: "홈", icon: House, mobile: true },
    { href: "/agency/sellers", name: "소속 셀러 · 초대", short: "셀러", icon: Users, mobile: true },
    { href: "/agency/apply", name: "소속 셀러 광고 신청", short: "신청", icon: Plus, mobile: true },
    { href: "/agency/campaigns", name: "광고 집행 · 이력", short: "광고", icon: CalendarDays, mobile: true },
  ] },
  { title: "계정 · 결제", items: [
    { href: "/agency/wallet", name: "에이전시 충전금", icon: Wallet },
    { href: "/agency/profile", name: "내 정보", icon: UserRound },
  ] },
];

function Invitation({ code, inviteKey, siteUrl }: { code: string; inviteKey: string; siteUrl: string }) {
  const [origin, setOrigin] = useState(siteUrl);
  const [feedback, setFeedback] = useState("");
  useEffect(() => { if (!siteUrl) setOrigin(window.location.origin); }, [siteUrl]);
  const url = origin ? new URL(`/join/${inviteKey}`, origin).href : "";
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("클립보드에 복사했어요.");
    } catch { setFeedback("코드나 링크를 선택해 복사해 주세요."); }
  }
  async function share() {
    if (!navigator.share) return copy(url);
    try { await navigator.share({ title: "라이브부스트 셀러 초대", text: "소속 셀러로 가입하고 라이브 방송 광고를 함께 준비하세요.", url }); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) await copy(url); }
  }
  return <section className="card panel stack">
    <h2>셀러 초대</h2>
    <label>에이전시 코드<input value={code} readOnly /></label>
    <label>셀러 가입 링크<input value={url} readOnly onFocus={(event) => event.target.select()} /></label>
    {url.includes("127.0.0.1") || url.includes("localhost") ? <p className="subtle">현재 링크는 이 PC에서 열려요. 공개 주소를 설정하면 다른 기기에서 가입할 수 있어요.</p> : null}
    <div className="button-row">
      <button className="button outline compact" onClick={() => void copy(code)}><Copy size={16} aria-hidden />코드 복사</button>
      <button className="button soft compact" disabled={!url} onClick={() => void copy(url)}>링크 복사</button>
      <button className="button primary compact" disabled={!url} onClick={() => void share()}><Share2 size={16} aria-hidden />카카오톡 등 공유</button>
    </div>
    {feedback && <p className="subtle" role="status">{feedback}</p>}
  </section>;
}

function Members({ agency, siteUrl, busy, update }: { agency: NonNullable<Workspace["agency"]>; siteUrl: string; busy: boolean; update: Update }) {
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (await update({ ...values, action: "agencyRegisterSeller", platforms: selected }, { success: "소속 셀러 계정을 등록했어요." })) {
      setSelected([]); setShowForm(false);
    }
  }
  const results = agency.sellers.filter(({ name, email }) => `${name} ${email}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Heading title="소속 셀러 · 초대" description="방송 광고를 대신 운영할 셀러를 초대하거나 계정을 직접 등록하세요. 셀러별 광고비 한도도 설정할 수 있어요.">
      <button className="button primary" onClick={() => setShowForm(!showForm)}>{showForm ? "등록 닫기" : "셀러 등록"}</button>
    </Heading>
    <Invitation code={agency.code} inviteKey={agency.inviteKey} siteUrl={siteUrl} />
    {showForm && <form className="card panel stack" onSubmit={register}>
      <h2>소속 셀러 직접 등록</h2>
      <label>셀러 이름<input name="name" maxLength={80} required /></label>
      <div className="field-pair">
        <label>셀러 이메일<input name="email" type="email" maxLength={254} required /></label>
        <label>초기 비밀번호<input name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" required /></label>
      </div>
      <PlatformOptions selected={selected} onChange={setSelected} />
      <button className="button primary" disabled={busy || !selected.length}>소속 셀러 등록</button>
    </form>}
    <div className="list-heading"><h2>소속 셀러 {agency.sellers.length}명</h2>
      <label className="search-box"><Search size={17} aria-hidden /><span className="sr-only">소속 셀러 검색</span><input type="search" placeholder="이름·이메일 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    </div>
    <div className="cards-grid member-cards">{results.map((seller) => <article className="card panel stack" key={seller.id}>
      <div className="member-title"><Avatar id={seller.avatar} /><div><h3>{seller.name}</h3><p>{seller.email}</p></div></div>
      <small>{seller.platforms.map((platform) => platform === "기타" ? seller.otherPlatform : platform).join(", ")}</small>
      <span className={`status ${seller.suspendedAt ? "rejected" : "approved"}`}>{seller.suspendedAt ? "이용 제한" : "이용 중"}</span>
      <p className="subtle">이번 달 광고비 예치·확정 {krw(seller.monthAllocated)}</p>
      {!seller.suspendedAt && <details><summary>월 광고 예산 설정</summary>
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const amount = String(new FormData(event.currentTarget).get("limit") ?? "");
          void update({ action: "saveAgencyAdBudget", sellerId: seller.id, limit: amount ? Number(amount) : null }, { success: "소속 셀러의 월 광고 예산을 저장했어요." });
        }}>
          <label>월 광고 한도 (원)<input type="number" min={0} max={100000000000} step={1} name="limit" defaultValue={seller.monthlyAdBudget ?? ""} placeholder="비우면 한도 없음" /></label>
          <button className="button soft compact" disabled={busy}>광고 예산 저장</button>
        </form>
      </details>}
    </article>)}</div>
    {!results.length && <Empty icon={Users} title={query ? "검색 결과가 없어요" : "등록된 소속 셀러가 없어요"} />}
  </>;
}

const agencyActions: Partial<Record<Status, { status: Status; label: string }[]>> = {
  requested: [{ status: "cancelled", label: "신청 취소" }],
  approved: [{ status: "scheduled", label: "매체 예약" }, { status: "cancelled", label: "광고 취소" }],
  scheduled: [{ status: "live", label: "집행 시작" }, { status: "cancelled", label: "광고 취소" }],
  live: [{ status: "completed", label: "집행 완료" }],
};

function AgencyCampaign({ item, busy, update, detail = false }: { item: Campaign; busy: boolean; update: Update; detail?: boolean }) {
  const [pending, setPending] = useState<{ status: Status; label: string } | null>(null);
  const commission = agencyCommission(item);
  const rate = item.price ? commission / item.price * 100 : 0;
  return <article className="card panel stack">
    <div className="campaign-top"><div>
      <div className="badge-row"><span className={`status ${item.status}`}>{statusLabel[item.status]}</span>
        <span className={`status bill-${item.billing}`}>{billingLabel[item.billing]}</span></div>
      <h2>{item.title}</h2><p>{item.sellerName} · {item.platform} · {fullDate(item.startsAt)}</p>
    </div><div className="campaign-product"><strong>{item.offerName} · {item.quantity ?? 1}개</strong><p>에이전시 공급가 합계 {krw(item.chargedAmount)}</p></div></div>
    <p className="subtle">셀러 판매가 기준 차익 {krw(commission)} · {rate.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%</p>
    {item.adminMemo && <p className="memo">{item.adminMemo}</p>}
    <details><summary>신청 및 집행 기록</summary><div className="stack">
      <a href={item.channelUrl} className="inline-link" target="_blank" rel="noreferrer">방송 링크</a>
      {item.creativeUrl && <a href={item.creativeUrl} className="inline-link" target="_blank" rel="noreferrer">광고 소재</a>}
      <dl className="metrics">
        <div><dt>광고 클릭</dt><dd>{item.clicks?.toLocaleString("ko-KR") ?? "미등록"}</dd></div>
        <div><dt>상품 방문</dt><dd>{item.visits?.toLocaleString("ko-KR") ?? "미등록"}</dd></div>
        <div><dt>구매 건수</dt><dd>{item.orders?.toLocaleString("ko-KR") ?? "미등록"}</dd></div>
        <div><dt>구매 매출</dt><dd>{item.revenue === null ? "미등록" : krw(item.revenue)}</dd></div>
      </dl>
      <CampaignHistory campaign={item} />
    </div></details>
    <div className="button-row">
      {!detail && <Link className="button soft compact" href={`/agency/campaigns?campaign=${item.id}`}>광고 상세</Link>}
      {agencyActions[item.status]?.map((action) => <button key={action.status} className={`button compact ${action.status === "cancelled" ? "outline" : "soft"}`}
        disabled={busy || (action.status === "scheduled" && item.startsAt <= new Date().toISOString())} onClick={() => setPending(action)}>{action.label}</button>)}
    </div>
    {item.status === "approved" && item.startsAt <= new Date().toISOString() && <p className="subtle">방송 시작 시각이 지나 매체를 예약할 수 없어요. 광고를 취소하면 예치금이 반환돼요.</p>}
    {pending && <div className="summary-box">
      <strong>{pending.label} 처리할까요?</strong>
      {pending.status === "live" && <p>수동 집행 광고비는 예치 상태를 유지하고 운영자가 종료 후 정산해요.</p>}
      <div className="button-row"><button className="button primary compact" disabled={busy} onClick={async () => {
        if (await update({ action: "changeStatus", id: item.id, status: pending.status }, { success: "광고 상태를 변경했어요." })) setPending(null);
      }}>확인</button><button className="button outline compact" onClick={() => setPending(null)}>닫기</button></div>
    </div>}
  </article>;
}

function AgencyCampaigns({ workspace, busy, update }: { workspace: Workspace; busy: boolean; update: Update }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [seller, setSeller] = useState("");
  const results = workspace.campaigns.filter(({ ownerId, title, sellerName, offerName, status }) =>
    (!seller || seller === ownerId) && (!filter || filter === status) && `${title} ${sellerName ?? ""} ${offerName}`.toLowerCase().includes(query.trim().toLowerCase()));
  const paid = results.filter(({ billing }) => billing === "captured").reduce((sum, item) => sum + item.chargedAmount, 0);
  const held = results.filter(({ billing }) => billing === "held").reduce((sum, item) => sum + item.chargedAmount, 0);
  const counted = results.filter(({ clicks }) => clicks !== null);
  return <>
    <Heading title="광고 집행 · 이력" description="셀러별 방송 일정에 맞춰 승인된 광고를 예약하고, 진행 상태와 집행 이력을 확인하세요.">
      <Link className="button primary" href="/agency/apply">소속 셀러 광고 신청</Link>
    </Heading>
    <div className="toolbar">
      <label className="inline-select">소속 셀러<select value={seller} onChange={(event) => setSeller(event.target.value)}>
        <option value="">전체</option>{workspace.agency?.sellers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="inline-select">집행 상태<select value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="">전체</option>{Object.entries(statusLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label className="search-box"><Search size={17} aria-hidden /><span className="sr-only">광고 검색</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="방송·셀러·상품 검색" /></label>
    </div>
    <div className="stats-grid three">
      <Stat icon={Wallet} label="확정 광고비" value={krw(paid)} />
      <Stat icon={Wallet} label="예치 중" value={krw(held)} tone="violet" />
      <Stat icon={CalendarDays} label="집계 광고 클릭" value={counted.length ? counted.reduce((sum, item) => sum + item.clicks!, 0).toLocaleString("ko-KR") : "미집계"} hint={`집계 광고 ${counted.length}건`} />
    </div>
    <div className="stack">{results.map((item) => <AgencyCampaign key={item.id} item={item} busy={busy} update={update} />)}</div>
    {!results.length && <Empty icon={CalendarDays} title="조건에 맞는 광고가 없어요" />}
  </>;
}

export function AgencyCenter({ tab, siteUrl, amount, offer, campaignId }: { tab: AgencyTab; siteUrl: string; amount?: string; offer?: string; campaignId?: string }) {
  const { workspace, loading, busy, error, notice, update, reload } = useWorkspace();
  useHashScroll(!loading);
  const user = workspace.user?.role === "agency" ? workspace.user : null;
  const router = useRouter();
  const current = tab === "overview" ? "/agency" : `/agency/${tab}`;
  const selected = workspace.campaigns.find(({ id }) => id === campaignId);
  const agency = workspace.agency;
  const active = workspace.campaigns.filter(({ status }) => ["requested", "approved", "scheduled", "live"].includes(status)).length;
  const latest = workspace.campaigns.slice(0, 5);
  return <AppShell area="에이전시" current={current} groups={user ? groups : []}
    user={user && { ...user, roleLabel: "에이전시", profileHref: "/agency/profile" }}
    headerExtra={user && <Link href="/agency/wallet" className="balance-chip"><Wallet size={16} aria-hidden />{krw(workspace.wallet?.balance ?? 0)}</Link>}
    busy={busy} onSignOut={async () => { if (await update({ action: "signOut" }, { quiet: true })) router.push("/"); }}>
    <Notices error={error} notice={notice} />
    {loading ? <p className="loading" role="status">불러오는 중…</p> : !user || !agency ? <Empty icon={Building2} title="에이전시 계정으로 로그인하세요">
      <div className="button-row"><Link className="button primary" href={`/login?next=${encodeURIComponent(tab === "apply" && offer ? `${current}?offer=${offer}` : current)}`}>로그인</Link><Link className="button soft" href="/agency-signup">에이전시 가입</Link></div>
    </Empty> : <>
      {tab === "overview" && <>
        <Heading title={`${user.name} 대시보드`} description="소속 셀러의 방송 광고 신청과 집행 현황, 광고에 쓸 충전금 잔액을 한곳에서 확인하세요.">
          <Link className="button soft" href="/agency/sellers">셀러 초대</Link><Link className="button primary" href="/agency/apply">광고 신청</Link>
        </Heading>
        <div className="stats-grid three">
          <Stat icon={Users} label="소속 셀러" value={`${agency.sellers.length}명`} />
          <Stat icon={CalendarDays} label="진행 중 광고" value={`${active}건`} tone="violet" />
          <Stat icon={Wallet} label="사용 가능 충전금" value={krw(workspace.wallet?.balance ?? 0)} hint={`예치 ${krw(workspace.wallet?.held ?? 0)}`} tone="green" />
        </div>
        <section className="card panel"><div className="panel-head"><h2>최근 등록 광고</h2><Link className="inline-link" href="/agency/campaigns">전체 보기</Link></div>
          {latest.length ? <ul className="timeline">{latest.map((item) => <li key={item.id}>
            <time>{fullDate(item.startsAt)}</time><div><strong>{item.title}</strong><span>{item.sellerName}</span></div>
            <span className={`status ${item.status}`}>{statusLabel[item.status]}</span>
          </li>)}</ul> : <p className="subtle">신청한 광고가 없어요.</p>}
        </section>
      </>}
      {tab === "sellers" && <Members agency={agency} siteUrl={siteUrl} update={update} busy={busy} />}
      {tab === "apply" && <Apply workspace={workspace} initialOffer={offer} update={update} busy={busy} />}
      {tab === "campaigns" && (campaignId ? <>
        <Heading title="광고 상세" description="이 셀러의 방송 광고 일정과 집행 기록을 확인하세요."><Link className="button soft" href="/agency/campaigns">전체 광고 보기</Link></Heading>
        {selected ? <div className="stack">
          <AgencyCampaign item={selected} update={update} busy={busy} detail />
          <section className="card panel"><AdCampaignOperations campaignId={selected.id} version={selected.history[0]?.id} onSettled={reload} /></section>
        </div> : <p>광고를 찾을 수 없어요.</p>}
      </> : <AgencyCampaigns workspace={workspace} update={update} busy={busy} />)}
      {tab === "wallet" && <WalletView workspace={workspace} update={update} busy={busy} requestedAmount={amount} />}
      {tab === "profile" && <SellerProfile user={user} update={update} busy={busy} />}
    </>}
  </AppShell>;
}
