"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useRef, useState } from "react";
import {
  BarChart3, CalendarDays, CheckCircle2, Circle, ClipboardList, CreditCard, House, Layers3, MousePointerClick,
  Plus, Radio, Receipt, Search, Ticket, TrendingUp, UserRound, Wallet as WalletIcon,
} from "lucide-react";
import { chargePolicy, clickTargetPerSlot, currentCatalog, findOffer, number, offerPrice, platforms, vatOf, won, type CatalogSetting } from "@/lib/catalog";
import { paymentMethodLabel, type PaymentMethod } from "@/lib/payments/gateway";
import {
  billingLabel, estimate, seoulDateTimeInput, seoulTime, ledgerLabel, ledgerSign, paymentStatusLabel, statusLabel,
  type Campaign, type Channel, type Section, type Status, type Workspace,
} from "@/lib/workspace";
import { AppShell, type NavGroup } from "./app-shell";
import { OfferCard } from "./offer-card";
import { CampaignHistory } from "./campaign-details";
import { PlatformField, SellerChannels, SellerProfile } from "./seller-settings";
import { Bars, dateTime, Empty, fullDate, Heading, krw, Notices, shortWon, Stat, type Update, useWorkspace } from "./ui";

function sellerNav(workspace: Workspace): NavGroup[] {
  const waiting = workspace.campaigns.filter(({ status, billing }) => status === "approved" && billing === "unpaid").length;
  const direct = !workspace.user?.agencyId;
  return [
    { title: "홈", items: [
      { href: "/dashboard", name: "대시보드", short: "홈", icon: House, mobile: true },
      ...(direct ? [{ href: "/wallet", name: "충전금 · 결제", short: "충전", icon: WalletIcon, mobile: true }] : []),
    ] },
    { title: "광고", items: [
      ...(direct ? [{ href: "/apply", name: "광고 신청", short: "광고 신청", icon: Plus, mobile: true }] : []),
      { href: "/schedule", name: "내 광고 · 성과", short: "내 광고", icon: CalendarDays, badge: waiting || undefined, mobile: true },
      { href: "/catalog", name: "광고 상품", icon: Layers3 },
      ...(direct ? [{ href: "/membership", name: "월정액 슬롯", icon: Ticket }] : []),
      { href: "/calculator", name: "효율 계산기", icon: BarChart3 },
    ] },
    { title: "계정", items: [
      { href: "/channels", name: "방송 채널", icon: Radio },
      { href: "/profile", name: "내 정보", icon: UserRound },
    ] },
  ];
}

function SignInCard({ next, title = "라이브셀러 계정으로 계속하세요" }: { next: string; title?: string }) {
  return <Empty icon={Radio} title={title}>
    <div className="button-row"><Link className="button primary" href={`/signup?next=${encodeURIComponent(next)}`}>라이브셀러로 가입하기</Link><Link className="button soft" href={`/login?next=${encodeURIComponent(next)}`}>로그인</Link></div>
  </Empty>;
}

function StatusBadge({ campaign }: { campaign: Campaign }) {
  return <span className="badge-row"><span className={`status ${campaign.status}`}>{statusLabel[campaign.status]}</span>
    {campaign.billing !== "none" && <span className={`status bill-${campaign.billing}`}>{billingLabel[campaign.billing]}</span>}</span>;
}

/* ---------------- 대시보드 ---------------- */

function Dashboard({ workspace }: { workspace: Workspace }) {
  const { user, campaigns, membership, wallet, ledger, payments } = workspace;
  const affiliated = Boolean(user?.agencyId);
  const now = new Date().toISOString();
  const upcoming = campaigns.filter(({ startsAt, status }) => startsAt > now && ["requested", "approved", "scheduled", "live"].includes(status))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 4);
  const performance = campaigns.filter(({ clicks, visits, orders, revenue }) => [clicks, visits, orders, revenue].some((value) => value !== null));
  const totals = performance.reduce((sum, item) => ({ clicks: sum.clicks + (item.clicks ?? 0), orders: sum.orders + (item.orders ?? 0), revenue: sum.revenue + (item.revenue ?? 0) }), { clicks: 0, orders: 0, revenue: 0 });
  const accounted = performance.filter(({ billing, revenue }) => billing === "captured" && revenue !== null);
  const cost = accounted.reduce((sum, campaign) => sum + campaign.chargedAmount, 0);
  const roas = cost ? Math.round(accounted.reduce((sum, campaign) => sum + campaign.revenue!, 0) / cost * 100) : null;
  const active = campaigns.filter(({ status }) => ["approved", "scheduled", "live"].includes(status)).length;
  const unpaid = campaigns.filter(({ status, billing }) => status === "approved" && billing === "unpaid");
  const chart = [...accounted].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(-6)
    .map((item) => ({ label: seoulTime(item.startsAt, { month: "numeric", day: "numeric" }).replace(/\. ?/g, "/").replace(/\/$/, ""), values: [item.chargedAmount, item.revenue ?? 0] }));
  const steps = [
    { done: true, label: "라이브셀러 가입", href: "/profile" },
    { done: workspace.channels.length > 0, label: "주로 쓰는 방송 채널 등록", href: "/channels" },
    { done: payments.some(({ status }) => status === "paid" || status === "partial_refunded"), label: "충전금 첫 충전", href: "/wallet" },
    { done: campaigns.length > 0, label: "첫 광고 신청", href: "/apply" },
    { done: performance.length > 0, label: "광고 성과 확인", href: "/schedule" },
  ];
  const progress = steps.filter(({ done }) => done).length;
  const catalog = currentCatalog(workspace.catalog);
  const recommended = [...catalog.offers, ...catalog.packages].filter(({ id }) => ["live", "alert", "growth"].includes(id));

  return <>
    <Heading title={`${user!.name}님, 안녕하세요`} description="충전금으로 방송 광고를 신청하고 성과를 한눈에 확인하세요.">
      {affiliated ? <Link href="/schedule" className="button primary">내 광고 보기</Link> : <>
        <Link href="/wallet" className="button soft"><CreditCard size={18} aria-hidden />충전하기</Link>
        <Link href="/apply" className="button primary"><Plus size={18} aria-hidden />새 광고 신청</Link>
      </>}
    </Heading>

    {unpaid.length > 0 && <Link href="/schedule?filter=quote" className="alert-strip"><Receipt size={18} aria-hidden />견적이 도착한 광고가 {unpaid.length}건 있어요. 충전금으로 결제하면 예약이 진행돼요.</Link>}

    {affiliated ? <div className="alert-strip"><Radio size={18} aria-hidden />{user?.agencyName} 소속 · 광고 신청과 비용은 소속 에이전시에서 관리해요.</div> : <section className="wallet-hero">
      <div>
        <span>사용 가능 충전금</span>
        <strong>{krw(wallet?.balance ?? 0)}</strong>
        <p>광고 예치 중 {krw(wallet?.held ?? 0)} · 누적 광고비 {krw(wallet?.totalSpent ?? 0)}</p>
      </div>
      <div className="button-row">
        <Link href="/wallet" className="button white">충전하기</Link>
        <Link href="/wallet#history" className="button glass">사용 내역</Link>
      </div>
    </section>}

    <div className="stats-grid">
      <Stat icon={Radio} label="진행 중인 광고" value={`${active}건`} hint={`전체 ${campaigns.length}건`} />
      {!affiliated && <Stat icon={Ticket} label="남은 월정액 슬롯" value={membership ? `${membership.remaining}/${membership.slots}개` : "미사용"} hint={membership ? `${membership.name} · ${dateTime(membership.expiresAt)}까지` : "월정액으로 할인된 슬롯 사용"} tone="violet" />}
      <Stat icon={MousePointerClick} label="누적 광고 클릭" value={`${number(totals.clicks)}회`} hint={`구매 ${number(totals.orders)}건`} tone="sky" />
      <Stat icon={TrendingUp} label="광고 매출 · ROAS" value={shortWon(totals.revenue) + "원"} hint={roas === null ? "성과 등록 후 계산" : `ROAS ${number(roas)}%`} tone="green" />
    </div>

    <div className="dash-grid">
      <section className="card panel">
        <div className="panel-head"><h2>다가오는 방송</h2><Link href="/schedule" className="inline-link">전체 보기</Link></div>
        {upcoming.length ? <ul className="timeline">{upcoming.map((item) => <li key={item.id}>
          <time>{dateTime(item.startsAt)}</time>
          <div><strong>{item.title}</strong><span>{item.platform} · {item.offerName}</span></div>
          <StatusBadge campaign={item} />
        </li>)}</ul> : <p className="subtle">예정된 방송 광고가 없어요. {!affiliated && <Link href="/apply" className="inline-link">광고 신청하기</Link>}</p>}
      </section>

      {!affiliated && <section className="card panel">
        <div className="panel-head"><h2>시작 가이드</h2><span className="subtle">{progress}/{steps.length}</span></div>
        <div className="progress"><span style={{ width: `${progress / steps.length * 100}%` }} /></div>
        <ul className="checklist">{steps.map(({ done, label, href }) => <li key={label} className={done ? "done" : ""}>
          {done ? <CheckCircle2 size={19} aria-hidden /> : <Circle size={19} aria-hidden />}
          <Link href={href}>{label}</Link>
        </li>)}</ul>
      </section>}

      <section className="card panel wide">
        <div className="panel-head"><h2>광고비 대비 매출</h2><span className="subtle">최근 성과 등록 광고</span></div>
        {chart.length ? <Bars label="광고별 광고비와 매출" data={chart} series={[{ name: "광고비", tone: "blue" }, { name: "구매 매출", tone: "green" }]} />
          : <p className="subtle">광고 집행 후 운영팀이 성과를 등록하면 그래프가 표시돼요.</p>}
      </section>

      {!affiliated && <section className="card panel">
        <div className="panel-head"><h2>최근 충전금 내역</h2><Link href="/wallet#history" className="inline-link">더 보기</Link></div>
        {ledger.length ? <ul className="mini-ledger">{ledger.slice(0, 5).map((entry) => <li key={entry.id}>
          <div><strong>{ledgerLabel[entry.type]}</strong><span>{entry.memo}</span></div>
          <b className={ledgerSign[entry.type] > 0 ? "plus" : ledgerSign[entry.type] < 0 ? "minus" : ""}>{ledgerSign[entry.type] > 0 ? "+" : ledgerSign[entry.type] < 0 ? "−" : ""}{krw(entry.amount)}</b>
        </li>)}</ul> : <p className="subtle">아직 충전금 내역이 없어요.</p>}
      </section>}
    </div>

    {!affiliated && recommended.length > 0 && <>
      <div className="list-heading"><h2>방송에 맞는 광고</h2><Link href="/catalog" className="inline-link">전체 상품 보기</Link></div>
      <div className="cards-grid">{recommended.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
    </>}
  </>;
}

/* ---------------- 충전금 · 결제 ---------------- */

export function WalletView({ workspace, update, busy, requestedAmount }: { workspace: Workspace; update: Update; busy: boolean; requestedAmount?: string }) {
  const requested = Number(requestedAmount);
  const initial = Number.isFinite(requested) && requested >= chargePolicy.min ? Math.min(chargePolicy.max, Math.ceil(requested / chargePolicy.unit) * chargePolicy.unit) : 100000;
  const [amount, setAmount] = useState(initial);
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [agree, setAgree] = useState(false);
  const [tab, setTab] = useState<"payments" | "ledger">("payments");
  const [refundFor, setRefundFor] = useState("");
  const { wallet, payments, ledger, testTools, checkoutAvailable } = workspace;
  const valid = amount >= chargePolicy.min && amount <= chargePolicy.max && amount % chargePolicy.unit === 0;

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!checkoutAvailable) return;
    const result = await update({ action: "createCharge", amount, method }, { quiet: true });
    const checkout = result?.result?.checkout as { kind: string; url?: string } | undefined;
    if (checkout?.kind === "redirect" && checkout.url) window.location.assign(checkout.url);
  }

  async function deposit(paymentKey: string) {
    const response = await fetch("/api/mock-pg", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "deposit", paymentKey }) });
    if (!response.ok) alert("입금 시뮬레이션에 실패했어요.");
    window.location.reload();
  }

  return <>
    <Heading title="충전금 · 결제" description="충전금을 미리 채워 두고 광고 신청 시 바로 사용하세요. 1원 = 광고비 1원" />
    <div className="wallet-cards">
      <div className="card balance-card main"><span>사용 가능</span><strong>{krw(wallet?.balance ?? 0)}</strong></div>
      <div className="card balance-card"><span>광고 예치 중</span><strong>{krw(wallet?.held ?? 0)}</strong><small>집행 시작 시 차감, 반려·취소 시 반환</small></div>
      <div className="card balance-card"><span>누적 충전</span><strong>{krw(wallet?.totalCharged ?? 0)}</strong><small>환불 {krw(wallet?.totalRefunded ?? 0)}</small></div>
      <div className="card balance-card"><span>누적 광고비</span><strong>{krw(wallet?.totalSpent ?? 0)}</strong><small>집행 확정 + 멤버십</small></div>
    </div>

    <form className="form-columns charge-layout" onSubmit={pay}>
      <section className="card form-card stack">
        <h2>충전 금액</h2>
        <div className="chip-grid">{chargePolicy.presets.map((value) =>
          <button type="button" key={value} className="chip" aria-pressed={amount === value} onClick={() => setAmount(value)}>{shortWon(value)}원</button>)}</div>
        <label>직접 입력 <small>{won(chargePolicy.min)} ~ {won(chargePolicy.max)}, {won(chargePolicy.unit)} 단위</small>
          <input type="number" inputMode="numeric" min={chargePolicy.min} max={chargePolicy.max} step={chargePolicy.unit} value={amount || ""} onChange={(event) => setAmount(Number(event.target.value))} />
        </label>
        <fieldset className="method-field"><legend>결제 수단</legend>
          <div className="method-grid">{(Object.keys(paymentMethodLabel) as PaymentMethod[]).map((item) =>
            <label key={item} className={method === item ? "checked" : ""}><input type="radio" name="method" value={item} checked={method === item} onChange={() => setMethod(item)} />{paymentMethodLabel[item]}</label>)}</div>
        </fieldset>
      </section>
      <section className="card form-card stack sticky-card">
        <h2>결제 정보</h2>
        <dl className="receipt">
          <div><dt>충전 금액</dt><dd>{krw(valid ? amount : 0)}</dd></div>
          <div><dt>공급가액</dt><dd>{krw(valid ? amount - vatOf(amount) : 0)}</dd></div>
          <div><dt>부가세</dt><dd>{krw(valid ? vatOf(amount) : 0)}</dd></div>
          <div className="total"><dt>충전 후 잔액</dt><dd>{krw((wallet?.balance ?? 0) + (valid ? amount : 0))}</dd></div>
        </dl>
        <label className="agree"><input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} />
          <span>충전금 이용 안내를 확인했어요. 미사용 충전금은 환불을 요청할 수 있고, 광고에 사용·예치된 금액은 제외돼요.</span></label>
        <button className="button primary full" type="submit" disabled={busy || !valid || !agree || !checkoutAvailable}>{busy ? "결제창 여는 중…" : `${krw(valid ? amount : 0)} 결제하기`}</button>
        {!checkoutAvailable ? <p className="small-note">충전 결제 연결이 준비되면 이 화면에서 결제할 수 있어요.</p>
          : testTools && <p className="small-note">테스트 환경의 모의 PG에서는 실제 결제가 발생하지 않아요.</p>}
      </section>
    </form>

    <div className="list-heading" id="history"><h2>내역</h2>
      <div className="segmented"><button type="button" aria-pressed={tab === "payments"} onClick={() => setTab("payments")}>결제 내역</button><button type="button" aria-pressed={tab === "ledger"} onClick={() => setTab("ledger")}>충전금 사용 내역</button></div>
    </div>
    {tab === "payments" ? (payments.length ? <div className="table-wrap card"><table className="data-table">
      <thead><tr><th>요청 일시</th><th>주문번호</th><th>결제 수단</th><th>금액</th><th>상태</th><th>관리</th></tr></thead>
      <tbody>{payments.map((payment) => <tr key={payment.id}>
        <td data-label="요청 일시">{dateTime(payment.requestedAt)}</td>
        <td data-label="주문번호" className="mono">{payment.orderId}</td>
        <td data-label="결제 수단">{paymentMethodLabel[payment.method as PaymentMethod] ?? payment.method}</td>
        <td data-label="금액"><b>{krw(payment.amount)}</b>{payment.refundedAmount > 0 && <small className="block">환불 {krw(payment.refundedAmount)}</small>}</td>
        <td data-label="상태"><span className={`status pay-${payment.status}`}>{paymentStatusLabel[payment.status]}</span>
          {payment.refundRequestedAt && <small className="block">환불 요청됨</small>}
          {payment.refundResponse && <small className="block warn-text">환불 요청 반려 · {payment.refundResponse}</small>}
          {payment.failReason && payment.status === "failed" && <small className="block">{payment.failReason}</small>}</td>
        <td data-label="관리">
          {payment.status === "waiting_deposit" && payment.virtualAccount && <div className="va-box">
            <span>{payment.virtualAccount.bank} {payment.virtualAccount.accountNumber}</span>
            <small>{dateTime(payment.virtualAccount.dueAt)}까지 입금</small>
            {testTools && payment.paymentKey && <button type="button" className="button soft compact" onClick={() => deposit(payment.paymentKey!)}>입금 시뮬레이션</button>}
          </div>}
          {(payment.status === "paid" || payment.status === "partial_refunded") && !payment.refundRequestedAt &&
            (refundFor === payment.id
              ? <form className="inline-form" onSubmit={async (event) => {
                event.preventDefault();
                const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
                if (await update({ action: "requestRefund", paymentId: payment.id, reason }, { success: "환불을 요청했어요. 관리자 확인 후 처리돼요." })) setRefundFor("");
              }}><input name="reason" placeholder="환불 사유" maxLength={300} required /><button className="button outline compact" disabled={busy}>요청</button></form>
              : <button type="button" className="button outline compact" onClick={() => setRefundFor(payment.id)}>환불 요청</button>)}
          {payment.receiptUrl && <a className="inline-link" href={payment.receiptUrl} target="_blank" rel="noreferrer">영수증</a>}
        </td>
      </tr>)}</tbody>
    </table></div> : <Empty icon={Receipt} title="결제 내역이 없어요" />)
      : (ledger.length ? <div className="table-wrap card"><table className="data-table">
        <thead><tr><th>일시</th><th>구분</th><th>내용</th><th>금액</th><th>잔액</th></tr></thead>
        <tbody>{ledger.map((entry) => <tr key={entry.id}>
          <td data-label="일시">{dateTime(entry.createdAt)}</td>
          <td data-label="구분"><span className={`status led-${entry.type}`}>{ledgerLabel[entry.type]}</span></td>
          <td data-label="내용">{entry.memo}</td>
          <td data-label="금액" className={ledgerSign[entry.type] > 0 ? "plus" : ledgerSign[entry.type] < 0 ? "minus" : ""}>{ledgerSign[entry.type] > 0 ? "+" : ledgerSign[entry.type] < 0 ? "−" : ""}{krw(entry.amount)}</td>
          <td data-label="잔액">{krw(entry.balanceAfter)}<small className="block">예치 {krw(entry.heldAfter)}</small></td>
        </tr>)}</tbody>
      </table></div> : <Empty icon={WalletIcon} title="충전금 사용 내역이 없어요" />)}
    <p className="small-note">충전 정책(최소·최대 금액, 환불 기준)은 기획 시안이며 PG 계약과 약관 확정 후 조정돼요.</p>
  </>;
}

/* ---------------- 상품 · 멤버십 ---------------- */

function Catalog({ settings }: { settings: CatalogSetting[] }) {
  const { offers, packages } = currentCatalog(settings);
  const [mode, setMode] = useState<"single" | "package">("single");
  const [category, setCategory] = useState("전체");
  const visible = mode === "package" ? packages : offers.filter((offer) => category === "전체" || offer.category === category);
  return <>
    <Heading title="광고 상품" description="방송 목표에 맞춰 개별 광고나 패키지를 고르세요. 충전금으로 바로 신청할 수 있어요." />
    <div className="segmented" aria-label="상품 형태">
      <button aria-pressed={mode === "single"} onClick={() => setMode("single")}>개별 광고</button>
      <button aria-pressed={mode === "package"} onClick={() => setMode("package")}>방송 패키지</button>
    </div>
    {mode === "single" && <div className="filters scroll-x" aria-label="광고 목적">{["전체", "방송 유입", "사전 홍보", "콘텐츠", "구매 전환"].map((item) =>
      <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
    )}</div>}
    {visible.length ? <div className="cards-grid">{visible.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
      : <Empty icon={Layers3} title="현재 신청할 수 있는 상품이 없어요" />}
    <p className="small-note">목표 클릭 수는 시청자 또는 구매자 수와 다릅니다.</p>
  </>;
}

function MembershipView({ workspace, update, busy }: { workspace: Workspace; update: Update; busy: boolean }) {
  const { plans } = currentCatalog(workspace.catalog);
  const { user, membership, wallet } = workspace;
  const [confirm, setConfirm] = useState("");
  const plan = plans.find(({ id }) => id === confirm);
  const balance = wallet?.balance ?? 0;
  return <>
    <Heading title="월정액 슬롯" description="정기 방송이 많다면 월정액으로 광고 슬롯을 미리 확보하세요. 충전금으로 결제돼요." />
    {membership && <section className="membership-banner">
      <div><span>이용 중인 멤버십</span><h2>{membership.name}</h2><p>남은 슬롯 {membership.remaining}개 / {membership.slots}개 · {fullDate(membership.expiresAt)}까지</p></div>
      <Link className="button white" href="/apply?offer=membership">방송에 슬롯 배정</Link>
    </section>}
    {plans.length ? <div className="cards-grid plan-grid">{plans.map((item) => <article className="card plan-card" id={`plan-${item.id}`} key={item.id}>
      <span className="offer-icon blue"><Ticket size={22} aria-hidden /></span>
      <h2>{item.name}</h2><p>{item.description}</p><strong>{won(item.price)} <small>/ 30일</small></strong>
      <ul><li>월 {item.slots}개 슬롯 · 슬롯당 {won(Math.round(item.price / item.slots))}</li><li>월 {number(item.slots * clickTargetPerSlot)}회 광고 클릭 목표</li>{item.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
      {user?.role === "seller" ? <button className="button soft full" disabled={busy || !!membership} onClick={() => setConfirm(item.id)}>{membership ? "이용 중" : "충전금으로 구매"}</button>
        : <Link href="/login?next=%2Fmembership" className="button soft full">로그인 후 이용</Link>}
    </article>)}</div> : <Empty icon={Ticket} title="현재 신규 구매 가능한 멤버십이 없어요" />}
    {plan && !membership && <section className="card confirmation">
      <h2>{plan.name} 멤버십 구매</h2>
      <dl className="receipt">
        <div><dt>결제 금액</dt><dd>{krw(plan.price)}</dd></div>
        <div><dt>현재 충전금</dt><dd>{krw(balance)}</dd></div>
        <div className="total"><dt>구매 후 잔액</dt><dd className={balance < plan.price ? "minus" : ""}>{krw(balance - plan.price)}</dd></div>
      </dl>
      {balance < plan.price ? <div className="button-row"><Link className="button primary" href={`/wallet?amount=${Math.max(chargePolicy.min, plan.price - balance)}`}>부족한 {krw(plan.price - balance)} 충전하기</Link><button className="button soft" onClick={() => setConfirm("")}>닫기</button></div>
        : <div className="button-row"><button className="button primary" disabled={busy} onClick={async () => {
          if (await update({ action: "buyMembership", planId: plan.id, expectedPrice: plan.price }, { success: `${plan.name} 멤버십을 시작했어요.` })) setConfirm("");
        }}>{krw(plan.price)} 결제</button><button className="button soft" disabled={busy} onClick={() => setConfirm("")}>닫기</button></div>}
    </section>}
    <p className="small-note">결제일부터 30일간 유효해요.</p>
  </>;
}

/* ---------------- 광고 신청 ---------------- */

export function Apply({ workspace, initialOffer, initialChannel, update, busy }: { workspace: Workspace; initialOffer?: string; initialChannel?: string; update: Update; busy: boolean }) {
  const agency = workspace.user?.role === "agency";
  const managedSellers = workspace.agency?.sellers.filter(({ suspendedAt }) => !suspendedAt) ?? [];
  const [sellerId, setSeller] = useState(managedSellers[0]?.id ?? "");
  const managedSeller = managedSellers.find(({ id }) => id === sellerId);
  const { offers, packages } = currentCatalog(workspace.catalog);
  const choices = [...offers, ...packages].filter((item) => !agency || (item.agencyPrice !== null && (managedSeller?.prices[item.id] ?? item.price ?? 0) >= item.agencyPrice));
  const [offerId, setOffer] = useState(initialOffer === "membership" ? initialOffer
    : initialOffer ? choices.find(({ id }) => id === initialOffer)?.id ?? "" : choices[0]?.id ?? (workspace.membership ? "membership" : ""));
  const [channel, setChannel] = useState(workspace.channels.find(({ id }) => id === initialChannel));
  const [slotCount, setSlotCount] = useState(1);
  const [quantity, setQuantity] = useState(() => choices.find(({ id }) => id === (initialOffer ?? choices[0]?.id))?.minQuantity ?? 1);
  const key = useRef<string | null>(null);
  const router = useRouter();
  const offer = choices.find(({ id }) => id === offerId);
  const membership = workspace.membership;
  const slots = offerId === "membership";
  const balance = workspace.wallet?.balance ?? 0;
  const unitPrice = agency ? offer?.agencyPrice : offer?.price;
  const price = unitPrice ? unitPrice * quantity : 0;
  const shortage = Math.max(0, price - balance);
  const quote = !slots && offer?.price === null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    key.current ??= crypto.randomUUID();
    if (await update({ ...values, notes: values.notes ?? "", action: "createCampaign", sellerId, offerId, quantity, expectedPrice: unitPrice, slots: slotCount, requestKey: key.current }, { success: "광고를 신청했어요. 검수 후 예약돼요." })) {
      router.push(agency ? "/agency/campaigns" : "/schedule");
    }
  }
  return <>
    <Heading title={agency ? "소속 셀러 광고 신청" : "광고 신청"} description={agency ? "소속 셀러를 선택하면 에이전시 충전금에서 공급가가 예치돼요." : "홍보할 방송 정보와 광고를 고르면, 충전금에서 광고비가 예치돼요."} />
    <ol className="flow-steps"><li className="on">신청 · 광고비 예치</li><li>검수 · 승인</li><li>매체 예약</li><li>집행 시 차감</li><li>성과 리포트</li></ol>
    <form className="form-columns" onSubmit={submit}>
      <div className="card form-card stack">
        <h2>방송 정보</h2>
        {agency ? <label>소속 셀러<select value={sellerId} required onChange={(event) => setSeller(event.target.value)}>
          <option value="">셀러 선택</option>{managedSellers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label> : <div className="button-row"><Link className="inline-link" href="/channels">저장한 방송 채널 관리</Link></div>}
        {workspace.channels.length > 0 && <label>저장한 채널 불러오기<select value={channel?.id ?? ""} onChange={(event) => setChannel(workspace.channels.find(({ id }) => id === event.target.value))}>
          <option value="">직접 입력</option>{workspace.channels.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </select></label>}
        <label>방송 이름<input name="title" maxLength={100} required placeholder="예: 금요일 저녁 뷰티 특가" /></label>
        <CampaignPlatform key={channel?.id ?? (sellerId || "manual")} channel={channel} platform={managedSeller?.platforms[0] ?? workspace.user?.platforms[0]} otherPlatform={managedSeller?.otherPlatform ?? workspace.user?.otherPlatform} />
        <label>방송 시작 일시 <small>한국 시간</small><input type="datetime-local" name="startsAt" required /></label>
        <label>광고 소재 링크 <small>선택</small><input type="url" name="creativeUrl" placeholder="https://" maxLength={2048} /></label>
        <label>광고 요청 사항 <small>선택</small><textarea name="notes" maxLength={1000} placeholder="홍보할 상품, 할인 혜택, 희망 타깃 등을 알려주세요." /></label>
      </div>
      <div className="card form-card stack sticky-card">
        <h2>신청 내용</h2>
        <label>광고 상품<select value={offer?.id ?? (slots ? "membership" : "")} onChange={(event) => {
          setOffer(event.target.value); setQuantity(choices.find(({ id }) => id === event.target.value)?.minQuantity ?? 1);
        }} required>
          <option value="">광고 상품을 선택하세요</option>
          <optgroup label="개별 광고">{choices.filter((item) => item.category !== "방송 패키지").map((item) => <option value={item.id} key={item.id}>{item.name} · {agency ? krw(item.agencyPrice!) : offerPrice(item)}</option>)}</optgroup>
          <optgroup label="방송 패키지">{choices.filter((item) => item.category === "방송 패키지").map((item) => <option value={item.id} key={item.id}>{item.name} · {agency ? krw(item.agencyPrice!) : offerPrice(item)}</option>)}</optgroup>
          {!agency && <option value="membership">멤버십 슬롯 사용</option>}
        </select></label>
        {offer && <label>신청 수량 <small>{number(offer.minQuantity)}~{number(offer.maxQuantity)}</small>
          <input type="number" min={offer.minQuantity} max={offer.maxQuantity} value={quantity || ""} onChange={(event) => setQuantity(Number(event.target.value))} required />
        </label>}
        {slots && <label>사용할 슬롯<input type="number" min={1} max={membership?.remaining || 1} value={slotCount} onChange={(event) => setSlotCount(Number(event.target.value))} required /></label>}
        {agency && choices.length === 0 && <div className="guide-note" role="status">
          <strong>아직 신청할 수 있는 광고 상품이 없어요.</strong>
          <p>에이전시 광고는 최고관리자가 상품별 에이전시 공급가를 등록한 뒤에 신청할 수 있어요. 공급가가 셀러 판매가보다 높은 상품도 목록에서 빠져요. 오른쪽 아래 문의하기로 공급가 등록을 요청해 주세요.</p>
        </div>}
        {!offer && !slots ? (agency && choices.length === 0) ? null : <p className="subtle">{initialOffer ? "이 상품은 현재 신청할 수 없어요. 다른 상품을 선택해 주세요." : "신청 가능한 상품을 선택해 주세요."}</p>
          : slots ? <div className="summary-box"><span>예상 클릭 목표</span><strong>{number(slotCount * clickTargetPerSlot)}회</strong><span>사용 가능 슬롯 {membership?.remaining ?? 0}개 · 충전금 차감 없음</span></div>
          : quote ? <div className="summary-box"><span>견적 상품</span><strong>{offer && offerPrice(offer)}</strong><span>운영팀이 견적을 등록하면 &lsquo;내 광고&rsquo;에서 충전금으로 결제할 수 있어요.</span></div>
          : <dl className="receipt">
            <div><dt>{agency ? "에이전시 공급가 합계" : "광고비"}</dt><dd>{krw(price)}</dd></div>
            {agency && offer && <div><dt>셀러 판매가 기준 차익</dt><dd>{krw(((managedSeller?.prices[offer.id] ?? offer.price ?? 0) - (unitPrice ?? 0)) * quantity)}</dd></div>}
            <div><dt>현재 충전금</dt><dd>{krw(balance)}</dd></div>
            <div className="total"><dt>예치 후 잔액</dt><dd className={shortage ? "minus" : ""}>{krw(balance - price)}</dd></div>
          </dl>}
        {slots && !membership?.remaining && <Link href="/membership" className="inline-link">사용할 수 있는 멤버십 슬롯 확인</Link>}
        {shortage > 0 && <Link className="button soft full" href={`${agency ? "/agency/wallet" : "/wallet"}?amount=${Math.max(chargePolicy.min, shortage)}`}><CreditCard size={17} aria-hidden />부족한 {krw(shortage)} 충전하기</Link>}
        <button className="button primary full" type="submit" disabled={busy || (agency && !managedSeller) || (!offer && !slots) || (slots && !membership?.remaining) || shortage > 0}>{busy ? "신청 중…" : price ? `${krw(price)} 예치하고 신청` : "광고 신청 제출"}</button>
        <p className="small-note">예치된 광고비는 광고 집행이 시작될 때 차감되고, 반려·취소되면 충전금으로 돌아와요.</p>
      </div>
    </form>
  </>;
}

function CampaignPlatform({ channel, platform, otherPlatform, url }: { channel?: Channel; platform?: string; otherPlatform?: string; url?: string }) {
  const [selected, setSelected] = useState(channel?.platform ?? platform ?? "");
  return <>
    <PlatformField platform={selected} onChange={setSelected} otherPlatform={channel?.otherPlatform ?? otherPlatform} />
    <label>방송 또는 쇼핑 페이지 주소<input type="url" name="channelUrl" defaultValue={channel?.url ?? url} placeholder="https://" maxLength={2048} required /></label>
  </>;
}

function EditCampaign({ campaign, busy, update, onClose }: { campaign: Campaign; busy: boolean; update: Update; onClose: () => void }) {
  const knownPlatform = platforms.includes(campaign.platform);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (await update({ ...fields, action: "updateCampaign", id: campaign.id, expectedRevision: campaign.history[0]?.id ?? 0 },
      { success: "방송 정보와 광고 소재를 수정했어요." })) onClose();
  }
  return <form className="summary-box stack" onSubmit={submit}>
    <strong>신청 수정</strong>
    <p>검수 대기 중에는 방송 정보와 광고 소재를 수정할 수 있어요. 광고 상품과 예치 금액은 신청 내역에 유지돼요.</p>
    <label>방송 이름<input name="title" defaultValue={campaign.title} maxLength={100} required /></label>
    <CampaignPlatform platform={knownPlatform ? campaign.platform : "기타"} otherPlatform={knownPlatform ? undefined : campaign.platform} url={campaign.channelUrl} />
    <label>방송 시작 일시 <small>한국 시간</small><input name="startsAt" type="datetime-local" defaultValue={seoulDateTimeInput(campaign.startsAt)} required /></label>
    <label>광고 소재 링크<input name="creativeUrl" type="url" defaultValue={campaign.creativeUrl} maxLength={2048} /></label>
    <label>광고 요청 사항<textarea name="notes" defaultValue={campaign.notes} maxLength={1000} /></label>
    <div className="button-row">
      <button className="button primary compact" disabled={busy}>신청 수정 저장</button>
      <button className="button outline compact" type="button" onClick={onClose}>닫기</button>
    </div>
  </form>;
}

/* ---------------- 내 광고 ---------------- */

function CampaignCard({ campaign, busy, update, readOnly }: { campaign: Campaign; busy: boolean; update: Update; readOnly: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const metrics = [["clicks", "광고 클릭"], ["visits", "상품 방문"], ["orders", "구매 건수"], ["revenue", "구매 매출"]] as const;
  const show = (field: typeof metrics[number][0]) => {
    const value = campaign[field];
    return value === null ? "미등록" : field === "revenue" ? won(value) : number(value);
  };
  const cancellable = !readOnly && (campaign.status === "requested" || campaign.status === "approved");
  const roas = campaign.revenue !== null && campaign.billing === "captured" && campaign.chargedAmount ? Math.round(campaign.revenue / campaign.chargedAmount * 100) : null;
  return <article className="card campaign-row">
    <div className="campaign-top"><div>
      <StatusBadge campaign={campaign} />
      <h2>{campaign.title}</h2><p>{campaign.platform} · {fullDate(campaign.startsAt)}</p>
    </div><div className="campaign-product"><strong>{campaign.offerName}</strong>
      <p>{campaign.slots ? `슬롯 ${campaign.slots}개` : campaign.price === null ? "견적 대기" : won(campaign.price)}{(campaign.quantity ?? 1) > 1 && ` · ${number(campaign.quantity!)}개`}</p></div></div>
    {campaign.adminMemo && <p className="memo">운영팀 메모 · {campaign.adminMemo}</p>}
    <details><summary>신청 및 성과 상세</summary>
      <div className="campaign-details">
        <a className="inline-link" href={campaign.channelUrl} target="_blank" rel="noreferrer">방송 또는 쇼핑 페이지 열기</a>
        {campaign.creativeUrl && <a className="inline-link" href={campaign.creativeUrl} target="_blank" rel="noreferrer">광고 소재 열기</a>}
        {campaign.notes && <p>{campaign.notes}</p>}
        {campaign.clickTarget !== null && <p>광고 클릭 목표 {number(campaign.clickTarget)}회</p>}
        {roas !== null && <p>광고비 대비 매출 (ROAS) {number(roas)}%</p>}
        <dl className="metrics">{metrics.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{show(field)}</dd></div>)}</dl>
        <CampaignHistory campaign={campaign} />
      </div>
    </details>
    <div className="button-row">
      {!readOnly && campaign.status === "requested" && <button className="button soft compact" disabled={busy} onClick={() => { setConfirm(false); setEditing(!editing); }}>{editing ? "수정 닫기" : "신청 수정"}</button>}
      {!readOnly && campaign.status === "approved" && campaign.billing === "unpaid" && campaign.price !== null &&
        <button className="button primary compact" disabled={busy} onClick={() => update({ action: "payQuote", id: campaign.id }, { success: "견적 광고비를 예치했어요." })}>견적 {krw(campaign.price)} 충전금으로 결제</button>}
      {cancellable && <button className="button outline compact" disabled={busy} onClick={() => { setEditing(false); setConfirm(true); }}>신청 취소</button>}
    </div>
    {editing && campaign.status === "requested" && <EditCampaign campaign={campaign} busy={busy} update={update} onClose={() => setEditing(false)} />}
    {confirm && <div className="summary-box" role="group" aria-label="신청 취소 확인"><strong>신청을 취소할까요?</strong>
      {campaign.billing === "held" && <span>예치한 광고비 {krw(campaign.chargedAmount)}이 충전금으로 돌아와요.</span>}
      <div className="button-row"><button className="button primary compact" disabled={busy} onClick={async () => {
        if (await update({ action: "changeStatus", id: campaign.id, status: "cancelled" satisfies Status }, { success: "신청을 취소했어요." })) setConfirm(false);
      }}>취소하기</button><button disabled={busy} className="button outline compact" onClick={() => setConfirm(false)}>돌아가기</button></div></div>}
  </article>;
}

function Schedule({ workspace, update, busy, initialFilter }: { workspace: Workspace; update: Update; busy: boolean; initialFilter?: string }) {
  const [tab, setTab] = useState(initialFilter === "quote" ? "견적 결제 대기" : "전체");
  const [query, setQuery] = useState("");
  const filters = ["전체", "검수 대기", "견적 결제 대기", "승인", "예약 완료", "집행 중", "완료", "취소·반려"];
  const keyword = query.trim().toLowerCase();
  const campaigns = workspace.campaigns.filter(({ status, billing, title, platform, offerName }) => {
    const matched = tab === "전체" || (tab === "견적 결제 대기" && status === "approved" && billing === "unpaid") ||
      (tab === "취소·반려" && (status === "cancelled" || status === "rejected")) || statusLabel[status] === tab;
    return matched && [title, platform, offerName].some((value) => value.toLowerCase().includes(keyword));
  });
  return <>
    <Heading title="내 광고 · 성과" description="신청한 광고의 진행 상태, 광고비 처리, 성과를 확인하세요.">
      {!workspace.user?.agencyId && <Link href="/apply" className="button primary"><Plus size={18} aria-hidden />새 광고 신청</Link>}
    </Heading>
    <div className="toolbar">
      <div className="filters scroll-x">{filters.map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
      <label className="search-box"><Search size={17} aria-hidden /><span className="sr-only">광고 검색</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="방송명·플랫폼·상품 검색" /></label>
    </div>
    <div className="stack">{campaigns.length ? campaigns.map((campaign) => <CampaignCard key={campaign.id} campaign={campaign} busy={busy} update={update} readOnly={Boolean(workspace.user?.agencyId)} />) :
      <Empty icon={CalendarDays} title={workspace.campaigns.length ? "검색 조건에 맞는 광고가 없어요" : "아직 신청한 광고가 없어요"}><Link className="button soft" href="/catalog">광고 상품 보기</Link></Empty>}</div>
  </>;
}

/* ---------------- 계산기 · 내 정보 ---------------- */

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
    <Heading title="광고 효율 계산기" description="광고비와 판매 조건을 바꿔 예상 손익을 비교해 보세요. 결과는 입력값 기반 추정치예요." />
    <div className="form-columns calculator-layout">
      <div className="card form-card stack"><h2>광고와 판매 조건</h2>{fields.map(([label, value, set, step, max]) =>
        <label key={label}>{label}<input type="number" inputMode="decimal" min={0} max={max} step={step} value={value} onChange={(event) => set(Math.min(max, Math.max(0, Number(event.target.value))))} /></label>)}</div>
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

/* ---------------- 셀러 센터 ---------------- */

const publicSections: Section[] = ["catalog", "calculator", "membership"];

export function SellerCenter({ section, initialOffer, initialChannel, amount, filter }: { section: Section; initialOffer?: string; initialChannel?: string; amount?: string; filter?: string }) {
  const { workspace, loading, busy, error, notice, update } = useWorkspace();
  const router = useRouter();
  const user = workspace.user;
  const groups = useMemo(() => sellerNav(workspace), [workspace]);
  const isSeller = user?.role === "seller";
  const agencyTarget = section === "wallet" ? "/agency/wallet" : section === "apply" ? "/agency/apply" : "/agency";

  let content: React.ReactNode;
  if (loading) content = <p className="loading" role="status">불러오는 중…</p>;
  else if (user?.role === "admin") content = <Empty icon={ClipboardList} title="최고관리자 계정으로 로그인되어 있어요"><Link href="/admin" className="button primary">관리자 대시보드로 이동</Link></Empty>;
  else if (user?.role === "agency") content = <Empty icon={ClipboardList} title="에이전시 계정으로 로그인되어 있어요"><Link href={agencyTarget} className="button primary">에이전시 센터로 이동</Link></Empty>;
  else if (user?.agencyId && (section === "wallet" || section === "apply" || section === "membership")) {
    content = <Empty icon={Radio} title={`${user.agencyName}에서 광고를 관리해요`}><Link href="/schedule" className="button primary">내 광고 · 성과 보기</Link></Empty>;
  }
  else if (!isSeller && !publicSections.includes(section)) {
    const advertisedOffer = section === "apply" && initialOffer && (findOffer(initialOffer) || initialOffer === "membership");
    content = <SignInCard next={advertisedOffer ? `/apply?offer=${initialOffer}` : `/${section}`} />;
  }
  else content = <>
    {section === "dashboard" && <Dashboard workspace={workspace} />}
    {section === "wallet" && <WalletView workspace={workspace} update={update} busy={busy} requestedAmount={amount} />}
    {section === "catalog" && <Catalog settings={workspace.catalog} />}
    {section === "membership" && <MembershipView workspace={workspace} update={update} busy={busy} />}
    {section === "apply" && <Apply key={`${initialOffer ?? ""}:${initialChannel ?? ""}`} workspace={workspace} initialOffer={initialOffer} initialChannel={initialChannel} update={update} busy={busy} />}
    {section === "schedule" && <Schedule key={filter} workspace={workspace} update={update} busy={busy} initialFilter={filter} />}
    {section === "calculator" && <Calculator />}
    {section === "profile" && isSeller && <SellerProfile user={user} update={update} busy={busy} />}
    {section === "channels" && <SellerChannels channels={workspace.channels} update={update} busy={busy} />}
  </>;

  return <AppShell
    area="셀러 센터"
    current={`/${section}`}
    groups={groups}
    user={user && isSeller ? { ...user, roleLabel: "라이브셀러", profileHref: "/profile" } : null}
    headerExtra={isSeller && !user.agencyId ? <Link href="/wallet" className="balance-chip"><WalletIcon size={16} aria-hidden />{krw(workspace.wallet?.balance ?? 0)}</Link> : null}
    busy={busy}
    onSignOut={async () => { if (await update({ action: "signOut" }, { quiet: true })) router.push("/"); }}
  >
    <Notices error={error} notice={notice} />
    {content}
  </AppShell>;
}
