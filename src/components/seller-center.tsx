"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useRef, useState } from "react";
import {
  BarChart3, CalendarDays, CheckCircle2, Circle, ClipboardList, CreditCard, House, Layers3, MousePointerClick,
  Plus, Radio, Receipt, Ticket, TrendingUp, UserRound, Wallet as WalletIcon,
} from "lucide-react";
import { chargePolicy, clickTargetPerSlot, findOffer, number, offerPrice, offers, packages, plans, platforms, vatOf, won } from "@/lib/catalog";
import { paymentMethodLabel, type PaymentMethod } from "@/lib/payments/gateway";
import {
  billingLabel, estimate, seoulTime, ledgerLabel, ledgerSign, paymentStatusLabel, statusLabel,
  type Campaign, type Section, type Status, type Workspace,
} from "@/lib/workspace";
import { AppShell, type NavGroup } from "./app-shell";
import { OfferCard } from "./offer-card";
import { Bars, dateTime, Empty, fullDate, Heading, krw, Notices, shortWon, Stat, type Update, useWorkspace } from "./ui";

function sellerNav(workspace: Workspace): NavGroup[] {
  const waiting = workspace.campaigns.filter(({ status, billing }) => status === "approved" && billing === "unpaid").length;
  return [
    { title: "홈", items: [
      { href: "/dashboard", name: "대시보드", short: "홈", icon: House, mobile: true },
      { href: "/wallet", name: "충전금 · 결제", short: "충전", icon: WalletIcon, mobile: true },
    ] },
    { title: "광고", items: [
      { href: "/apply", name: "광고 신청", short: "광고 신청", icon: Plus, mobile: true },
      { href: "/schedule", name: "내 광고 · 성과", short: "내 광고", icon: CalendarDays, badge: waiting || undefined, mobile: true },
      { href: "/catalog", name: "광고 상품", icon: Layers3 },
      { href: "/membership", name: "월정액 슬롯", icon: Ticket },
      { href: "/calculator", name: "효율 계산기", icon: BarChart3 },
    ] },
    { title: "계정", items: [{ href: "/profile", name: "내 정보", icon: UserRound }] },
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
  const now = new Date().toISOString();
  const upcoming = campaigns.filter(({ startsAt, status }) => startsAt > now && ["requested", "approved", "scheduled", "live"].includes(status))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 4);
  const performance = campaigns.filter(({ clicks, revenue }) => clicks !== null || revenue !== null);
  const totals = performance.reduce((sum, item) => ({ clicks: sum.clicks + (item.clicks ?? 0), orders: sum.orders + (item.orders ?? 0), revenue: sum.revenue + (item.revenue ?? 0), cost: sum.cost + item.chargedAmount }), { clicks: 0, orders: 0, revenue: 0, cost: 0 });
  const roas = totals.cost ? Math.round(totals.revenue / totals.cost * 100) : null;
  const active = campaigns.filter(({ status }) => ["approved", "scheduled", "live"].includes(status)).length;
  const unpaid = campaigns.filter(({ status, billing }) => status === "approved" && billing === "unpaid");
  const chart = [...performance].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(-6)
    .map((item) => ({ label: seoulTime(item.startsAt, { month: "numeric", day: "numeric" }).replace(/\. ?/g, "/").replace(/\/$/, ""), values: [item.chargedAmount, item.revenue ?? 0] }));
  const steps = [
    { done: true, label: "라이브셀러 가입", href: "/profile" },
    { done: payments.some(({ status }) => status === "paid" || status === "partial_refunded"), label: "충전금 첫 충전", href: "/wallet" },
    { done: campaigns.length > 0, label: "첫 광고 신청", href: "/apply" },
    { done: performance.length > 0, label: "광고 성과 확인", href: "/schedule" },
  ];
  const progress = steps.filter(({ done }) => done).length;

  return <>
    <Heading title={`${user!.name}님, 안녕하세요`} description="충전금으로 방송 광고를 신청하고 성과를 한눈에 확인하세요.">
      <Link href="/wallet" className="button soft"><CreditCard size={18} aria-hidden />충전하기</Link>
      <Link href="/apply" className="button primary"><Plus size={18} aria-hidden />새 광고 신청</Link>
    </Heading>

    {unpaid.length > 0 && <Link href="/schedule" className="alert-strip"><Receipt size={18} aria-hidden />견적이 도착한 광고가 {unpaid.length}건 있어요. 충전금으로 결제하면 예약이 진행돼요.</Link>}

    <section className="wallet-hero">
      <div>
        <span>사용 가능 충전금</span>
        <strong>{krw(wallet?.balance ?? 0)}</strong>
        <p>광고 예치 중 {krw(wallet?.held ?? 0)} · 누적 광고비 {krw(wallet?.totalSpent ?? 0)}</p>
      </div>
      <div className="button-row">
        <Link href="/wallet" className="button white">충전하기</Link>
        <Link href="/wallet#history" className="button glass">사용 내역</Link>
      </div>
    </section>

    <div className="stats-grid">
      <Stat icon={Radio} label="진행 중인 광고" value={`${active}건`} hint={`전체 ${campaigns.length}건`} />
      <Stat icon={Ticket} label="남은 월정액 슬롯" value={membership ? `${membership.remaining}/${membership.slots}개` : "미사용"} hint={membership ? `${membership.name} · ${dateTime(membership.expiresAt)}까지` : "월정액으로 할인된 슬롯 사용"} tone="violet" />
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
        </li>)}</ul> : <p className="subtle">예정된 방송 광고가 없어요. <Link href="/apply" className="inline-link">광고 신청하기</Link></p>}
      </section>

      <section className="card panel">
        <div className="panel-head"><h2>시작 가이드</h2><span className="subtle">{progress}/{steps.length}</span></div>
        <div className="progress"><span style={{ width: `${progress / steps.length * 100}%` }} /></div>
        <ul className="checklist">{steps.map(({ done, label, href }) => <li key={label} className={done ? "done" : ""}>
          {done ? <CheckCircle2 size={19} aria-hidden /> : <Circle size={19} aria-hidden />}
          <Link href={href}>{label}</Link>
        </li>)}</ul>
      </section>

      <section className="card panel wide">
        <div className="panel-head"><h2>광고비 대비 매출</h2><span className="subtle">최근 성과 등록 광고</span></div>
        {chart.length ? <Bars label="광고별 광고비와 매출" data={chart} series={[{ name: "광고비", tone: "blue" }, { name: "구매 매출", tone: "green" }]} />
          : <p className="subtle">광고 집행 후 운영팀이 성과를 등록하면 그래프가 표시돼요.</p>}
      </section>

      <section className="card panel">
        <div className="panel-head"><h2>최근 충전금 내역</h2><Link href="/wallet#history" className="inline-link">더 보기</Link></div>
        {ledger.length ? <ul className="mini-ledger">{ledger.slice(0, 5).map((entry) => <li key={entry.id}>
          <div><strong>{ledgerLabel[entry.type]}</strong><span>{entry.memo}</span></div>
          <b className={ledgerSign[entry.type] > 0 ? "plus" : ledgerSign[entry.type] < 0 ? "minus" : ""}>{ledgerSign[entry.type] > 0 ? "+" : ledgerSign[entry.type] < 0 ? "−" : ""}{krw(entry.amount)}</b>
        </li>)}</ul> : <p className="subtle">아직 충전금 내역이 없어요.</p>}
      </section>
    </div>

    <div className="list-heading"><h2>방송에 맞는 광고</h2><Link href="/catalog" className="inline-link">전체 상품 보기</Link></div>
    <div className="cards-grid">{[offers[0], offers[1], packages[1]].map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
  </>;
}

/* ---------------- 충전금 · 결제 ---------------- */

function WalletView({ workspace, update, busy, requestedAmount }: { workspace: Workspace; update: Update; busy: boolean; requestedAmount?: string }) {
  const requested = Number(requestedAmount);
  const initial = Number.isFinite(requested) && requested >= chargePolicy.min ? Math.min(chargePolicy.max, Math.ceil(requested / chargePolicy.unit) * chargePolicy.unit) : 100000;
  const [amount, setAmount] = useState(initial);
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [agree, setAgree] = useState(false);
  const [tab, setTab] = useState<"payments" | "ledger">("payments");
  const [refundFor, setRefundFor] = useState("");
  const { wallet, payments, ledger, testTools } = workspace;
  const valid = amount >= chargePolicy.min && amount <= chargePolicy.max && amount % chargePolicy.unit === 0;

  async function pay(event: FormEvent) {
    event.preventDefault();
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
        <button className="button primary full" type="submit" disabled={busy || !valid || !agree}>{busy ? "결제창 여는 중…" : `${krw(valid ? amount : 0)} 결제하기`}</button>
        <p className="small-note">현재는 <b>모의 PG</b>로 연결돼 실제 결제가 일어나지 않아요. PG 계약 후 같은 화면에서 실제 결제창이 열려요.</p>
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

function Catalog() {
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
    <div className="cards-grid">{visible.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
    <p className="small-note">표시 가격과 클릭 수는 기획안 기준입니다. 목표 클릭 수는 시청자 또는 구매자 수와 다릅니다.</p>
  </>;
}

function MembershipView({ workspace, update, busy }: { workspace: Workspace; update: Update; busy: boolean }) {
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
    <div className="cards-grid plan-grid">{plans.map((item) => <article className="card plan-card" id={`plan-${item.id}`} key={item.id}>
      <span className="offer-icon blue"><Ticket size={22} aria-hidden /></span>
      <h2>{item.name}</h2><p>{item.description}</p><strong>{won(item.price)} <small>/ 30일</small></strong>
      <ul><li>월 {item.slots}개 슬롯 · 슬롯당 {won(Math.round(item.price / item.slots))}</li><li>월 {number(item.slots * clickTargetPerSlot)}회 광고 클릭 목표</li>{item.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
      {user?.role === "seller" ? <button className="button soft full" disabled={busy || !!membership} onClick={() => setConfirm(item.id)}>{membership ? "이용 중" : "충전금으로 구매"}</button>
        : <Link href="/login?next=%2Fmembership" className="button soft full">로그인 후 이용</Link>}
    </article>)}</div>
    {plan && !membership && <section className="card confirmation">
      <h2>{plan.name} 멤버십 구매</h2>
      <dl className="receipt">
        <div><dt>결제 금액</dt><dd>{krw(plan.price)}</dd></div>
        <div><dt>현재 충전금</dt><dd>{krw(balance)}</dd></div>
        <div className="total"><dt>구매 후 잔액</dt><dd className={balance < plan.price ? "minus" : ""}>{krw(balance - plan.price)}</dd></div>
      </dl>
      {balance < plan.price ? <div className="button-row"><Link className="button primary" href={`/wallet?amount=${Math.max(chargePolicy.min, plan.price - balance)}`}>부족한 {krw(plan.price - balance)} 충전하기</Link><button className="button soft" onClick={() => setConfirm("")}>닫기</button></div>
        : <div className="button-row"><button className="button primary" disabled={busy} onClick={async () => {
          if (await update({ action: "buyMembership", planId: plan.id }, { success: `${plan.name} 멤버십을 시작했어요.` })) setConfirm("");
        }}>{krw(plan.price)} 결제</button><button className="button soft" disabled={busy} onClick={() => setConfirm("")}>닫기</button></div>}
    </section>}
    <p className="small-note">결제일부터 30일간 유효해요. 표시 가격과 클릭 수는 기획안 기준입니다.</p>
  </>;
}

/* ---------------- 광고 신청 ---------------- */

function Apply({ workspace, initialOffer, update, busy }: { workspace: Workspace; initialOffer?: string; update: Update; busy: boolean }) {
  const [offerId, setOffer] = useState(initialOffer === "membership" || findOffer(initialOffer ?? "") ? initialOffer! : "live");
  const [platform, setPlatform] = useState(workspace.user?.platforms[0] ?? "");
  const [slotCount, setSlotCount] = useState(1);
  const key = useRef<string | null>(null);
  const router = useRouter();
  const offer = findOffer(offerId);
  const membership = workspace.membership;
  const slots = offerId === "membership";
  const balance = workspace.wallet?.balance ?? 0;
  const price = !slots && offer?.price ? offer.price : 0;
  const shortage = Math.max(0, price - balance);
  const quote = !slots && offer?.price === null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    key.current ??= crypto.randomUUID();
    if (await update({ ...values, notes: values.notes ?? "", action: "createCampaign", offerId, slots: slotCount, requestKey: key.current }, { success: "광고를 신청했어요. 검수 후 예약돼요." })) {
      router.push("/schedule");
    }
  }
  return <>
    <Heading title="광고 신청" description="홍보할 방송 정보와 광고를 고르면, 충전금에서 광고비가 예치돼요." />
    <ol className="flow-steps"><li className="on">신청 · 광고비 예치</li><li>검수 · 승인</li><li>매체 예약</li><li>집행 시 차감</li><li>성과 리포트</li></ol>
    <form className="form-columns" onSubmit={submit}>
      <div className="card form-card stack">
        <h2>방송 정보</h2>
        <label>방송 이름<input name="title" maxLength={100} required placeholder="예: 금요일 저녁 뷰티 특가" /></label>
        <label>방송 플랫폼<select name="platform" value={platform} onChange={(event) => setPlatform(event.target.value)} required>
          <option value="">플랫폼을 선택하세요</option>{platforms.map((item) => <option key={item}>{item}</option>)}
        </select></label>
        {platform === "기타" && <label>기타 플랫폼 이름<input name="otherPlatform" defaultValue={workspace.user?.otherPlatform} maxLength={100} required /></label>}
        <label>방송 또는 쇼핑 페이지 주소<input type="url" name="channelUrl" placeholder="https://" maxLength={2048} required /></label>
        <label>방송 시작 일시 <small>한국 시간</small><input type="datetime-local" name="startsAt" required /></label>
        <label>광고 요청 사항 <small>선택</small><textarea name="notes" maxLength={1000} placeholder="홍보할 상품, 할인 혜택, 희망 타깃 등을 알려주세요." /></label>
      </div>
      <div className="card form-card stack sticky-card">
        <h2>신청 내용</h2>
        <label>광고 상품<select value={offerId} onChange={(event) => setOffer(event.target.value)}>
          <optgroup label="개별 광고">{offers.map((item) => <option value={item.id} key={item.id}>{item.name} · {offerPrice(item)}</option>)}</optgroup>
          <optgroup label="방송 패키지">{packages.map((item) => <option value={item.id} key={item.id}>{item.name} · {offerPrice(item)}</option>)}</optgroup>
          <option value="membership">멤버십 슬롯 사용</option>
        </select></label>
        {slots && <label>사용할 슬롯<input type="number" min={1} max={membership?.remaining || 1} value={slotCount} onChange={(event) => setSlotCount(Number(event.target.value))} required /></label>}
        {slots ? <div className="summary-box"><span>예상 클릭 목표</span><strong>{number(slotCount * clickTargetPerSlot)}회</strong><span>사용 가능 슬롯 {membership?.remaining ?? 0}개 · 충전금 차감 없음</span></div>
          : quote ? <div className="summary-box"><span>견적 상품</span><strong>{offer && offerPrice(offer)}</strong><span>운영팀이 견적을 등록하면 &lsquo;내 광고&rsquo;에서 충전금으로 결제할 수 있어요.</span></div>
          : <dl className="receipt">
            <div><dt>광고비</dt><dd>{krw(price)}</dd></div>
            <div><dt>현재 충전금</dt><dd>{krw(balance)}</dd></div>
            <div className="total"><dt>예치 후 잔액</dt><dd className={shortage ? "minus" : ""}>{krw(balance - price)}</dd></div>
          </dl>}
        {slots && !membership?.remaining && <Link href="/membership" className="inline-link">사용할 수 있는 멤버십 슬롯 확인</Link>}
        {shortage > 0 && <Link className="button soft full" href={`/wallet?amount=${Math.max(chargePolicy.min, shortage)}`}><CreditCard size={17} aria-hidden />부족한 {krw(shortage)} 충전하기</Link>}
        <button className="button primary full" type="submit" disabled={busy || (slots && !membership?.remaining) || shortage > 0}>{busy ? "신청 중…" : price ? `${krw(price)} 예치하고 신청` : "광고 신청 제출"}</button>
        <p className="small-note">예치된 광고비는 광고 집행이 시작될 때 차감되고, 반려·취소되면 충전금으로 돌아와요.</p>
      </div>
    </form>
  </>;
}

/* ---------------- 내 광고 ---------------- */

function CampaignCard({ campaign, busy, update }: { campaign: Campaign; busy: boolean; update: Update }) {
  const [confirm, setConfirm] = useState(false);
  const metrics = [["clicks", "광고 클릭"], ["visits", "상품 방문"], ["orders", "구매 건수"], ["revenue", "구매 매출"]] as const;
  const show = (field: typeof metrics[number][0]) => {
    const value = campaign[field];
    return value === null ? "미등록" : field === "revenue" ? won(value) : number(value);
  };
  const cancellable = campaign.status === "requested" || campaign.status === "approved";
  const roas = campaign.revenue !== null && campaign.chargedAmount ? Math.round(campaign.revenue / campaign.chargedAmount * 100) : null;
  return <article className="card campaign-row">
    <div className="campaign-top"><div>
      <StatusBadge campaign={campaign} />
      <h2>{campaign.title}</h2><p>{campaign.platform} · {fullDate(campaign.startsAt)}</p>
    </div><div className="campaign-product"><strong>{campaign.offerName}</strong>
      <p>{campaign.slots ? `슬롯 ${campaign.slots}개` : campaign.price === null ? "견적 대기" : won(campaign.price)}</p></div></div>
    {campaign.adminMemo && <p className="memo">운영팀 메모 · {campaign.adminMemo}</p>}
    <details><summary>신청 및 성과 상세</summary>
      <div className="campaign-details">
        <a className="inline-link" href={campaign.channelUrl} target="_blank" rel="noreferrer">방송 또는 쇼핑 페이지 열기</a>
        {campaign.notes && <p>{campaign.notes}</p>}
        {campaign.clickTarget !== null && <p>광고 클릭 목표 {number(campaign.clickTarget)}회{roas !== null && ` · ROAS ${number(roas)}%`}</p>}
        <dl className="metrics">{metrics.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{show(field)}</dd></div>)}</dl>
      </div>
    </details>
    <div className="button-row">
      {campaign.status === "approved" && campaign.billing === "unpaid" && campaign.price !== null &&
        <button className="button primary compact" disabled={busy} onClick={() => update({ action: "payQuote", id: campaign.id }, { success: "견적 광고비를 예치했어요." })}>견적 {krw(campaign.price)} 충전금으로 결제</button>}
      {cancellable && <button className="button outline compact" disabled={busy} onClick={() => setConfirm(true)}>신청 취소</button>}
    </div>
    {confirm && <div className="summary-box" role="group" aria-label="신청 취소 확인"><strong>신청을 취소할까요?</strong>
      {campaign.billing === "held" && <span>예치한 광고비 {krw(campaign.chargedAmount)}이 충전금으로 돌아와요.</span>}
      <div className="button-row"><button className="button primary compact" disabled={busy} onClick={async () => {
        if (await update({ action: "changeStatus", id: campaign.id, status: "cancelled" satisfies Status }, { success: "신청을 취소했어요." })) setConfirm(false);
      }}>취소하기</button><button disabled={busy} className="button outline compact" onClick={() => setConfirm(false)}>돌아가기</button></div></div>}
  </article>;
}

function Schedule({ workspace, update, busy }: { workspace: Workspace; update: Update; busy: boolean }) {
  const [tab, setTab] = useState("전체");
  const filters = ["전체", "검수 대기", "승인", "예약 완료", "집행 중", "완료", "취소·반려"];
  const campaigns = workspace.campaigns.filter(({ status }) => tab === "전체" || (tab === "취소·반려" ? status === "cancelled" || status === "rejected" : statusLabel[status] === tab));
  return <>
    <Heading title="내 광고 · 성과" description="신청한 광고의 진행 상태, 광고비 처리, 성과를 확인하세요.">
      <Link href="/apply" className="button primary"><Plus size={18} aria-hidden />새 광고 신청</Link>
    </Heading>
    <div className="filters scroll-x">{filters.map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
    <div className="stack">{campaigns.length ? campaigns.map((campaign) => <CampaignCard key={campaign.id} campaign={campaign} busy={busy} update={update} />) :
      <Empty icon={CalendarDays} title={tab === "전체" ? "아직 신청한 광고가 없어요" : "이 상태의 광고가 없어요"}><Link className="button soft" href="/catalog">광고 상품 보기</Link></Empty>}</div>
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

function Profile({ workspace }: { workspace: Workspace }) {
  const user = workspace.user!;
  return <>
    <Heading title="내 정보" description="가입 정보와 방송 플랫폼을 확인하세요." />
    <section className="card panel stack">
      <dl className="receipt">
        <div><dt>셀러 이름</dt><dd>{user.name}</dd></div>
        <div><dt>이메일</dt><dd>{user.email}</dd></div>
        <div><dt>계정 유형</dt><dd>라이브셀러{user.demo ? " (테스트 계정)" : ""}</dd></div>
      </dl>
      <h2>방송 플랫폼</h2>
      <div className="filters">{user.platforms.map((platform) => <span key={platform}>{platform === "기타" ? user.otherPlatform : platform}</span>)}</div>
      <p className="small-note">플랫폼 수정, 비밀번호 변경, 사업자 정보(세금계산서) 등록은 다음 단계에서 추가될 예정이에요.</p>
    </section>
  </>;
}

/* ---------------- 셀러 센터 ---------------- */

const publicSections: Section[] = ["catalog", "calculator", "membership"];

export function SellerCenter({ section, initialOffer, amount }: { section: Section; initialOffer?: string; amount?: string }) {
  const { workspace, loading, busy, error, notice, update } = useWorkspace();
  const router = useRouter();
  const user = workspace.user;
  const groups = useMemo(() => sellerNav(workspace), [workspace]);
  const isSeller = user?.role === "seller";

  let content: React.ReactNode;
  if (loading) content = <p className="loading" role="status">불러오는 중…</p>;
  else if (user?.role === "admin") content = <Empty icon={ClipboardList} title="최고관리자 계정으로 로그인되어 있어요"><Link href="/admin" className="button primary">관리자 대시보드로 이동</Link></Empty>;
  else if (!isSeller && !publicSections.includes(section)) {
    const advertisedOffer = section === "apply" && initialOffer && (findOffer(initialOffer) || initialOffer === "membership");
    content = <SignInCard next={advertisedOffer ? `/apply?offer=${initialOffer}` : `/${section}`} />;
  }
  else content = <>
    {section === "dashboard" && <Dashboard workspace={workspace} />}
    {section === "wallet" && <WalletView workspace={workspace} update={update} busy={busy} requestedAmount={amount} />}
    {section === "catalog" && <Catalog />}
    {section === "membership" && <MembershipView workspace={workspace} update={update} busy={busy} />}
    {section === "apply" && <Apply key={initialOffer} workspace={workspace} initialOffer={initialOffer} update={update} busy={busy} />}
    {section === "schedule" && <Schedule workspace={workspace} update={update} busy={busy} />}
    {section === "calculator" && <Calculator />}
    {section === "profile" && <Profile workspace={workspace} />}
  </>;

  return <AppShell
    area="셀러 센터"
    current={`/${section}`}
    groups={groups}
    user={user && isSeller ? { name: user.name, email: user.email, roleLabel: "라이브셀러", demo: user.demo } : null}
    headerExtra={isSeller ? <Link href="/wallet" className="balance-chip"><WalletIcon size={16} aria-hidden />{krw(workspace.wallet?.balance ?? 0)}</Link> : null}
    busy={busy}
    onSignOut={async () => { await update({ action: "signOut" }, { quiet: true }); router.push("/"); }}
  >
    <Notices error={error} notice={notice} />
    {content}
  </AppShell>;
}
