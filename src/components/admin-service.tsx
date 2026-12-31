"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Building2, FileText, MessageCircle, Pin, Plus, RefreshCw, Search } from "lucide-react";
import { serviceRequest } from "@/lib/service-client";
import { businessFields, documentTitles, inquiryStatus, categoryLabels, type Business, type Inquiry, type InquiryStatus, type InquirySummary, type SiteSettings } from "@/lib/service-data";
import { Empty, Heading, fullDate } from "./ui";

type Saved = { error: string; message: string };
const initialFeedback = { error: "", message: "" };
const errorText = (error: unknown) => error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.";

function Feedback({ feedback }: { feedback: Saved }) {
  return <>{feedback.error && <p className="form-error" role="alert">{feedback.error}</p>}
    {feedback.message && <p className="form-success" role="status">{feedback.message}</p>}</>;
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter ?? undefined));
}

export function WebsiteSettings() {
  const [data, setData] = useState<SiteSettings | null>(null);
  const [tab, setTab] = useState<"business" | "documents" | "notices">("business");
  const [editingId, setEditingId] = useState("");
  const [feedback, setFeedback] = useState<Saved>(initialFeedback);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    void serviceRequest<SiteSettings>(undefined, "settings").then((value) => {
      if (mounted) setData(value);
    }).catch((failure) => { if (mounted) setFeedback({ error: errorText(failure), message: "" }); });
    return () => { mounted = false; };
  }, []);

  async function save(input: Record<string, unknown>, message: string) {
    setFeedback(initialFeedback);
    setBusy(true);
    try {
      setData(await serviceRequest<SiteSettings>(input));
      setFeedback({ message, error: "" });
      window.dispatchEvent(new Event("liveboost:site-changed"));
      return true;
    } catch (failure) {
      setFeedback({ error: errorText(failure), message: "" });
      return false;
    } finally { setBusy(false); }
  }

  const editing = data?.notices.find((item) => item.id === editingId);
  return <>
    <Heading title="사이트 정보 관리" description="라이브셀러가 광고 서비스를 이용할 때 참고할 사업자 정보, 약관과 공지를 관리하세요." />
    <div className="segmented" aria-label="사이트 관리 메뉴">
      {([["business","사업자 정보"],["documents","약관 · 개인정보"],["notices","공지사항"]] as const).map(([key,label]) =>
        <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setFeedback(initialFeedback); }}>{label}</button>)}
    </div>
    <Feedback feedback={feedback} />
    {!data && !feedback.error && <p role="status">불러오는 중…</p>}
    {data && tab === "business" && <form className="card panel stack service-settings-form" onSubmit={(event) => void save({ ...formValues(event), action: "business" }, "사업자 정보를 저장했어요.")}>
      <div className="panel-head"><h2><Building2 size={20} aria-hidden />하단 사업자 정보</h2><Link href="/information/business" className="inline-link">공개 페이지 보기</Link></div>
      <p className="subtle">입력한 값은 공개 페이지에 표시됩니다. 비워 둔 항목은 숨겨요.</p>
      <div className="field-pair">
        {(Object.keys(businessFields) as (keyof Business)[]).map((key) => <label key={key}>{businessFields[key]}
          <input name={key} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} maxLength={key === "address" || key === "email" ? 254 : 100} defaultValue={data.business[key]} />
        </label>)}
      </div>
      <div className="button-row"><button className="button primary" disabled={busy}>사업자 정보 저장</button></div>
    </form>}
    {data && tab === "documents" && <div className="stack">
      {data.documents.map((doc) => <form key={`${doc.kind}-${doc.updatedAt}`} className="card panel stack service-settings-form" onSubmit={(event) => {
        const values = formValues(event);
        void save({ ...values, action: "document", kind: doc.kind, mode: values.mode ?? "draft" }, values.mode === "publish" ? "문서를 게시했어요." : "초안을 저장했어요.");
      }}>
        <div className="panel-head"><h2><FileText size={20} aria-hidden />{documentTitles[doc.kind]}</h2><Link href={`/information/${doc.kind}`} className="inline-link">공개 페이지 보기</Link></div>
        <p className="subtle">{doc.publishedAt ? `현재 공개 중 · ${fullDate(doc.publishedAt)} 게시` : "현재 비공개"}. 초안을 저장해도 공개본은 유지돼요.</p>
        <label>문서 내용<textarea name="body" rows={10} maxLength={20000} defaultValue={doc.draft} placeholder="운영에 적용할 내용을 입력하세요." /></label>
        <div className="button-row">
          <button className="button soft" name="mode" value="draft" disabled={busy}>초안 저장</button>
          <button className="button primary" name="mode" value="publish" disabled={busy}>공개 게시</button>
          {doc.publishedAt && <button type="button" className="button outline" disabled={busy} onClick={() => void save({ action: "document", kind: doc.kind, mode: "hide" }, "공개 문서를 숨겼어요.")}>공개 숨기기</button>}
        </div>
      </form>)}
    </div>}
    {data && tab === "notices" && <div className="service-admin-grid">
      <section className="card panel">
        <div className="panel-head"><h2>공지 목록</h2><button type="button" className="button soft compact" onClick={() => { setEditingId(""); setFeedback(initialFeedback); }}><Plus size={16} aria-hidden />새 공지</button></div>
        {data.notices.length ? data.notices.map((item) => <button type="button" className="inquiry-ticket" aria-pressed={editingId === item.id} key={item.id} onClick={() => { setEditingId(item.id); setFeedback(initialFeedback); }}>
          <span><strong>{item.pinned === 1 && <Pin size={14} aria-label="상단 고정" />}{item.title}</strong><small>{fullDate(item.updatedAt)}</small></span><span className={`inquiry-status ${item.publishedAt ? "answered" : "closed"}`}>{item.publishedAt ? "게시 중" : "비공개"}</span>
        </button>) : <p className="subtle">아직 작성한 공지가 없어요.</p>}
      </section>
      <form key={editing ? `${editing.id}-${editing.updatedAt}` : "new"} className="card panel stack" onSubmit={async (event) => {
        const form = event.currentTarget;
        const values = formValues(event);
        const mode = values.mode ?? (editing?.publishedAt ? "publish" : "draft");
        if (await save({ ...values, pinned: values.pinned === "on", mode, id: editing?.id, action: "notice" }, mode === "publish" ? "공지를 게시했어요." : "비공개 공지를 저장했어요.") && !editing) form.reset();
      }}>
        <div className="panel-head"><h2>{editing ? "공지 수정" : "새 공지 작성"}</h2><Link href="/information/notices" className="inline-link">공개 공지 보기</Link></div>
        <label>공지 제목<input name="title" maxLength={120} required defaultValue={editing?.title} /></label>
        <label>공지 내용<textarea name="body" rows={8} maxLength={12000} required defaultValue={editing?.body} /></label>
        <label className="inquiry-consent"><input type="checkbox" name="pinned" defaultChecked={editing?.pinned === 1} />게시 시 목록 상단에 고정</label>
        <div className="button-row">
          {!editing?.publishedAt && <button className="button soft" name="mode" value="draft" disabled={busy}>비공개 저장</button>}
          <button className="button primary" name="mode" value="publish" disabled={busy}>{editing?.publishedAt ? "수정 게시" : "공지 게시"}</button>
          {editing?.publishedAt && <button type="button" className="button outline" disabled={busy} onClick={() => void save({ action: "notice", mode: "hide", id: editing.id }, "공지를 숨겼어요.")}>게시 숨기기</button>}
        </div>
      </form>
    </div>}
  </>;
}

export function InquiryAdmin({ onChanged }: { onChanged: () => void }) {
  const [tickets, setTickets] = useState<InquirySummary[] | null>(null);
  const [ticket, setTicket] = useState<Inquiry | null>(null);
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState<Saved>(initialFeedback);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"reply" | "note">("reply");

  useEffect(() => {
    let mounted = true;
    void serviceRequest<{ tickets: InquirySummary[] }>(undefined, "inquiries").then((data) => {
      if (mounted) setTickets(data.tickets);
    }).catch((failure) => { if (mounted) setFeedback({ error: errorText(failure), message: "" }); });
    return () => { mounted = false; };
  }, []);

  async function request(input: Record<string, unknown>, message = "") {
    setBusy(true);
    setFeedback(initialFeedback);
    try {
      const item = await serviceRequest<Inquiry>(input);
      setTicket(item);
      if (input.action !== "adminRead") {
        setTickets((list) => list?.map((row) => row.id === item.id ? { ...row, status: item.status, updatedAt: item.updatedAt } : row) ?? null);
        onChanged();
      }
      setFeedback({ message, error: "" });
      return true;
    } catch (failure) {
      setFeedback({ error: errorText(failure), message: "" });
      return false;
    } finally { setBusy(false); }
  }

  const text = query.trim().toLowerCase();
  const visible = tickets?.filter((row) => (status === "all" || row.status === status) &&
    (category === "all" || row.category === category) &&
    [row.title, row.name, row.email, row.id, `lb-${row.id.slice(0,8)}`].some((value) => value?.toLowerCase().includes(text)));
  return <>
    <Heading title="문의 관리" description="셀러와 비회원이 남긴 광고 신청, 집행, 결제 문의를 확인하고 답변하세요. 운영팀에 공유할 내용은 내부 메모로 남길 수 있어요.">
      <button type="button" className="button soft" disabled={busy} onClick={async () => {
        setBusy(true);
        setFeedback(initialFeedback);
        try {
          setTickets((await serviceRequest<{ tickets: InquirySummary[] }>(undefined, "inquiries")).tickets);
          if (ticket) setTicket(await serviceRequest<Inquiry>({ action: "adminRead", id: ticket.id }));
        } catch (failure) {
          setFeedback({ error: errorText(failure), message: "" });
        } finally { setBusy(false); }
      }}><RefreshCw size={17} aria-hidden />목록 새로고침</button>
    </Heading>
    <Feedback feedback={feedback} />
    <div className="service-admin-grid">
      <section className="card panel stack">
        <div className="panel-head"><h2>접수함</h2><span className="subtle">미처리 {tickets?.filter(({ status }) => status === "new" || status === "working").length ?? 0}건</span></div>
        <label className="search-box"><Search size={17} aria-hidden /><span className="sr-only">문의 검색</span><input type="search" placeholder="제목, 이름, 이메일, 문의번호" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="field-pair">
          <label>처리 상태<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">전체 상태</option>{Object.entries(inquiryStatus).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>문의 유형<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">전체 유형</option>{Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        </div>
        <div className="admin-ticket-list">
          {visible?.length ? visible.map((row) => <button type="button" className="inquiry-ticket" key={row.id} disabled={busy} aria-pressed={ticket?.id === row.id} onClick={() => {
            setMode("reply");
            void request({ action: "adminRead", id: row.id });
          }}>
            <span><strong>{row.title}</strong><small>{row.name} · {categoryLabels[row.category]} · {fullDate(row.updatedAt)}</small></span>
            <span className={`inquiry-status ${row.status}`}>{inquiryStatus[row.status]}</span>
          </button>) : <p className="subtle">{tickets ? "조건에 맞는 문의가 없어요." : "문의 내역을 불러오는 중…"}</p>}
        </div>
      </section>
      {ticket ? <section key={ticket.id} className="card panel stack admin-thread">
        <div className="inquiry-thread-title"><span className={`inquiry-status ${ticket.status}`}>{inquiryStatus[ticket.status]}</span>
          <h2>{ticket.title}</h2><p className="subtle">LB-{ticket.id.slice(0,8).toUpperCase()} · {categoryLabels[ticket.category]} · {fullDate(ticket.createdAt)}</p>
          <p className="subtle">{ticket.name} · {ticket.email}</p></div>
        <form key={ticket.status} className="admin-status-form" onSubmit={(event) => {
          const values = formValues(event);
          void request({ action: "adminStatus", id: ticket.id, status: values.status as InquiryStatus }, "처리 상태를 변경했어요.");
        }}>
          <label>상태 변경<select name="status" defaultValue={ticket.status}>{Object.entries(inquiryStatus).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <button className="button soft" disabled={busy}>상태 저장</button>
        </form>
        <ol className="inquiry-messages">{ticket.messages.map((message) => <li key={message.number} className={message.author}>
          <div><strong>{message.author === "note" ? "내부 메모" : message.author === "support" ? "고객지원 답변" : "문의자"}</strong><time>{fullDate(message.createdAt)}</time></div><p>{message.body}</p>
        </li>)}</ol>
        <div className="segmented" aria-label="메시지 방식"><button type="button" aria-pressed={mode === "reply"} onClick={() => setMode("reply")}>고객에게 답변</button><button type="button" aria-pressed={mode === "note"} onClick={() => setMode("note")}>내부 메모</button></div>
        <form key={mode} className="stack" onSubmit={async (event) => {
          const form = event.currentTarget;
          const values = formValues(event);
          if (await request({ action: "adminReply", id: ticket.id, mode, body: values.body }, mode === "note" ? "내부 메모를 저장했어요." : "고객 답변을 등록했어요.")) form.reset();
        }}>
          <label>{mode === "note" ? "내부 메모 내용" : "답변 내용"}<textarea name="body" rows={4} maxLength={4000} required /></label>
          <p className="subtle">{mode === "note" ? "관리자만 볼 수 있어요." : "문의자가 접수 코드 또는 계정으로 답변을 확인할 수 있어요."}</p>
          <button className="button primary" disabled={busy}>{mode === "note" ? "메모 저장" : "답변 등록"}</button>
        </form>
      </section> : <Empty icon={MessageCircle} title="문의 내역을 선택하세요" />}
    </div>
  </>;
}
