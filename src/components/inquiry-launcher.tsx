"use client";

import Link from "next/link";
import { ArrowLeft, Check, Copy, LifeBuoy, MessageCircle, RefreshCw, Search, Send, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { serviceRequest } from "@/lib/service-client";
import { categoryLabels, inquiryStatus, type Inquiry, type InquiryInbox } from "@/lib/service-data";
import { seoulTime } from "@/lib/workspace";

const questions = [
  ["내 라이브 방송에 어떤 광고가 맞을까요?", "특가를 미리 알리려면 사전 홍보 광고, 방송 당일 방문을 유도하려면 방송 유입 광고를 살펴보세요. 여러 단계의 홍보를 준비한다면 방송 패키지도 비교할 수 있어요.", "/products", "광고 상품 비교"],
  ["광고비 충전과 환불은 어디에서 확인하나요?", "셀러 센터의 충전금 화면에서 광고비 잔액과 결제 내역을 확인하고, 해당 결제의 환불을 요청할 수 있어요.", "/wallet", "충전금 화면"],
  ["지금 쓰는 방송 채널로 광고를 신청할 수 있나요?", "가입할 때 이용 중인 플랫폼을 선택하고, 광고 신청 시 방송이나 상품 주소를 등록하세요. 목록에 없는 플랫폼은 ‘기타’에서 직접 입력할 수 있어요.", "/guide/platforms", "방송 플랫폼 보기"],
] as const;
const shortRef = (id: string) => `LB-${id.slice(0, 8).toUpperCase()}`;
const time = (date: string) => seoulTime(date, { month: "short", day: "numeric", hour: "numeric", minute: "numeric" });
type View = "home" | "new" | "inbox" | "thread";
const inquiryDialogId = "liveboost-inquiry";

export function InquiryLauncher() {
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const pendingReceipt = useRef("");
  const [view, setView] = useState<View>("home");
  const [inbox, setInbox] = useState<InquiryInbox | null>(null);
  const [ticket, setTicket] = useState<Inquiry | null>(null);
  const [receipt, setReceipt] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  function resetFeedback() { setError(""); setResult(""); }
  function go(next: View) {
    resetFeedback();
    setView(next);
  }

  const refreshInbox = useCallback(async () => {
    const data = await serviceRequest<InquiryInbox>(undefined, "inbox");
    setInbox(data);
    return data;
  }, []);

  useEffect(() => {
    if (dialog.current?.open) void refreshInbox().catch(() => {});
  }, [refreshInbox]);

  function open() {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    setInbox(null);
    setTicket(null);
    setReceipt("");
    pendingReceipt.current = "";
    go("home");
    panel.showModal();
    void refreshInbox().catch(() => {});
  }

  // 다른 화면의 상담 버튼(commandfor)으로 열어도 문의하기 버튼과 똑같이 준비하고, 이 기능이 없는 브라우저에서도 열리게 한다.
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    function openFromPage(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      if (!event.target.closest(`[commandfor="${inquiryDialogId}"][command="show-modal"]`)) return;
      event.preventDefault();
      openRef.current();
    }
    document.addEventListener("click", openFromPage);
    return () => document.removeEventListener("click", openFromPage);
  }, []);

  async function run(task: () => Promise<void>) {
    resetFeedback();
    setBusy(true);
    try { await task(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "잠시 후 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }

  function openInbox() {
    go("inbox");
    void run(() => refreshInbox().then(() => {}));
  }

  function showThread(item: Inquiry, code = "") {
    setTicket(item);
    setReceipt(code);
    setCopied(false);
    go("thread");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    pendingReceipt.current ||= crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().slice(0, 8);
    const code = pendingReceipt.current;
    void run(async () => {
      const { guest, ...item } = await serviceRequest<Inquiry & { guest: boolean }>({ ...Object.fromEntries(form), action: "open", code, consent: form.get("consent") === "on" });
      showThread(item, guest ? code : "");
      pendingReceipt.current = "";
      setResult("문의가 접수됐어요.");
    });
  }

  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    void run(async () => showThread(await serviceRequest<Inquiry>({ action: "read", code }), code));
  }

  function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form).get("body");
    void run(async () => {
      setTicket(await serviceRequest<Inquiry>({ action: "followup", id: ticket?.id, code: receipt, body }));
      form.reset();
      setResult("추가 내용을 남겼어요.");
    });
  }

  return <>
    <button type="button" className="inquiry-launcher" ref={launcher} aria-label="문의하기" aria-haspopup="dialog" aria-controls={inquiryDialogId}
      {...{ commandfor: inquiryDialogId, command: "show-modal" }} onClick={(event) => { event.preventDefault(); open(); }}>
      <MessageCircle size={21} aria-hidden /><span>문의하기</span>
    </button>
    <dialog className="inquiry-dialog" id={inquiryDialogId} ref={dialog} suppressHydrationWarning aria-labelledby="inquiry-heading"
      onClose={() => launcher.current?.focus({ preventScroll: true })} onCancel={(event) => { if (busy) event.preventDefault(); }} onClick={(event) => {
      if (!busy && event.target === dialog.current) dialog.current?.close();
    }}>
      <section className="inquiry-dialog-panel">
        <header className="inquiry-header">
          {view !== "home" && <button className="icon-button" type="button" aria-label="문의 홈" disabled={busy} onClick={() => {
            if (view === "thread") openInbox();
            else go("home");
          }}><ArrowLeft size={20} aria-hidden /></button>}
          <div><span>라이브부스트 고객지원</span><h2 id="inquiry-heading">{view === "new" ? "새 문의" : view === "inbox" ? "내 문의 · 접수 조회" : view === "thread" ? "문의 내역" : "방송 광고가 궁금하신가요?"}</h2></div>
          <button className="icon-button" disabled={busy} type="button" aria-label="문의 닫기" {...{ commandfor: inquiryDialogId, command: "close" }}
            onClick={(event) => { event.preventDefault(); dialog.current?.close(); }}><X size={20} aria-hidden /></button>
        </header>
        <div className="inquiry-content">
          {error && <p className="form-error" role="alert">{error}</p>}
          {result && <p className="form-success" role="status">{result}</p>}
          {view === "home" && <>
            <div className="inquiry-shortcuts">
              <button type="button" className="inquiry-shortcut" onClick={() => go("new")}><LifeBuoy size={24} aria-hidden /><strong>새 문의 남기기</strong><span>광고, 결제, 계정 이용 문의</span></button>
              <button type="button" className="inquiry-shortcut" onClick={openInbox}><Search size={24} aria-hidden /><strong>답변 확인하기</strong><span>내 문의나 접수 코드 조회</span></button>
            </div>
            <section className="inquiry-faq" aria-label="자주 묻는 질문">
              <h3>자주 묻는 질문</h3>
              {questions.map(([question, answer, href, label]) => <details key={href}><summary>{question}</summary><p>{answer}</p><Link className="inline-link" href={href} onClick={() => dialog.current?.close()}>{label}</Link></details>)}
            </section>
          </>}
          {view === "new" && <form className="stack" onSubmit={submit}>
            <div className="field-pair">
              <label>이름<input name="name" autoComplete="name" defaultValue={inbox?.user?.name} maxLength={80} required /></label>
              <label>이메일<input name="email" type="email" autoComplete="email" defaultValue={inbox?.user?.email} maxLength={254} required /></label>
            </div>
            <label>문의 유형<select name="category" defaultValue="" required><option value="" disabled>문의 유형을 선택하세요</option>{Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label>제목<input name="title" maxLength={120} placeholder="무엇이 궁금한지 알려주세요" required /></label>
            <label>내용<textarea name="body" rows={5} maxLength={4000} placeholder="관련 방송명이나 오류가 발생한 화면을 알려주면 확인에 도움이 돼요." required /></label>
            <label className="inquiry-consent"><input type="checkbox" name="consent" required /><span>이름과 이메일, 문의 내용을 접수 및 답변 확인에 이용하는 데 동의해요. 비밀번호나 카드번호는 입력하지 마세요.</span></label>
            <button className="button primary full" disabled={busy}><Send size={17} aria-hidden />{busy ? "접수 중…" : "문의 접수하기"}</button>
          </form>}
          {view === "inbox" && <>
            {inbox?.user && <section className="inquiry-inbox">
              <h3>내 계정의 문의</h3>
              {inbox.tickets.length ? inbox.tickets.map((item) => <button className="inquiry-ticket" type="button" disabled={busy} key={item.id} onClick={() => void run(async () => showThread(await serviceRequest<Inquiry>({ action: "read", id: item.id })))}>
                <span><strong>{item.title}</strong><small>{categoryLabels[item.category]} · {time(item.updatedAt)}</small></span><span className={`inquiry-status ${item.status}`}>{inquiryStatus[item.status]}</span>
              </button>) : <p className="subtle">등록된 문의가 없어요.</p>}
            </section>}
            <form className="stack inquiry-lookup" onSubmit={lookup}>
              <h3>비회원 문의 조회</h3>
              <p className="subtle">접수할 때 받은 코드를 입력하면 답변과 진행 상태를 볼 수 있어요.</p>
              <label>접수 코드<input name="code" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={64} required /></label>
              <button className="button soft" disabled={busy}><Search size={17} aria-hidden />조회하기</button>
            </form>
          </>}
          {view === "thread" && ticket && <>
            <div className="inquiry-thread-title">
              <span className={`inquiry-status ${ticket.status}`}>{inquiryStatus[ticket.status]}</span>
              <h3>{ticket.title}</h3><p className="subtle">{shortRef(ticket.id)} · {categoryLabels[ticket.category]} · {time(ticket.createdAt)} 접수</p>
            </div>
            {receipt && <section className="inquiry-receipt">
              <div><h4>비회원 접수 코드</h4><p>이 코드로 다시 조회할 수 있어요. 다른 사람과 공유하지 마세요.</p><code>{receipt}</code></div>
              <button type="button" className="button soft compact" onClick={() => void navigator.clipboard.writeText(receipt).then(() => setCopied(true)).catch(() => setError("코드를 선택해서 직접 복사해 주세요."))}>{copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}{copied ? "복사됨" : "코드 복사"}</button>
            </section>}
            <ol className="inquiry-messages">{ticket.messages.map((message) => <li key={message.number} className={message.author}>
              <div><strong>{message.author === "support" ? "라이브부스트 고객지원" : "내가 남긴 문의"}</strong><time>{time(message.createdAt)}</time></div><p>{message.body}</p>
            </li>)}</ol>
            <form className="stack" onSubmit={reply}>
              <label>추가 문의<textarea name="body" rows={3} maxLength={4000} required /></label>
              <button className="button primary" disabled={busy}>추가 내용 보내기</button>
            </form>
            <button type="button" className="button outline compact" disabled={busy} onClick={() => void run(async () => {
              setTicket(await serviceRequest<Inquiry>({ action: "read", id: ticket.id, code: receipt }));
              setResult("문의 내역을 새로 확인했어요.");
            })}><RefreshCw size={15} aria-hidden />답변 새로고침</button>
          </>}
        </div>
      </section>
    </dialog>
  </>;
}
