"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Building2, Search } from "lucide-react";
import { offers, packages } from "@/lib/catalog";
import { agencyCommission, billingLabel, ledgerLabel, ledgerSign, paymentStatusLabel, statusLabel, type AccountActivity, type AgencySummary, type SellerSummary } from "@/lib/workspace";
import { Avatar } from "./avatar";
import { CampaignHistory } from "./campaign-details";
import { Empty, fullDate, Heading, krw, type Update } from "./ui";

export function MemberTabs({ agency }: { agency: boolean }) {
  return <nav className="segmented member-tabs" aria-label="회원 관리">
    <Link className={agency ? "button outline compact" : "button primary compact"} href="/admin/sellers" aria-current={agency ? undefined : "page"}>셀러 관리</Link>
    <Link className={agency ? "button primary compact" : "button outline compact"} href="/admin/agencies" aria-current={agency ? "page" : undefined}>에이전시 관리</Link>
  </nav>;
}

export function Agencies({ agencies }: { agencies: AgencySummary[] }) {
  const [query, setQuery] = useState("");
  const [access, setAccess] = useState("all");
  const visible = agencies.filter(({ name, email, code, suspendedAt }) =>
    (access === "all" || (access === "limited") === Boolean(suspendedAt)) && `${name} ${email} ${code}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Heading title="에이전시 관리" description="에이전시가 지원하는 셀러와 방송 광고 집행 현황을 확인하고 충전금과 수수료를 관리하세요." />
    <MemberTabs agency />
    <div className="toolbar"><label className="inline-select">계정 상태<select value={access} onChange={(event) => setAccess(event.target.value)}>
        <option value="all">전체 {agencies.length}개</option><option value="active">이용 중</option><option value="limited">이용 제한</option>
      </select></label>
      <label className="search-box"><Search size={17} aria-hidden /><span className="sr-only">에이전시 검색</span><input type="search" placeholder="이름·이메일·코드 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    </div>
    <div className="cards-grid member-cards">{visible.map((agency) => <article key={agency.id} className="card panel stack">
      <div className="member-title"><Avatar id={agency.avatar} /><div><h2>{agency.name}</h2><p>{agency.email}</p>{agency.suspendedAt && <span className="status rejected">이용 제한</span>}</div></div>
      <dl className="receipt">
        <div><dt>초대 코드</dt><dd>{agency.code}</dd></div>
        <div><dt>소속 셀러</dt><dd>{agency.sellers}명</dd></div>
        <div><dt>진행 중 광고</dt><dd>{agency.activeCampaigns}건</dd></div>
        <div><dt>충전금 · 예치</dt><dd>{krw(agency.balance)} · {krw(agency.held)}</dd></div>
        <div><dt>집행 기준 수수료</dt><dd>{krw(agency.grossCommission)}</dd></div>
      </dl>
      <Link className="button soft" href={`/admin/agencies/${agency.id}`}>에이전시 상세 보기</Link>
    </article>)}</div>
    {!visible.length && <Empty icon={Building2} title="조건에 맞는 에이전시가 없어요" />}
  </>;
}

/** 셀러와 에이전시의 이용 제한·재개. 사유와 처리 기록을 남긴다. */
export function AccountAccess({ member, busy, update, onClose }: { member: SellerSummary | AgencySummary; busy: boolean; update: Update; onClose?: () => void }) {
  const name = "code" in member ? "에이전시" : "셀러";
  const suspended = Boolean(member.suspendedAt);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = new FormData(form).get("reason");
    if (await update({ action: "setSellerAccess", sellerId: member.id, status: suspended ? "restored" : "suspended", reason },
      { success: `${name} 계정의 이용을 ${suspended ? "재개" : "제한"}했어요.` })) { form.reset(); onClose?.(); }
  }
  return <div className="stack">
    <form className="stack" onSubmit={save}>
      <strong>{suspended ? "계정 이용 재개" : "계정 이용 제한"}</strong>
      {!suspended && <p className="subtle">{name}의 로그인 세션이 종료돼요. 이미 접수된 광고와 충전금은 운영 화면에서 계속 관리할 수 있어요.
        {name === "에이전시" && " 소속 셀러는 로그인할 수 있지만, 이용을 재개할 때까지 새 광고 신청과 셀러 초대가 멈춰요."}</p>}
      <label>처리 사유 <small>관리자 전용</small><input name="reason" maxLength={300} required /></label>
      <div className="button-row">
        <button className="button primary compact" disabled={busy}>{suspended ? "이용 재개 적용" : "이용 제한 적용"}</button>
        {onClose && <button className="button outline compact" type="button" onClick={onClose}>닫기</button>}
      </div>
    </form>
    {member.accessHistory.length > 0 && <details><summary>계정 처리 기록</summary><ul className="timeline">{member.accessHistory.map((item) => <li key={item.id}>
      <time>{fullDate(item.createdAt)}</time><div><strong>{item.action === "suspended" ? "이용 제한" : "이용 재개"}</strong><span>{item.actor} · {item.reason}</span></div>
    </li>)}</ul></details>}
  </div>;
}

function SellerPrice({ seller, busy, update }: { seller: SellerSummary; busy: boolean; update: Update }) {
  const [offerId, setOffer] = useState(offers[0].id);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = new FormData(event.currentTarget).get("price");
    await update({ action: "saveSellerPrice", sellerId: seller.id, offerId, price: price === "" ? null : Number(price) }, { success: "셀러 판매가를 저장했어요." });
  }
  return <form className="card panel stack" onSubmit={save}>
    <h2>셀러별 판매가</h2>
    <p className="subtle">셀러별 단가는 공통 판매가보다 우선해요. 비워서 저장하면 공통 판매가를 적용해요.</p>
    <div className="field-pair">
      <label>광고 상품<select value={offerId} onChange={(event) => setOffer(event.target.value)}>
        {[...offers, ...packages].map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>개별 단가 (원)<input key={`${offerId}:${seller.prices[offerId] ?? ""}`} type="number" name="price" min={1} max={100000000} step={1} defaultValue={seller.prices[offerId] ?? ""} placeholder="공통 판매가 적용" /></label>
    </div>
    <button className="button primary" disabled={busy}>셀러 판매가 저장</button>
    {Object.keys(seller.prices).length > 0 && <dl className="receipt">
      {[...offers, ...packages].filter(({ id }) => seller.prices[id] !== undefined).map(({ id, name }) => <div key={id}><dt>{name}</dt><dd>{krw(seller.prices[id])}</dd></div>)}
    </dl>}
  </form>;
}

export function AdminMember({ member, busy, update }: { member: SellerSummary | AgencySummary; busy: boolean; update: Update }) {
  const [activity, setActivity] = useState<AccountActivity | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const agency = "code" in member;
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/workspace?member=${encodeURIComponent(member.id)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("회원 활동을 불러올 수 없어요.");
        const data = await response.json();
        if (!controller.signal.aborted) { setActivity(data); setError(""); }
      }).catch(() => { if (!controller.signal.aborted) setError("회원 활동을 불러올 수 없어요."); });
    return () => controller.abort();
  }, [member.id, refresh]);

  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = Number(values.get("amount")) * (values.get("direction") === "debit" ? -1 : 1);
    if (await update({ action: "adjustWallet", sellerId: member.id, amount, memo: values.get("memo") }, { success: "회원 충전금을 조정했어요." })) {
      form.reset(); setRefresh((value) => value + 1);
    }
  }
  const activeStatuses = ["requested", "approved", "scheduled", "live"];
  return <>
    <Heading title={member.name} description={`${agency ? "에이전시" : "라이브셀러"} · ${member.email}`}>
      <Avatar id={member.avatar} size={46} />
      <Link className="button soft" href={agency ? "/admin/agencies" : "/admin/sellers"}>목록으로</Link>
    </Heading>
    <MemberTabs agency={agency} />
    <div className="member-detail-grid">
      <section className="card panel stack">
        <h2>회원 정보 · 충전금</h2>
        <dl className="receipt">
          <div><dt>계정 상태</dt><dd><span className={`status ${member.suspendedAt ? "rejected" : "approved"}`}>{member.suspendedAt ? "이용 제한" : "이용 중"}</span></dd></div>
          {agency ? <><div><dt>초대 코드</dt><dd>{member.code}</dd></div><div><dt>소속 셀러</dt><dd>{member.sellers}명</dd></div></>
            : <div><dt>소속</dt><dd>{member.agencyId ? <Link className="inline-link" href={`/admin/agencies/${member.agencyId}`}>{member.agencyName}</Link> : "직접 가입"}</dd></div>}
          <div><dt>사용 가능 충전금</dt><dd>{krw(activity?.wallet.balance ?? member.balance)}</dd></div>
          <div><dt>예치금</dt><dd>{krw(activity?.wallet.held ?? member.held)}</dd></div>
          <div><dt>누적 충전</dt><dd>{krw(activity?.wallet.totalCharged ?? member.charged)}</dd></div>
          <div><dt>누적 사용</dt><dd>{krw(activity?.wallet.totalSpent ?? member.spent)}</dd></div>
          {agency && <div><dt>집행 기준 수수료</dt><dd>{krw(member.grossCommission)}</dd></div>}
        </dl>
        {(agency || !member.agencyId) && <details><summary>충전금 지급 · 차감</summary>
          <form className="stack" onSubmit={adjust}>
            <div className="field-pair"><label>구분<select name="direction"><option value="credit">지급</option><option value="debit">차감</option></select></label>
              <label>금액<input name="amount" type="number" min={1} max={10000000} required /></label></div>
            <label>처리 사유<input name="memo" maxLength={200} required /></label>
            <button className="button primary compact" disabled={busy}>충전금 조정</button>
          </form>
        </details>}
        {!member.demo && <details><summary>계정 관리</summary><AccountAccess member={member} busy={busy} update={update} /></details>}
      </section>
      {!agency && <SellerPrice seller={member} busy={busy} update={update} />}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!activity && !error && <p className="loading" role="status">광고와 결제 내역을 불러오는 중…</p>}
    {activity && <>
      {[true, false].map((active) => {
        const campaigns = activity.campaigns.filter(({ status }) => activeStatuses.includes(status) === active);
        return <section className="stack" key={String(active)}>
          <h2>{active ? "진행 중인 광고" : "과거 광고 집행 이력"} · {campaigns.length}건</h2>
          <div className="cards-grid member-cards">{campaigns.map((item) => <article key={item.id} className="card panel stack">
            <div><span className={`status ${item.status}`}>{statusLabel[item.status]}</span> <span className={`status bill-${item.billing}`}>{billingLabel[item.billing]}</span></div>
            <h3>{item.title}</h3><p>{item.sellerName} · {item.offerName} · {item.quantity ?? 1}개</p>
            <dl className="receipt">
              <div><dt>방송 시작</dt><dd>{fullDate(item.startsAt)}</dd></div>
              <div><dt>셀러 판매가 합계</dt><dd>{item.price === null ? "견적 대기" : krw(item.price)}</dd></div>
              <div><dt>플랫폼 청구 합계</dt><dd>{krw(item.chargedAmount)}{item.agencyName && ` · ${item.agencyName}`}</dd></div>
              {item.unitCost !== null && item.unitCost !== undefined && <div><dt>매체 원가 합계</dt><dd>{krw(item.unitCost * (item.quantity ?? 1))}</dd></div>}
              {item.agencyName && item.price !== null && <div><dt>예상 수수료</dt><dd>{krw(agencyCommission(item))} · {item.price ? (agencyCommission(item) / item.price * 100).toFixed(2) : "0"}%</dd></div>}
              {item.revenue !== null && <div><dt>구매 매출</dt><dd>{krw(item.revenue)}</dd></div>}
            </dl>
            <details><summary>광고 처리 기록</summary><CampaignHistory campaign={item} admin /></details>
          </article>)}</div>
          {!campaigns.length && <p className="subtle">해당하는 광고가 없어요.</p>}
        </section>;
      })}
      <div className="member-detail-grid">
        <section className="card panel stack"><h2>충전 · 결제 내역</h2>
          <ul className="timeline">{activity.payments.map((payment) => <li key={payment.id}>
            <time>{fullDate(payment.requestedAt)}</time><div><strong>{payment.orderId}</strong><span>{paymentStatusLabel[payment.status]}{payment.refundedAmount > 0 && ` · 환불 ${krw(payment.refundedAmount)}`}</span></div><b>{krw(payment.amount)}</b>
          </li>)}</ul>{!activity.payments.length && <p className="subtle">결제 기록이 없어요.</p>}
        </section>
        <section className="card panel stack"><h2>충전금 사용 이력</h2>
          <ul className="timeline">{activity.ledger.map((entry) => <li key={entry.id}>
            <time>{fullDate(entry.createdAt)}</time><div><strong>{ledgerLabel[entry.type]}</strong><span>{entry.memo} · 잔액 {krw(entry.balanceAfter)}</span></div>
            <b>{ledgerSign[entry.type] === -1 ? "−" : ledgerSign[entry.type] === 1 ? "+" : ""}{krw(entry.amount)}</b>
          </li>)}</ul>{!activity.ledger.length && <p className="subtle">원장 기록이 없어요.</p>}
        </section>
      </div>
    </>}
  </>;
}
