import { NextRequest } from "next/server";
import { cookieName, json, siteRequest } from "@/lib/http";
import { addInquiryMessage, adminInquiries, inquiryInbox, openInquiry, readInquiry, setInquiryStatus } from "@/lib/inquiries";
import { businessInfo, saveBusiness, saveDocument, saveNotice, siteSettings } from "@/lib/site-content";
import { sessionAccount, WorkspaceError, type Account } from "@/lib/store";
import { withHostData } from "@/lib/preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function admin(account: Account | null) {
  if (account?.role !== "admin") throw new WorkspaceError("최고관리자 권한이 필요해요.", account ? 403 : 401);
}

function failure(error: unknown) {
  if (error instanceof WorkspaceError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: "요청 형식을 확인해 주세요." }, 400);
  console.error(error);
  return json({ error: "잠시 후 다시 시도해 주세요." }, 500);
}

export function GET(request: NextRequest) {
  return withHostData(request.headers.get("host"), () => readService(request));
}

function readService(request: NextRequest) {
  try {
    const view = request.nextUrl.searchParams.get("view");
    if (!view) return json({ business: businessInfo() });
    if (!siteRequest(request)) return json({ error: "라이브부스트 접속 주소를 확인해 주세요." }, 403);
    const account = sessionAccount(request.cookies.get(cookieName)?.value);
    if (view === "inbox") return json(inquiryInbox(account));
    admin(account);
    if (view === "settings") return json(siteSettings());
    if (view === "inquiries") return json(adminInquiries());
    return json({ error: "지원하지 않는 메뉴예요." }, 404);
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  return withHostData(request.headers.get("host"), () => updateService(request));
}

async function updateService(request: NextRequest) {
  if (!siteRequest(request)) return json({ error: "라이브부스트 접속 주소를 확인해 주세요." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "요청 형식을 확인해 주세요." }, 415);
  try {
    const body = await request.text();
    if (body.length > 64000) return json({ error: "입력 내용이 너무 길어요." }, 413);
    const input = JSON.parse(body);
    if (!input || typeof input !== "object" || Array.isArray(input)) return json({ error: "잘못된 요청이에요." }, 400);
    const account = sessionAccount(request.cookies.get(cookieName)?.value);
    if (input.action === "open") return json({ ...openInquiry(input, account), guest: !account || account.role === "admin" }, 201);
    if (input.action === "read") return json(readInquiry(input, account));
    if (input.action === "followup") return json(addInquiryMessage(input, account));
    admin(account);
    switch (input.action) {
      case "adminRead": return json(readInquiry(input, account, true));
      case "adminReply": return json(addInquiryMessage(input, account, true));
      case "adminStatus": return json(setInquiryStatus(input));
      case "business": saveBusiness(input); return json(siteSettings());
      case "document": saveDocument(input); return json(siteSettings());
      case "notice": saveNotice(input); return json(siteSettings());
      default: return json({ error: "지원하지 않는 작업이에요." }, 400);
    }
  } catch (error) { return failure(error); }
}
