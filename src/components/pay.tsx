"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CreditCard, Landmark, Loader2, XCircle } from "lucide-react";
import { paymentMethodLabel, type PaymentMethod } from "@/lib/payments/gateway";
import { Brand } from "./brand";
import { krw, workspaceAction } from "./ui";

type Info = { orderId: string; orderName: string; amount: number; method: PaymentMethod; customerName: string; status: string };

/** 모의 PG 결제창. 실제 PG를 연결하면 이 화면 대신 PG사의 결제창이 열린다. */
export function MockCheckout({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/mock-pg?token=${encodeURIComponent(token)}`).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setInfo(body);
    }).catch((failure) => setError(failure.message || "결제창을 열 수 없어요."));
  }, [token]);

  async function decide(decision: "approve" | "fail" | "cancel") {
    setBusy(true);
    const response = await fetch("/api/mock-pg", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, decision }) });
    const body = await response.json();
    if (!response.ok) { setError(body.error); setBusy(false); return; }
    window.location.replace(body.redirect);
  }

  return <div className="pay-screen">
    <div className="pay-window">
      <div className="pay-ribbon">TEST · 모의 결제창 · 실제 결제되지 않아요</div>
      <div className="pay-head"><span className="pay-logo">MockPG</span><span>방송 광고비 충전</span></div>
      {error ? <div className="pay-body stack"><p className="form-error">{error}</p><Link className="button soft full" href="/wallet">충전 화면으로</Link></div>
        : !info ? <div className="pay-body center"><Loader2 className="spin" aria-hidden />불러오는 중…</div>
        : <div className="pay-body stack">
          <dl className="receipt">
            <div><dt>상점</dt><dd>라이브부스트</dd></div>
            <div><dt>상품</dt><dd>{info.orderName}</dd></div>
            <div><dt>주문번호</dt><dd className="mono">{info.orderId}</dd></div>
            <div><dt>결제 수단</dt><dd>{paymentMethodLabel[info.method]}</dd></div>
            <div className="total"><dt>결제 금액</dt><dd>{krw(info.amount)}</dd></div>
          </dl>
          {info.status !== "pending" ? <p className="form-error">이미 처리된 결제창이에요.</p> : <>
            <button className="button primary full" disabled={busy} onClick={() => decide("approve")}>
              {info.method === "virtual_account" ? <><Landmark size={18} aria-hidden />가상계좌 발급받기</> : <><CreditCard size={18} aria-hidden />{krw(info.amount)} 결제 승인</>}
            </button>
            <div className="field-pair">
              <button className="button outline" disabled={busy} onClick={() => decide("fail")}>승인 거절</button>
              <button className="button outline" disabled={busy} onClick={() => decide("cancel")}>결제 취소</button>
            </div>
          </>}
        </div>}
    </div>
  </div>;
}

export function PayResult({ kind, params }: { kind: "success" | "fail"; params: Record<string, string> }) {
  const [state, setState] = useState<{ status: "loading" | "paid" | "waiting_deposit" | "failed"; message?: string }>({ status: kind === "success" ? "loading" : "failed", message: params.message });
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (kind === "fail") {
      void workspaceAction({ action: "failCharge", orderId: params.orderId ?? "", code: params.code ?? "", message: params.message ?? "" }).catch(() => null);
      return;
    }
    workspaceAction({ action: "confirmCharge", orderId: params.orderId, paymentKey: params.paymentKey, amount: Number(params.amount) })
      .then((result) => setState({ status: (result.result?.chargeStatus as "paid" | "waiting_deposit") ?? "paid" }))
      .catch((failure) => setState({ status: "failed", message: failure.message }));
  }, [kind, params]);

  const amount = Number(params.amount);
  return <div className="pay-screen light">
    <div className="pay-window result">
      <div className="pay-brand"><Brand /></div>
      {state.status === "loading" && <div className="pay-body center"><Loader2 className="spin" size={36} aria-hidden /><h1>광고비 충전 결제를 확인 중이에요</h1><p className="subtle">창을 닫지 말고 잠시만 기다려 주세요.</p></div>}
      {state.status === "paid" && <div className="pay-body center"><CheckCircle2 size={44} className="ok" aria-hidden /><h1>{krw(amount)} 충전 완료</h1><p className="subtle">충전한 예산으로 이번 라이브 방송의 광고를 신청할 수 있어요.</p>
        <div className="button-row center"><Link className="button primary" href="/apply">광고 신청하기</Link><Link className="button soft" href="/wallet">충전금 확인</Link></div></div>}
      {state.status === "waiting_deposit" && <div className="pay-body center"><Landmark size={44} className="ok" aria-hidden /><h1>가상계좌가 발급되었어요</h1><p className="subtle">결제 내역에서 계좌번호를 확인하세요. 입금이 확인되면 방송 광고에 쓸 충전금이 자동으로 적립돼요.</p>
        <div className="button-row center"><Link className="button primary" href="/wallet#history">결제 내역 보기</Link></div></div>}
      {state.status === "failed" && <div className="pay-body center"><XCircle size={44} className="bad" aria-hidden /><h1>광고비 충전 결제가 완료되지 않았어요</h1><p className="subtle">{state.message || "충전금 화면에서 결제를 다시 시도해 주세요."}</p>
        <div className="button-row center"><Link className="button primary" href="/wallet">다시 충전하기</Link><Link className="button soft" href="/dashboard">대시보드</Link></div></div>}
    </div>
  </div>;
}
