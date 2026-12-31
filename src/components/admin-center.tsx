"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle, BadgeDollarSign, BookOpenCheck, CircleDollarSign, ClipboardCheck, CreditCard, Gauge, Layers3, Link2,
  PlugZap, Radio, ReceiptText, RotateCcw, Search, ShieldCheck, Users, Wallet, FileText, MessageCircle,
} from "lucide-react";
import { clickTargetPerSlot, currentCatalog, number, offerPrice, won, type CatalogSetting } from "@/lib/catalog";
import { paymentMethodLabel, type PaymentMethod } from "@/lib/payments/gateway";
import {
  billingLabel, campaignNeedsAttention, ledgerLabel, ledgerSign, paymentStatusLabel, statusLabel,
  type AdminData, type AdminTab, type Campaign, type LedgerType, type Payment, type SellerSummary, type Status,
} from "@/lib/workspace";
import { AppShell, type NavGroup } from "./app-shell";
import { AdminMember, Agencies, MemberTabs } from "./admin-members";
import { Avatar } from "./avatar";
import { InquiryAdmin, WebsiteSettings } from "./admin-service";
import { CampaignHistory } from "./campaign-details";
import { AdCampaignOperations } from "./ad-campaign-operations";
import { AdRuleSettings } from "./ad-rule-settings";
import { Bars, dateTime, Empty, fullDate, Heading, krw, Notices, shortWon, Stat, type Update, useWorkspace } from "./ui";

function adminNav(data: AdminData | null): NavGroup[] {
  return [
    { title: "운영 현황", items: [
      { href: "/admin", name: "대시보드", short: "홈", icon: Gauge, mobile: true },
      { href: "/admin/campaigns", name: "광고 검수 · 집행", short: "검수", icon: ClipboardCheck, badge: data?.stats.pendingReview || undefined, mobile: true },
    ] },
    { title: "셀러 · 정산", items: [
      { href: "/admin/sellers", name: "회원 관리", short: "회원", icon: Users, mobile: true },
      { href: "/admin/payments", name: "결제 · 환불", short: "결제", icon: CreditCard, badge: data?.stats.refundRequests || undefined, mobile: true },
      { href: "/admin/ledger", name: "충전금 원장", icon: BookOpenCheck },
    ] },
    { title: "설정", items: [
      { href: "/admin/products", name: "상품 · 가격", icon: Layers3 },
      { href: "/admin/integrations", name: "PG · 매체 연동", icon: PlugZap },
    ] },
    { title: "사이트 · 고객지원", items: [
      { href: "/admin/site", name: "사이트 정보 관리", icon: FileText },
      { href: "/admin/inquiries", name: "문의 관리", icon: MessageCircle, badge: data?.stats.pendingInquiries || undefined },
    ] },
  ];
}

const matches = (query: string, ...values: (string | undefined | null)[]) => !query || values.some((value) => value?.toLowerCase().includes(query.toLowerCase()));

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="search-box"><Search size={17} aria-hidden /><span className="sr-only">검색</span>
    <input type="search" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}

/* ---------------- 대시보드 ---------------- */

function Overview({ data }: { data: AdminData }) {
  const { stats } = data;
  const queue = data.campaigns.filter(({ status }) => status === "requested").slice(0, 5);
  const refunds = data.pendingPayments.filter(({ refundRequestedAt }) => refundRequestedAt).slice(0, 5);
  const chart = data.daily.map(({ date, charged, spent }) => ({ label: `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`, values: [charged, spent] }));
  const sum14 = data.daily.reduce((total, day) => ({ charged: total.charged + day.charged, spent: total.spent + day.spent }), { charged: 0, spent: 0 });
  return <>
    <Heading title="운영 대시보드" description="셀러의 방송 광고가 일정에 맞춰 진행되도록 검수 대기, 광고비 소진, 충전과 환불 요청을 확인하세요.">
      <Link href="/admin/campaigns" className="button primary"><ClipboardCheck size={18} aria-hidden />검수 대기 {stats.pendingReview}건</Link>
    </Heading>
    {(stats.refundRequests > 0 || stats.waitingDeposit > 0) && <Link href={stats.refundRequests ? "/admin/payments?filter=refund" : "/admin/payments?filter=waiting"} className="alert-strip warn"><AlertTriangle size={18} aria-hidden />
      처리할 환불 요청 {stats.refundRequests}건 · 가상계좌 입금 대기 {stats.waitingDeposit}건</Link>}
    {stats.overdueCampaigns > 0 && <Link href="/admin/campaigns?filter=overdue" className="alert-strip warn"><AlertTriangle size={18} aria-hidden />방송 시각이 지난 미집행 광고 {stats.overdueCampaigns}건</Link>}
    {stats.pendingInquiries > 0 && <Link href="/admin/inquiries" className="alert-strip"><MessageCircle size={18} aria-hidden />처리가 필요한 문의 {stats.pendingInquiries}건</Link>}
    <div className="stats-grid">
      <Stat icon={Users} label="가입 셀러" value={`${number(stats.sellers)}명`} hint={`최근 7일 +${stats.newSellers7d}명`} />
      <Stat icon={CircleDollarSign} label="누적 충전" value={`${shortWon(stats.charged)}원`} hint={`최근 30일 ${krw(stats.charged30d)}`} tone="green" />
      <Stat icon={BadgeDollarSign} label="광고비 소진(매출)" value={`${shortWon(stats.spent)}원`} hint="집행 확정 + 멤버십" tone="violet" />
      <Stat icon={Wallet} label="미사용 충전금 (부채)" value={`${shortWon(stats.liability)}원`} hint={`예치 중 ${krw(stats.held)}`} tone="amber" />
    </div>
    <div className="dash-grid">
      <section className="card panel wide">
        <div className="panel-head"><h2>최근 14일 충전 · 소진</h2><span className="subtle">충전 {krw(sum14.charged)} · 소진 {krw(sum14.spent)}</span></div>
        <Bars label="일별 충전과 광고비 소진" data={chart} series={[{ name: "충전", tone: "green" }, { name: "광고비 소진", tone: "blue" }]} />
      </section>
      <section className="card panel">
        <div className="panel-head"><h2>검수 대기</h2><Link className="inline-link" href="/admin/campaigns">전체 보기</Link></div>
        {queue.length ? <ul className="timeline">{queue.map((item) => <li key={item.id}>
          <time>{dateTime(item.startsAt)}</time>
          <div><strong>{item.title}</strong><span>{item.sellerName} · {item.offerName}</span></div>
          <span className={`status bill-${item.billing}`}>{item.billing === "held" ? krw(item.chargedAmount) : billingLabel[item.billing]}</span>
        </li>)}</ul> : <p className="subtle">검수할 신청이 없어요.</p>}
      </section>
      <section className="card panel">
        <div className="panel-head"><h2>환불 요청</h2><Link className="inline-link" href="/admin/payments?filter=refund">환불 요청 보기</Link></div>
        {refunds.length ? <ul className="timeline">{refunds.map((item) => <li key={item.id}>
          <time>{dateTime(item.refundRequestedAt!)}</time>
          <div><strong>{item.sellerName} · {krw(item.amount - item.refundedAmount)}</strong><span>{item.refundReason}</span></div>
        </li>)}</ul> : <p className="subtle">대기 중인 환불 요청이 없어요.</p>}
      </section>
      <section className="card panel">
        <div className="panel-head"><h2>운영 상태</h2></div>
        <dl className="receipt">
          <div><dt>집행 중 광고</dt><dd>{stats.live}건</dd></div>
          <div><dt>누적 환불</dt><dd>{krw(stats.refunded)}</dd></div>
          <div><dt>결제 연동</dt><dd>{data.gateway.name}</dd></div>
          <div><dt>매체 연동</dt><dd>{data.media.name}</dd></div>
        </dl>
      </section>
    </div>
  </>;
}

/* ---------------- 광고 검수 · 집행 ---------------- */

const steps: Partial<Record<Status, [Status, string][]>> = {
  requested: [["approved", "승인"], ["rejected", "반려"]],
  approved: [["scheduled", "매체 예약"], ["cancelled", "취소"]],
  scheduled: [["live", "집행 시작"], ["cancelled", "취소"]],
  live: [["completed", "집행 완료"]],
};

function AdminCampaign({ campaign, busy, update, reload }: { campaign: Campaign; busy: boolean; update: Update; reload: () => void }) {
  const [pending, setPending] = useState<[Status, string] | null>(null);
  const [metric, setMetric] = useState(false);
  const metrics = [["clicks", "광고 클릭"], ["visits", "상품 방문"], ["orders", "구매 건수"], ["revenue", "구매 매출"]] as const;
  const needsPrice = pending?.[0] === "approved" && campaign.billing === "unpaid";
  const needsMemo = pending?.[0] === "rejected" || pending?.[0] === "cancelled";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) return;
    const form = new FormData(event.currentTarget);
    const input: Record<string, unknown> = { action: "changeStatus", id: campaign.id, status: pending[0], expectedRevision: campaign.history[0]?.id ?? 0, memo: String(form.get("memo") ?? "") };
    if (needsPrice) input.price = Number(form.get("price"));
    if (await update(input, { success: `${pending[1]} 처리했어요.` })) setPending(null);
  }
  async function saveMetrics(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(metrics.map(([key]) => [key, form.get(key) === "" ? null : Number(form.get(key))]));
    if (await update({ action: "saveMetrics", id: campaign.id, ...values }, { success: "성과를 저장했어요." })) setMetric(false);
  }

  return <article className="card campaign-row">
    <div className="campaign-top"><div>
      <span className="badge-row"><span className={`status ${campaign.status}`}>{statusLabel[campaign.status]}</span>
        {campaign.billing !== "none" && <span className={`status bill-${campaign.billing}`}>{billingLabel[campaign.billing]}</span>}</span>
      <h2>{campaign.title}</h2>
      <p>{campaign.sellerName}{campaign.agencyName && ` · ${campaign.agencyName}`} · {campaign.platform} · {fullDate(campaign.startsAt)}</p>
    </div><div className="campaign-product"><strong>{campaign.offerName}</strong>
      <p>{campaign.slots ? `슬롯 ${campaign.slots}개` : campaign.price === null ? "견적 필요" : won(campaign.price)}{(campaign.quantity ?? 1) > 1 && ` · ${number(campaign.quantity!)}개`}</p></div></div>
    <details><summary>신청 상세</summary><div className="campaign-details">
      <a className="inline-link" href={campaign.channelUrl} target="_blank" rel="noreferrer">{campaign.channelUrl}</a>
      {campaign.creativeUrl && <a className="inline-link" href={campaign.creativeUrl} target="_blank" rel="noreferrer">광고 소재 열기</a>}
      {campaign.notes && <p>요청 사항 · {campaign.notes}</p>}
      <p>신청 {campaign.createdAt ? dateTime(campaign.createdAt) : "—"} · 예치 {krw(campaign.chargedAmount)}{campaign.clickTarget ? ` · 클릭 목표 ${number(campaign.clickTarget)}회` : ""}</p>
      {campaign.providerReference && <p className="mono">매체 예약번호 {campaign.providerReference}</p>}
      {campaign.adminMemo && <p>관리자 메모 · {campaign.adminMemo}</p>}
      <dl className="metrics">{metrics.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{campaign[field] === null ? "미등록" : field === "revenue" ? won(campaign[field]!) : number(campaign[field]!)}</dd></div>)}</dl>
      <CampaignHistory campaign={campaign} admin />
    </div></details>
    <AdCampaignOperations key={campaign.history[0]?.id} campaignId={campaign.id} admin onSettled={reload} />
    <div className="button-row">
      {(steps[campaign.status] ?? []).map(([status, label]) => {
        const blocked = status === "scheduled" && (campaign.billing === "unpaid" || campaign.startsAt <= new Date().toISOString());
        return <button key={status} disabled={busy || blocked} title={blocked ? "결제와 방송 시각을 확인해 주세요" : undefined}
          className={`button compact ${status === "rejected" || status === "cancelled" ? "outline" : "soft"}`} onClick={() => setPending([status, label])}>{label}</button>;
      })}
      {campaign.status === "approved" && campaign.billing === "unpaid" && <span className="subtle small">셀러 견적 결제 대기</span>}
      {(campaign.status === "live" || campaign.status === "completed") && <button className="button soft compact" onClick={() => setMetric(!metric)}>{metric ? "성과 입력 닫기" : "성과 입력"}</button>}
    </div>
    {pending && <form className="summary-box stack" onSubmit={submit}>
      <strong>{pending[1]}할까요?</strong>
      {pending[0] === "live" && campaign.billing === "held" && <span>수동·리포트 연동 광고는 집행 후 원가를 확인하고 최종 정산해요.</span>}
      {needsMemo && campaign.billing === "held" && <span>예치금 {krw(campaign.chargedAmount)}이 {campaign.payerId ? "에이전시" : "셀러"} 충전금으로 반환돼요.</span>}
      {needsPrice && <label>견적 광고비 (원)<input name="price" type="number" min={1000} max={100000000} step={1} required placeholder="예: 300000" /></label>}
      <label>{needsMemo ? "사유 (셀러에게 표시)" : "관리자 메모 (선택)"}<input name="memo" maxLength={300} required={needsMemo} /></label>
      <div className="button-row"><button className="button primary compact" disabled={busy}>확인</button><button type="button" className="button outline compact" onClick={() => setPending(null)}>돌아가기</button></div>
    </form>}
    {metric && <form className="stack metrics-form" onSubmit={saveMetrics}>
      <div className="field-pair">{metrics.map(([field, label]) => <label key={field}>{label}<input type="number" min={0} step={1} name={field} defaultValue={campaign[field] ?? ""} /></label>)}</div>
      <button type="submit" className="button primary compact" disabled={busy}>성과 저장</button>
    </form>}
  </article>;
}

function Campaigns({ data, busy, update, initialFilter, sellerId, reload }: { data: AdminData; busy: boolean; update: Update; initialFilter?: string; sellerId?: string; reload: () => void }) {
  type Filter = Status | "all" | "overdue";
  const seller = data.sellers.find(({ id }) => id === sellerId);
  const [tab, setTab] = useState<Filter>(seller ? "all" : initialFilter === "overdue" ? "overdue" : "requested");
  const [query, setQuery] = useState("");
  const now = new Date().toISOString();
  const source = seller ? data.campaigns.filter(({ ownerId }) => ownerId === seller.id) : data.campaigns;
  const counts: Record<string, number> = { overdue: 0 };
  for (const item of source) {
    counts[item.status] = (counts[item.status] ?? 0) + 1;
    if (campaignNeedsAttention(item, now)) counts.overdue += 1;
  }
  const visible = source.filter((item) => (tab === "all" || item.status === tab || (tab === "overdue" && campaignNeedsAttention(item, now))) &&
    matches(query.trim(), item.title, item.sellerName, item.offerName, item.platform));
  const tabs: [Filter, string][] = [["requested", "검수 대기"], ["overdue", "방송 시각 경과"], ["approved", "승인"], ["scheduled", "예약 완료"], ["live", "집행 중"], ["completed", "완료"], ["rejected", "반려"], ["cancelled", "취소"], ["all", "전체"]];
  return <>
    <Heading title="광고 검수 · 집행" description={seller ? `${seller.name} 셀러의 방송 광고 신청과 집행 이력을 확인하세요.` : "셀러가 신청한 방송 일정과 소재를 검수하고, 광고별 집행 결과와 정산을 관리하세요."}>
      {seller && <Link className="button soft" href="/admin/campaigns">전체 셀러 보기</Link>}
    </Heading>
    <div className="toolbar">
      <div className="filters scroll-x">{tabs.map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}{id !== "all" && counts[id] ? ` ${counts[id]}` : ""}</button>)}</div>
      <SearchBox value={query} onChange={setQuery} placeholder="방송명·셀러·상품 검색" />
    </div>
    <div className="stack">{visible.length ? visible.map((campaign) => <AdminCampaign key={campaign.id} campaign={campaign} busy={busy} update={update} reload={reload} />)
      : <Empty icon={ClipboardCheck} title="해당하는 광고가 없어요" />}</div>
  </>;
}

/* ---------------- 셀러 관리 ---------------- */

function SellerRow({ seller, busy, update }: { seller: SellerSummary; busy: boolean; update: Update }) {
  const [open, setOpen] = useState<"wallet" | "access" | null>(null);
  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount")) * (form.get("direction") === "debit" ? -1 : 1);
    if (await update({ action: "adjustWallet", sellerId: seller.id, amount, memo: String(form.get("memo") ?? "") }, { success: "충전금을 조정했어요." })) {
      setOpen(null);
    }
  }
  async function updateAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    const status = seller.suspendedAt ? "restored" : "suspended";
    if (await update({ action: "setSellerAccess", sellerId: seller.id, status, reason },
      { success: seller.suspendedAt ? "셀러 계정의 이용을 재개했어요." : "셀러 계정의 이용을 제한했어요." })) setOpen(null);
  }
  return <>
    <tr>
      <td data-label="셀러"><div className="member-title"><Avatar id={seller.avatar} size={32} /><div>
        <Link className="inline-link" href={`/admin/sellers/${seller.id}`}>{seller.name}</Link>
        {seller.demo && <span className="status">테스트</span>}{seller.suspendedAt && <span className="status rejected">이용 제한</span>}
        <small className="block">{seller.email}</small><small className="block">{seller.agencyName ?? "직접 가입"}</small>
      </div></div></td>
      <td data-label="플랫폼"><small>{seller.platforms.slice(0, 3).join(", ")}{seller.platforms.length > 3 ? ` 외 ${seller.platforms.length - 3}` : ""}</small></td>
      <td data-label="충전금"><b>{krw(seller.balance)}</b><small className="block">예치 {krw(seller.held)}</small></td>
      <td data-label="누적 충전 · 소진">{krw(seller.charged)}<small className="block">소진 {krw(seller.spent)}</small></td>
      <td data-label="광고"><Link className="inline-link" href={`/admin/campaigns?seller=${seller.id}`}>{seller.activeCampaigns}/{seller.campaigns}건</Link><small className="block">{seller.membership ?? "멤버십 없음"}</small></td>
      <td data-label="가입일">{seller.createdAt ? dateTime(seller.createdAt) : "—"}</td>
      <td data-label="관리"><div className="button-row">
        {!seller.agencyId && <button className="button soft compact" aria-expanded={open === "wallet"} onClick={() => setOpen(open === "wallet" ? null : "wallet")}>충전금 조정</button>}
        <Link className="button outline compact" href={`/admin/sellers/${seller.id}`}>상세 보기</Link>
        {!seller.demo && <button className="button outline compact" aria-expanded={open === "access"} onClick={() => setOpen(open === "access" ? null : "access")}>계정 관리</button>}
      </div></td>
    </tr>
    {open === "wallet" && <tr className="expand-row"><td colSpan={7}>
      <form className="adjust-form" onSubmit={adjust}>
        <label>구분<select name="direction"><option value="credit">지급 (+)</option><option value="debit">차감 (−)</option></select></label>
        <label>금액 (원)<input name="amount" type="number" min={1} max={10000000} required /></label>
        <label className="grow">사유 (원장에 기록)<input name="memo" maxLength={200} required placeholder="예: 물량 미달 보상, 오입금 정정" /></label>
        <button className="button primary compact" disabled={busy}>적용</button>
      </form>
    </td></tr>}
    {open === "access" && <tr className="expand-row"><td colSpan={7}>
      <div className="stack">
        <form className="stack" onSubmit={updateAccess}>
          <strong>{seller.suspendedAt ? "계정 이용 재개" : "계정 이용 제한"}</strong>
          {!seller.suspendedAt && <p className="subtle">셀러의 로그인 세션이 종료돼요. 이미 접수된 광고와 충전금은 운영 화면에서 계속 관리할 수 있어요.</p>}
          <label>처리 사유 <small>관리자 전용</small><input name="reason" maxLength={300} required /></label>
          <div className="button-row">
            <button className="button primary compact" disabled={busy}>{seller.suspendedAt ? "이용 재개 적용" : "이용 제한 적용"}</button>
            <button className="button outline compact" type="button" onClick={() => setOpen(null)}>닫기</button>
          </div>
        </form>
        {seller.accessHistory.length > 0 && <details><summary>계정 처리 기록</summary><ul className="timeline">{seller.accessHistory.map((item) => <li key={item.id}>
          <time>{fullDate(item.createdAt)}</time><div><strong>{item.action === "suspended" ? "이용 제한" : "이용 재개"}</strong><span>{item.actor} · {item.reason}</span></div>
        </li>)}</ul></details>}
      </div>
    </td></tr>}
  </>;
}

function Sellers({ data, busy, update }: { data: AdminData; busy: boolean; update: Update }) {
  const [query, setQuery] = useState("");
  const [access, setAccess] = useState("all");
  const sellers = data.sellers.filter(({ name, email, platforms, suspendedAt, agencyName }) =>
    (access === "all" || (access === "limited" ? Boolean(suspendedAt) : !suspendedAt)) && matches(query.trim(), name, email, platforms.join(" "), agencyName));
  return <>
    <Heading title="셀러 관리" description="라이브커머스 셀러별 광고 이력과 충전금 잔액을 확인하고, 보상이나 정정이 필요하면 충전금을 조정하세요." />
    <MemberTabs agency={false} />
    <div className="toolbar">
      <label className="inline-select">계정 상태<select value={access} onChange={(event) => setAccess(event.target.value)}>
        <option value="all">전체 {data.sellers.length}명</option><option value="active">이용 중</option><option value="limited">이용 제한</option>
      </select></label>
      <SearchBox value={query} onChange={setQuery} placeholder="이름·이메일·플랫폼 검색" />
    </div>
    {sellers.length ? <div className="table-wrap card"><table className="data-table">
      <thead><tr><th>셀러</th><th>플랫폼</th><th>충전금</th><th>누적 충전 · 소진</th><th>광고</th><th>가입일</th><th>관리</th></tr></thead>
      <tbody>{sellers.map((seller) => <SellerRow key={seller.id} seller={seller} busy={busy} update={update} />)}</tbody>
    </table></div> : <Empty icon={Users} title="셀러가 없어요" />}
  </>;
}

/* ---------------- 결제 · 환불 ---------------- */

function PaymentRow({ payment, busy, update }: { payment: Payment; busy: boolean; update: Update }) {
  const [open, setOpen] = useState<"refund" | "reject" | null>(null);
  const refundable = payment.amount - payment.refundedAmount;
  // 이미 광고비로 쓴 충전금은 회수할 수 없으므로 사용 가능 충전금을 넘지 않게 제안한다.
  const recoverable = Math.max(0, Math.min(refundable, payment.ownerBalance ?? refundable));
  const canRefund = payment.status === "paid" || payment.status === "partial_refunded";
  async function refund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await update({ action: "refundCharge", paymentId: payment.id, amount: Number(form.get("amount")), reason: String(form.get("reason") ?? "") }, { success: "PG 환불을 완료했어요." })) setOpen(null);
  }
  async function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const memo = new FormData(event.currentTarget).get("memo");
    if (await update({ action: "rejectRefund", paymentId: payment.id, memo }, { success: "환불 요청을 반려했어요." })) setOpen(null);
  }
  return <>
    <tr className={payment.refundRequestedAt ? "highlight" : ""}>
      <td data-label="요청 일시">{dateTime(payment.requestedAt)}<small className="block mono">{payment.orderId}</small></td>
      <td data-label="셀러">{payment.sellerName ?? "—"}</td>
      <td data-label="수단">{paymentMethodLabel[payment.method as PaymentMethod] ?? payment.method}<small className="block">{payment.provider}</small></td>
      <td data-label="금액"><b>{krw(payment.amount)}</b>{payment.refundedAmount > 0 && <small className="block">환불 {krw(payment.refundedAmount)}</small>}</td>
      <td data-label="상태"><span className={`status pay-${payment.status}`}>{paymentStatusLabel[payment.status]}</span>
        {payment.refundRequestedAt && <small className="block warn-text">환불 요청: {payment.refundReason}</small>}
        {payment.refundResponse && <small className="block">반려 사유: {payment.refundResponse}</small>}
        {payment.status === "failed" && payment.failReason && <small className="block">{payment.failReason}</small>}</td>
      <td data-label="관리"><div className="button-row">
        {canRefund && <button className="button outline compact" aria-expanded={open === "refund"} onClick={() => setOpen(open === "refund" ? null : "refund")}><RotateCcw size={15} aria-hidden />환불</button>}
        {payment.refundRequestedAt && <button className="button soft compact" disabled={busy} aria-expanded={open === "reject"} onClick={() => setOpen(open === "reject" ? null : "reject")}>요청 반려</button>}
      </div></td>
    </tr>
    {open === "refund" && <tr className="expand-row"><td colSpan={6}>
      <form className="adjust-form" onSubmit={refund}>
        <label>환불 금액 (원)<input name="amount" type="number" min={1} max={refundable} defaultValue={recoverable || ""} required /></label>
        <label className="grow">사유<input name="reason" maxLength={300} defaultValue={payment.refundReason} placeholder="환불 사유" /></label>
        <button className="button primary compact" disabled={busy}>PG 환불 실행</button>
      </form>
      <p className="small-note">환불 가능 결제액 {krw(refundable)}{payment.ownerBalance !== undefined && ` · 회원의 사용 가능 충전금 ${krw(payment.ownerBalance)}`}. 사용 가능 충전금에서 먼저 회수한 뒤 PG 취소를 요청하므로, 충전금보다 많이 환불할 수 없어요.</p>
    </td></tr>}
    {open === "reject" && <tr className="expand-row"><td colSpan={6}>
      <form className="adjust-form" onSubmit={reject}>
        <label className="grow">반려 사유 <small>셀러에게 표시</small><input name="memo" maxLength={300} required /></label>
        <button className="button primary compact" disabled={busy}>사유를 저장하고 반려</button>
      </form>
    </td></tr>}
  </>;
}

function Payments({ data, busy, update, initialFilter }: { data: AdminData; busy: boolean; update: Update; initialFilter?: string }) {
  const [tab, setTab] = useState(initialFilter === "refund" || initialFilter === "waiting" ? initialFilter : "all");
  const [query, setQuery] = useState("");
  const filters: [string, string, (payment: Payment) => boolean][] = [
    ["all", "전체", () => true],
    ["refund", "환불 요청", ({ refundRequestedAt }) => !!refundRequestedAt],
    ["paid", "충전 완료", ({ status }) => status === "paid"],
    ["waiting", "입금 대기", ({ status }) => status === "waiting_deposit"],
    ["refunded", "환불", ({ status }) => status === "refunded" || status === "partial_refunded"],
    ["failed", "실패 · 만료", ({ status }) => status === "failed" || status === "expired" || status === "ready"],
  ];
  const filter = filters.find(([id]) => id === tab)![2];
  const source = tab === "refund" || tab === "waiting" ? data.pendingPayments : data.payments;
  const visible = source.filter((payment) => filter(payment) && matches(query.trim(), payment.orderId, payment.sellerName));
  return <>
    <Heading title="결제 · 환불" description="방송 광고비 충전 결제와 입금 상태를 확인하고 셀러와 에이전시의 환불 요청을 처리하세요." />
    <div className="stats-grid three">
      <Stat icon={ReceiptText} label="승인 결제 합계" value={krw(data.stats.charged)} tone="green" />
      <Stat icon={RotateCcw} label="누적 환불" value={krw(data.stats.refunded)} tone="amber" />
      <Stat icon={AlertTriangle} label="환불 요청" value={`${data.stats.refundRequests}건`} tone="violet" />
    </div>
    {tab !== "refund" && tab !== "waiting" && data.payments.length === 200 && <p className="subtle">최근 결제 200건을 표시해요. 처리 대기 중인 환불과 입금은 각각의 필터에서 확인할 수 있어요.</p>}
    <div className="toolbar">
      <div className="filters scroll-x">{filters.map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
      <SearchBox value={query} onChange={setQuery} placeholder="주문번호·셀러 검색" />
    </div>
    {visible.length ? <div className="table-wrap card"><table className="data-table payments-table">
      <thead><tr><th>요청 일시</th><th>셀러</th><th>수단</th><th>금액</th><th>상태</th><th>관리</th></tr></thead>
      <tbody>{visible.map((payment) => <PaymentRow key={payment.id} payment={payment} busy={busy} update={update} />)}</tbody>
    </table></div> : <Empty icon={CreditCard} title="해당하는 결제가 없어요" />}
  </>;
}

/* ---------------- 원장 ---------------- */

function Ledger({ data }: { data: AdminData }) {
  const [type, setType] = useState<LedgerType | "all">("all");
  const [query, setQuery] = useState("");
  const visible = data.ledger.filter((entry) => (type === "all" || entry.type === type) && matches(query.trim(), entry.sellerName, entry.memo));
  return <>
    <Heading title="충전금 원장" description="충전, 광고비 예치·확정 등 충전금 변동을 추적하고 정산과 회계 대사에 활용하세요." />
    <div className="toolbar">
      <label className="inline-select">구분<select value={type} onChange={(event) => setType(event.target.value as LedgerType | "all")}>
        <option value="all">전체</option>{(Object.keys(ledgerLabel) as LedgerType[]).map((item) => <option key={item} value={item}>{ledgerLabel[item]}</option>)}
      </select></label>
      <SearchBox value={query} onChange={setQuery} placeholder="셀러·내용 검색" />
    </div>
    {visible.length ? <div className="table-wrap card"><table className="data-table">
      <thead><tr><th>일시</th><th>셀러</th><th>구분</th><th>내용</th><th>금액</th><th>잔액 / 예치</th><th>처리자</th></tr></thead>
      <tbody>{visible.map((entry) => <tr key={entry.id}>
        <td data-label="일시">{dateTime(entry.createdAt)}</td>
        <td data-label="셀러">{entry.sellerName ?? "—"}</td>
        <td data-label="구분"><span className={`status led-${entry.type}`}>{ledgerLabel[entry.type]}</span></td>
        <td data-label="내용">{entry.memo}</td>
        <td data-label="금액" className={ledgerSign[entry.type] > 0 ? "plus" : ledgerSign[entry.type] < 0 ? "minus" : ""}>{ledgerSign[entry.type] > 0 ? "+" : ledgerSign[entry.type] < 0 ? "−" : ""}{krw(entry.amount)}</td>
        <td data-label="잔액 / 예치">{krw(entry.balanceAfter)}<small className="block">{krw(entry.heldAfter)}</small></td>
        <td data-label="처리자">{entry.actor}</td>
      </tr>)}</tbody>
    </table></div> : <Empty icon={BookOpenCheck} title="원장 기록이 없어요" />}
    {data.ledger.length >= 300 && <p className="small-note">최근 300건을 표시해요. 회원별 전체 기록은 회원 상세에서 확인하세요.</p>}
  </>;
}

/* ---------------- 상품 · 연동 ---------------- */

type ProductRow = CatalogSetting & { name: string; displayPrice: string; target: string; isPlan?: boolean };

function ProductSettings({ item, busy, update }: { item: ProductRow; busy: boolean; update: Update }) {
  const [editing, setEditing] = useState(false);
  const [rules, setRules] = useState(false);
  const [provider, setProvider] = useState(item.media?.provider ?? "");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const price = values.get("price") === "" ? null : Number(values.get("price"));
    const optional = item.isPlan ? {} : {
      agencyPrice: values.get("agencyPrice") === "" ? null : Number(values.get("agencyPrice")),
      minQuantity: Number(values.get("minQuantity")), maxQuantity: Number(values.get("maxQuantity")),
      media: provider ? { provider, unitCost: Number(values.get("unitCost")), minQuantity: Number(values.get("mediaMin")), maxQuantity: Number(values.get("mediaMax")) } : null,
    };
    if (await update({ action: "saveCatalog", id: item.id, kind: item.isPlan ? "plan" : "ad", enabled: values.get("enabled") === "yes", price, ...optional },
      { success: `${item.name} 판매 설정을 저장했어요.` })) setEditing(false);
  }

  return <>
    <tr>
      <td data-label="상품"><b>{item.name}</b></td>
      <td data-label="판매가">{item.displayPrice}
        {!item.isPlan && item.agencyPrice !== null && item.agencyPrice !== undefined && <>
          <small className="block">에이전시 {won(item.agencyPrice)}</small>
          {item.price !== null && <small className="block">수수료 {won(item.price - item.agencyPrice)} · {((item.price - item.agencyPrice) / item.price * 100).toFixed(2)}%</small>}
        </>}
        {item.media && <>
          <small className="block">{item.media.provider} 원가 {won(item.media.unitCost)} · {item.media.minQuantity}~{item.media.maxQuantity}개</small>
          {item.price !== null && <small className="block">직접 판매 차익 {won(item.price - item.media.unitCost)}</small>}
          {item.agencyPrice !== null && item.agencyPrice !== undefined && <small className="block">에이전시 공급 차익 {won(item.agencyPrice - item.media.unitCost)}</small>}
        </>}</td>
      <td data-label="수량 · 클릭">{item.target}{!item.isPlan && <small className="block">신청 범위 {item.minQuantity}~{item.maxQuantity}개</small>}</td>
      <td data-label="판매 상태"><span className={`status ${item.enabled ? "approved" : "cancelled"}`}>{item.enabled ? "신청 가능" : "판매 중지"}</span></td>
      <td data-label="관리"><div className="button-row">
        <button className="button soft compact" aria-expanded={editing} onClick={() => setEditing(!editing)}>판매 설정</button>
        {!item.isPlan && <button className="button soft compact" aria-expanded={rules} onClick={() => setRules(!rules)}>접수·연동 설정</button>}
      </div></td>
    </tr>
    {editing && <tr className="expand-row"><td colSpan={5}>
      <form className="stack" onSubmit={save}>
        <div className="field-pair"><label>판매 상태<select name="enabled" defaultValue={item.enabled ? "yes" : "no"}><option value="yes">신청 가능</option><option value="no">판매 중지</option></select></label>
          <label>{item.isPlan ? "멤버십 판매가" : "셀러 공통 판매 단가"} (원)<input name="price" type="number" min={1} max={100000000} step={1} defaultValue={item.price ?? ""} required={item.isPlan} placeholder="비우면 개별 견적" /></label></div>
        {!item.isPlan && <>
          <div className="field-pair"><label>에이전시 공급 단가 (원)<input type="number" name="agencyPrice" min={1} max={100000000} defaultValue={item.agencyPrice ?? ""} placeholder="비우면 대리 신청 중지" /></label>
            <label>매체<select value={provider} onChange={(event) => setProvider(event.target.value as typeof provider)}>
              <option value="">연동 원가 없음</option><option value="mock">모의 매체</option><option value="buzzvil">버즈빌</option><option value="adpopcorn">애드팝콘</option>
            </select></label></div>
          <div className="field-pair"><label>판매 최소 수량<input type="number" name="minQuantity" min={1} max={1000000} defaultValue={item.configuredMin ?? 1} required /></label>
            <label>판매 최대 수량<input type="number" name="maxQuantity" min={1} max={1000000} defaultValue={item.configuredMax ?? 1} required /></label></div>
          {provider && <fieldset className="stack" key={`${provider}:${item.media?.unitCost}:${item.media?.minQuantity}:${item.media?.maxQuantity}`}>
            <legend>매체 원가와 수량 범위</legend>
            <label>매체 원 단가<input type="number" name="unitCost" min={0} max={100000000} defaultValue={item.media?.unitCost ?? ""} required /></label>
            <div className="field-pair"><label>매체 최소 수량<input type="number" name="mediaMin" min={1} max={1000000} defaultValue={item.media?.minQuantity ?? 1} required /></label>
              <label>매체 최대 수량<input type="number" name="mediaMax" min={1} max={1000000} defaultValue={item.media?.maxQuantity ?? 1} required /></label></div>
            {provider !== "mock" && <button type="button" className="button soft compact" disabled={busy} onClick={() => void update({ action: "syncMediaTerms", id: item.id, provider }, { success: "매체 원가와 수량을 가져왔어요." })}>매체 API에서 조건 가져오기</button>}
          </fieldset>}
        </>}
        <div className="button-row"><button className="button primary compact" disabled={busy}>판매 설정 저장</button></div>
      </form>
    </td></tr>}
    {rules && <tr className="expand-row"><td colSpan={5}><AdRuleSettings offerId={item.id} /></td></tr>}
  </>;
}

function Products({ settings, busy, update }: { settings: CatalogSetting[]; busy: boolean; update: Update }) {
  const catalog = currentCatalog(settings, true);
  const byId = new Map(settings.map((setting) => [setting.id, setting]));
  const offerRow = (offer: typeof catalog.offers[number]): ProductRow => ({
    ...offer, ...byId.get(offer.id), displayPrice: offerPrice(offer), target: offer.clicks ? `${number(offer.clicks)}회` : "—",
  });
  const groups = [
    { title: "개별 광고", items: catalog.offers.map(offerRow) },
    { title: "방송 패키지", items: catalog.packages.map(offerRow) },
    { title: "월정액 슬롯", items: catalog.plans.map((plan) => ({
      ...plan, isPlan: true, displayPrice: `${won(plan.price)} / 30일`, target: `${number(plan.slots * clickTargetPerSlot)}회 · ${plan.slots}슬롯`,
    })) },
  ];
  return <>
    <Heading title="상품 · 가격" description="셀러에게 제공할 방송 광고와 월정액 슬롯의 판매 조건을 관리하세요. 새 가격과 판매 상태는 상품 안내와 새 신청에 반영돼요. 기존 구매에는 구매 당시 조건이 적용돼요." />
    <div className="stack">{groups.map(({ title, items }) => <section className="stack" key={title}>
      <h2>{title}</h2>
      <div className="table-wrap card"><table className="data-table">
        <thead><tr><th>상품</th><th>판매가</th><th>수량 · 클릭</th><th>판매 상태</th><th>관리</th></tr></thead>
        <tbody>{items.map((item) => <ProductSettings key={item.id} item={item} busy={busy} update={update} />)}</tbody>
      </table></div>
    </section>)}</div>
    <details className="card panel"><summary>멤버십 슬롯 광고 접수 설정</summary><SlotAdRules /></details>
  </>;
}

function SlotAdRules() {
  const [open, setOpen] = useState(false);
  return <div className="stack"><button type="button" className="button soft compact" aria-expanded={open} onClick={() => setOpen(!open)}>슬롯 양식 보기</button>
    {open && <AdRuleSettings offerId="membership" />}
  </div>;
}

function Integrations({ data }: { data: AdminData }) {
  return <>
    <Heading title="PG · 매체 연동" description="셀러의 광고비 충전과 방송 광고 집행에 쓰는 결제·매체 연동 상태를 확인하세요. 광고별 조회와 오류 기록은 광고 검수에서 볼 수 있어요." />
    <div className="dash-grid">
      <section className="card panel stack">
        <div className="panel-head"><h2><CreditCard size={19} aria-hidden /> 결제(PG)</h2><span className={`status ${data.gateway.testMode ? "requested" : "live"}`}>{data.gateway.testMode ? "테스트 모드" : "운영"}</span></div>
        <dl className="receipt">
          <div><dt>현재 어댑터</dt><dd>{data.gateway.name}</dd></div>
          <div><dt>PAYMENT_PROVIDER</dt><dd className="mono">{data.gateway.id}</dd></div>
          <div><dt>결제 수단</dt><dd>{data.gateway.methods.join(", ")}</dd></div>
          <div><dt>웹훅 주소</dt><dd className="mono">/api/payments/webhook</dd></div>
        </dl>
        <ol className="plain-steps">
          <li>PG사와 계약 후 테스트 상점 키 발급</li>
          <li><span className="mono">src/lib/payments/</span>에 어댑터 파일 추가</li>
          <li><span className="mono">.env.local</span>에 키와 PAYMENT_PROVIDER 설정</li>
          <li>PG 관리자에 웹훅 주소 등록 후 테스트 결제·환불 검증</li>
        </ol>
      </section>
      <section className="card panel stack">
        <div className="panel-head"><h2><Radio size={19} aria-hidden /> 광고 매체</h2><span className="status requested">상품별 운영</span></div>
        <dl className="receipt">
          <div><dt>집행 모드</dt><dd>MOCK · MANUAL</dd></div>
          <div><dt>LIVE API</dt><dd>버즈빌 광고그룹 리포트 조회</dd></div>
          <div><dt>후속 후보</dt><dd>애드팝콘</dd></div>
        </dl>
        <p className="small-note">조회 연동은 서버에서 LIVEBOOST_BUZZVIL_REPORTS와 광고주 토큰을 설정한 뒤 사용해요. 캠페인 생성과 변경은 광고센터에서 처리하세요. 수동 접수 건에도 리포트 ID를 연결할 수 있어요.</p>
        <Link className="button soft compact" href="/admin/products">상품 접수·연동 설정</Link>
      </section>
      <section className="card panel wide stack">
        <div className="panel-head"><h2><ShieldCheck size={19} aria-hidden /> 운영 공개 전 점검</h2></div>
        <ul className="checklist">{[
          "실제 PG 어댑터 연결과 테스트 결제·부분 환불 검증",
          "PostgreSQL 이관 (현재 로컬 SQLite)",
          "최고관리자 실계정·비밀번호·2단계 인증, 테스트 로그인 비활성화",
          "이메일 인증·비밀번호 재설정",
          "충전금 이용약관·환불 정책·전자금융 관련 검토",
          "세금계산서·현금영수증 발행 흐름",
        ].map((item) => <li key={item}><Link2 size={17} aria-hidden /><span>{item}</span></li>)}</ul>
      </section>
    </div>
  </>;
}

/* ---------------- 관리자 센터 ---------------- */

export function AdminCenter({ tab, filter, sellerId, memberId }: { tab: AdminTab; filter?: string; sellerId?: string; memberId?: string }) {
  const { workspace, loading, busy, error, notice, update, reload } = useWorkspace();
  const router = useRouter();
  const data = workspace.admin;
  const groups = useMemo(() => adminNav(data), [data]);
  const user = workspace.user;
  const current = tab === "overview" ? "/admin" : tab === "agencies" ? "/admin/sellers" : `/admin/${tab}`;
  const member = memberId && (tab === "agencies" ? data?.agencies : data?.sellers)?.find(({ id }) => id === memberId);

  let content: React.ReactNode;
  if (loading) content = <p className="loading" role="status">불러오는 중…</p>;
  else if (user?.role !== "admin" || !data) content = <Empty icon={ShieldCheck} title="최고관리자 계정으로 로그인하세요">
    <div className="button-row"><Link href={`/login?next=${encodeURIComponent(current)}`} className="button primary">로그인</Link></div></Empty>;
  else if (memberId) content = member ? <AdminMember key={memberId} member={member} busy={busy} update={update} /> : <Empty icon={Users} title="회원을 찾을 수 없어요" />;
  else content = <>
    {tab === "overview" && <Overview data={data} />}
    {tab === "campaigns" && <Campaigns key={`${filter ?? ""}:${sellerId ?? ""}`} data={data} busy={busy} update={update} reload={reload} initialFilter={filter} sellerId={sellerId} />}
    {tab === "sellers" && <Sellers data={data} busy={busy} update={update} />}
    {tab === "agencies" && <Agencies agencies={data.agencies} />}
    {tab === "payments" && <Payments key={filter} data={data} busy={busy} update={update} initialFilter={filter} />}
    {tab === "ledger" && <Ledger data={data} />}
    {tab === "products" && <Products settings={workspace.catalog} busy={busy} update={update} />}
    {tab === "integrations" && <Integrations data={data} />}
    {tab === "site" && <WebsiteSettings />}
    {tab === "inquiries" && <InquiryAdmin onChanged={reload} />}
  </>;

  return <AppShell
    area="최고관리자"
    current={current}
    groups={user?.role === "admin" ? groups : []}
    user={user?.role === "admin" ? { name: user.name, email: user.email, roleLabel: "최고관리자", demo: user.demo } : null}
    headerExtra={data ? <Link href="/admin/campaigns" className="balance-chip"><ClipboardCheck size={16} aria-hidden />검수 {data.stats.pendingReview}</Link> : null}
    busy={busy}
    onSignOut={async () => { if (await update({ action: "signOut" }, { quiet: true })) router.push("/"); }}
  >
    <Notices error={error} notice={notice} />
    {content}
  </AppShell>;
}
