import { NextRequest } from "next/server";
import { cookieName, json, localRequest } from "@/lib/http";
import { authenticateAccount, changeSellerPassword, demoAccount, getWorkspace, registerSeller, sessionAccount, signIn, signOut, updateWorkspace, WorkspaceError } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const options = { httpOnly: true, sameSite: "strict" as const, path: "/" };

export function GET(request: NextRequest) {
  if (!localRequest(request)) return json({ error: "로컬 체험에서 이용할 수 있어요." }, 403);
  return json(getWorkspace(sessionAccount(request.cookies.get(cookieName)?.value)));
}

export async function POST(request: NextRequest) {
  if (!localRequest(request)) return json({ error: "로컬 체험에서 이용할 수 있어요." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "요청 형식을 확인해 주세요." }, 415);
  try {
    const body = await request.text();
    if (body.length > 12000) return json({ error: "입력이 너무 길어요." }, 413);
    const input = JSON.parse(body);
    if (!input || typeof input !== "object" || Array.isArray(input)) return json({ error: "잘못된 요청이에요." }, 400);
    const token = request.cookies.get(cookieName)?.value;
    if (input.action === "signIn" || input.action === "signUp" || input.action === "demo") {
      if (input.action === "demo" && input.role !== "seller" && input.role !== "admin") throw new WorkspaceError("체험 계정을 선택해 주세요.");
      const account = input.action === "signUp" ? await registerSeller(input)
        : input.action === "signIn" ? await authenticateAccount(input) : demoAccount(input.role);
      const { token: newToken, expiresAt } = signIn(account.id, token);
      const response = json(getWorkspace(account), input.action === "signUp" ? 201 : 200);
      response.cookies.set(cookieName, newToken, { ...options, expires: expiresAt });
      return response;
    }
    if (input.action === "signOut") {
      signOut(token);
      const response = json(getWorkspace(null));
      response.cookies.set(cookieName, "", { ...options, maxAge: 0 });
      return response;
    }
    const account = sessionAccount(token);
    if (!account) throw new WorkspaceError("로그인해 주세요.", 401);
    if (input.action === "changePassword") {
      await changeSellerPassword(account, input, token);
      return json(getWorkspace(sessionAccount(token)));
    }
    const result = await updateWorkspace(account, input);
    return json({ ...getWorkspace(sessionAccount(token)), result: result ?? null });
  } catch (error) {
    if (error instanceof WorkspaceError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: "요청 형식을 확인해 주세요." }, 400);
    console.error("Liveboost local workspace request failed:", error);
    return json({ error: "잠시 후 다시 시도해 주세요." }, 500);
  }
}
