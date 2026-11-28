import { randomUUID } from "node:crypto";
import { db, nowIso } from "./db";
import { businessFields, documentTitles, emptyBusiness, type Business, type DocumentKind, type Notice, type SiteDocument, type SiteSettings } from "./service-data";
import { WorkspaceError } from "./store";

export function field(input: Record<string, unknown>, key: string, max: number, required = false) {
  const raw = input[key];
  if (typeof raw !== "string" || raw.length > max || (required && !raw.trim())) {
    throw new WorkspaceError("필수 항목과 입력 길이를 확인해 주세요.");
  }
  return raw.trim();
}

export function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function businessInfo(): Business {
  const data = db().prepare("SELECT name,representative,registration,mailOrder,address,email,phone FROM site_business WHERE id = 1").get();
  return data ? { ...data } as Business : emptyBusiness;
}

export function publishedDocument(kind: DocumentKind) {
  return db().prepare("SELECT body,publishedAt FROM site_documents WHERE kind = ? AND body IS NOT NULL").get(kind) as
    { body: string; publishedAt: string } | undefined;
}

export function publicNotices() {
  return db().prepare("SELECT id,title,pinned,publishedAt FROM site_notices WHERE publishedAt IS NOT NULL ORDER BY pinned DESC, publishedAt DESC LIMIT 100").all() as
    Pick<Notice, "id" | "title" | "pinned" | "publishedAt">[];
}

export function publishedNotice(id: string) {
  return db().prepare("SELECT * FROM site_notices WHERE id = ? AND publishedAt IS NOT NULL").get(id) as Notice | undefined;
}

export function siteSettings(): SiteSettings {
  const documents = (Object.keys(documentTitles) as DocumentKind[]).map((kind) =>
    db().prepare("SELECT * FROM site_documents WHERE kind = ?").get(kind) as SiteDocument | undefined ??
      { kind, draft: "", body: null, updatedAt: null, publishedAt: null });
  const notices = db().prepare("SELECT * FROM site_notices ORDER BY updatedAt DESC LIMIT 200").all() as Notice[];
  return { business: businessInfo(), documents, notices };
}

export function saveBusiness(input: Record<string, unknown>) {
  const keys = Object.keys(businessFields) as (keyof Business)[];
  const values = keys.map((key) => field(input, key, key === "address" || key === "email" ? 254 : 100));
  const email = values[keys.indexOf("email")];
  if (email && !validEmail(email)) throw new WorkspaceError("고객지원 이메일을 확인해 주세요.");
  db().prepare("INSERT INTO site_business VALUES (1,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,representative=excluded.representative,registration=excluded.registration,mailOrder=excluded.mailOrder,address=excluded.address,email=excluded.email,phone=excluded.phone").run(...values);
}

export function saveDocument(input: Record<string, unknown>) {
  if (input.kind !== "terms" && input.kind !== "privacy") throw new WorkspaceError("문서 종류를 확인해 주세요.");
  const now = nowIso();
  if (input.mode === "hide") {
    db().prepare("UPDATE site_documents SET body=NULL,publishedAt=NULL,updatedAt=? WHERE kind=?").run(now, input.kind);
    return;
  }
  if (input.mode !== "draft" && input.mode !== "publish") throw new WorkspaceError("문서 상태를 선택해 주세요.");
  const draft = field(input, "body", 20000, input.mode === "publish");
  if (input.mode === "publish") {
    db().prepare("INSERT INTO site_documents VALUES (?,?,?,?,?) ON CONFLICT(kind) DO UPDATE SET draft=excluded.draft,body=excluded.body,updatedAt=excluded.updatedAt,publishedAt=excluded.publishedAt")
      .run(input.kind, draft, draft, now, now);
  } else {
    db().prepare("INSERT INTO site_documents (kind,draft,updatedAt) VALUES (?,?,?) ON CONFLICT(kind) DO UPDATE SET draft=excluded.draft,updatedAt=excluded.updatedAt")
      .run(input.kind, draft, now);
  }
}

export function saveNotice(input: Record<string, unknown>) {
  const id = input.id === undefined ? "" : field(input, "id", 64);
  const existing = id ? db().prepare("SELECT publishedAt FROM site_notices WHERE id = ?").get(id) : null;
  if (id && !existing) throw new WorkspaceError("공지를 찾을 수 없어요.", 404);
  const now = nowIso();
  if (input.mode === "hide" && id) {
    db().prepare("UPDATE site_notices SET publishedAt=NULL,updatedAt=? WHERE id=?").run(now, id);
    return;
  }
  if (input.mode !== "draft" && input.mode !== "publish") throw new WorkspaceError("공지 상태를 선택해 주세요.");
  if (input.mode === "draft" && existing?.publishedAt) throw new WorkspaceError("게시된 공지는 수정 게시하거나 먼저 숨겨 주세요.", 409);
  const title = field(input, "title", 120, true);
  const body = field(input, "body", 12000, true);
  const publishedAt = input.mode === "publish" ? String(existing?.publishedAt ?? now) : null;
  db().prepare("INSERT INTO site_notices VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,pinned=excluded.pinned,publishedAt=excluded.publishedAt,updatedAt=excluded.updatedAt")
    .run(id || randomUUID(), title, body, input.pinned === true ? 1 : 0, publishedAt, now, now);
}
