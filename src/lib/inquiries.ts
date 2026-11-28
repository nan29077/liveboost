import { createHash, randomUUID } from "node:crypto";
import { db, nowIso, transaction } from "./db";
import { field, validEmail } from "./site-content";
import { categoryLabels, inquiryStatus, type Inquiry, type InquiryCategory, type InquiryInbox, type InquiryMessage, type InquiryStatus, type InquirySummary } from "./service-data";
import { WorkspaceError, type Account } from "./store";

type TicketRow = InquirySummary & { ownerId: string | null; name: string; email: string };
type Input = Record<string, unknown>;
const ticketFields = "id,ownerId,name,email,category,title,status,createdAt,updatedAt";
const quarterHour = () => new Date(Date.now() - 15 * 60000).toISOString();

function codeHash(input: Input) {
  const code = field(input, "code", 64, true);
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(code)) throw new WorkspaceError("접수 코드를 확인해 주세요.");
  return createHash("sha256").update(code).digest("hex");
}

function summary(row: TicketRow, admin = false): InquirySummary {
  const { ownerId: _ownerId, name, email, ...publicRow } = row;
  return admin ? { ...publicRow, name, email } : publicRow;
}

function detail(row: TicketRow, admin = false): Inquiry {
  const messages = db().prepare(`SELECT number,author,body,createdAt FROM service_messages WHERE ticketId=? ${admin ? "" : "AND author <> 'note'"} ORDER BY number`)
    .all(row.id) as InquiryMessage[];
  return { ...summary(row, admin), messages };
}

export function inquiryInbox(account: Account | null): InquiryInbox {
  const user = account && account.role !== "admin" ? { name: account.name, email: account.email } : null;
  if (!user || !account) return { user, tickets: [] };
  const rows = db().prepare(`SELECT ${ticketFields} FROM service_tickets WHERE ownerId=? ORDER BY updatedAt DESC LIMIT 100`).all(account.id) as TicketRow[];
  return { user, tickets: rows.map((row) => summary(row)) };
}

export function adminInquiries() {
  const rows = db().prepare(`SELECT ${ticketFields} FROM service_tickets ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'working' THEN 1 ELSE 2 END, updatedAt DESC LIMIT 300`).all() as TicketRow[];
  const pending = Number(db().prepare("SELECT COUNT(*) AS total FROM service_tickets WHERE status IN ('new','working')").get()?.total ?? 0);
  return { tickets: rows.map((row) => summary(row, true)), pending };
}

function findInquiry(input: Input, account: Account | null, admin = false) {
  const select = `SELECT ${ticketFields} FROM service_tickets`;
  let row: TicketRow | undefined;
  if (!admin && typeof input.code === "string" && input.code.trim()) {
    row = db().prepare(`${select} WHERE ownerId IS NULL AND receiptHash=?`).get(codeHash(input)) as TicketRow | undefined;
  } else {
    const id = field(input, "id", 64, true);
    if (admin) row = db().prepare(`${select} WHERE id=?`).get(id) as TicketRow | undefined;
    else if (account && account.role !== "admin") row = db().prepare(`${select} WHERE id=? AND ownerId=?`).get(id, account.id) as TicketRow | undefined;
  }
  if (!row) throw new WorkspaceError("문의를 찾을 수 없어요. 접수 코드나 로그인 계정을 확인해 주세요.", 404);
  return row;
}

export function readInquiry(input: Input, account: Account | null, admin = false) {
  return detail(findInquiry(input, account, admin), admin);
}

export function openInquiry(input: Input, account: Account | null) {
  const ownerId = account && account.role !== "admin" ? account.id : null;
  if (input.consent !== true) throw new WorkspaceError("문의 처리를 위한 정보 이용 안내를 확인해 주세요.");
  const receipt = codeHash(input);
  const name = field(input, "name", 80, true);
  const email = field(input, "email", 254, true).toLowerCase();
  if (!validEmail(email)) throw new WorkspaceError("회신용 이메일을 확인해 주세요.");
  if (typeof input.category !== "string" || !Object.hasOwn(categoryLabels, input.category)) throw new WorkspaceError("문의 유형을 선택해 주세요.");
  const category = input.category as InquiryCategory;
  const title = field(input, "title", 120, true);
  const body = field(input, "body", 4000, true);
  return transaction(() => {
    const existing = db().prepare(`SELECT ${ticketFields} FROM service_tickets WHERE receiptHash=?`).get(receipt) as TicketRow | undefined;
    if (existing) {
      if (existing.ownerId !== ownerId) throw new WorkspaceError("접수 요청을 다시 시작해 주세요.", 409);
      return detail(existing);
    }
    const amount = db().prepare("SELECT COUNT(*) AS total FROM service_tickets WHERE email=? AND createdAt>=?").get(email, quarterHour());
    if (Number(amount?.total) >= 5) throw new WorkspaceError("새 문의는 잠시 후 접수해 주세요. 접수한 문의에서 내용을 추가할 수 있어요.", 429);
    const id = randomUUID();
    const now = nowIso();
    db().prepare("INSERT INTO service_tickets VALUES (?,?,?,?,?,?,?,?,?,?)").run(id, ownerId, receipt, name, email, category, title, "new", now, now);
    db().prepare("INSERT INTO service_messages (ticketId,author,body,createdAt) VALUES (?,'visitor',?,?)").run(id, body, now);
    return detail({ id, ownerId, name, email, category, title, status: "new", createdAt: now, updatedAt: now });
  });
}

export function addInquiryMessage(input: Input, account: Account | null, admin = false) {
  const body = field(input, "body", 4000, true);
  if (admin && input.mode !== "note" && input.mode !== "reply") throw new WorkspaceError("답변 또는 내부 메모를 선택해 주세요.");
  return transaction(() => {
    const ticket = findInquiry(input, account, admin);
    const author = admin ? input.mode === "note" ? "note" : "support" : "visitor";
    if (!admin) {
      const count = db().prepare("SELECT COUNT(*) AS total FROM service_messages WHERE ticketId=? AND author='visitor' AND createdAt>=?").get(ticket.id, quarterHour());
      if (Number(count?.total) >= 12) throw new WorkspaceError("추가 메시지는 잠시 후에 남겨 주세요.", 429);
    }
    const now = nowIso();
    const status = author === "note" ? ticket.status : author === "support" ? "answered" : "new";
    db().prepare("INSERT INTO service_messages (ticketId,author,body,createdAt) VALUES (?,?,?,?)").run(ticket.id, author, body, now);
    db().prepare("UPDATE service_tickets SET status=?, updatedAt=? WHERE id=?").run(status, now, ticket.id);
    return detail({ ...ticket, status, updatedAt: now }, admin);
  });
}

export function setInquiryStatus(input: Input) {
  if (typeof input.status !== "string" || !Object.hasOwn(inquiryStatus, input.status)) throw new WorkspaceError("처리 상태를 선택해 주세요.");
  const status = input.status as InquiryStatus;
  return transaction(() => {
    const ticket = findInquiry(input, null, true);
    const now = nowIso();
    db().prepare("UPDATE service_tickets SET status=?, updatedAt=? WHERE id=?").run(status, now, ticket.id);
    return detail({ ...ticket, status, updatedAt: now }, true);
  });
}
