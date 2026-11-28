import { NextRequest } from "next/server";
import { json, localRequest } from "@/lib/http";
import { GatewayError } from "@/lib/payments";
import { mockCheckoutInfo, mockDecide, mockDeposit, mockSignatureHeader } from "@/lib/payments/mock-gateway";
import { testToolsEnabled } from "@/lib/store";

// 모의 PG 서버. 실제 PG로 바꾸면 이 경로는 쓰이지 않는다.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  if (!localRequest(request) || !testToolsEnabled()) return json({ error: "모의 결제는 로컬 개발 모드에서만 열 수 있어요." }, 403);
  const info = mockCheckoutInfo(request.nextUrl.searchParams.get("token") ?? "");
  return info ? json(info) : json({ error: "결제창 정보를 찾을 수 없어요." }, 404);
}

export async function POST(request: NextRequest) {
  if (!localRequest(request) || !testToolsEnabled()) return json({ error: "모의 결제는 로컬 개발 모드에서만 열 수 있어요." }, 403);
  try {
    const input = await request.json() as Record<string, unknown>;
    if (input.action === "deposit") {
      // 가상계좌 입금 시뮬레이션 → 서명한 웹훅을 우리 서버로 보낸다(실제 PG와 같은 경로).
      const { body, signature } = mockDeposit(String(input.paymentKey ?? ""));
      const response = await fetch(new URL("/api/payments/webhook", request.nextUrl.origin), {
        method: "POST", headers: { "Content-Type": "application/json", [mockSignatureHeader]: signature }, body,
      });
      return json({ ok: response.ok });
    }
    const decision = input.decision;
    if (decision !== "approve" && decision !== "fail" && decision !== "cancel") return json({ error: "잘못된 요청이에요." }, 400);
    return json({ redirect: mockDecide(String(input.token ?? ""), decision) });
  } catch (error) {
    if (error instanceof GatewayError) return json({ error: error.message }, 409);
    console.error("mock pg failed", error);
    return json({ error: "모의 결제 처리 중 오류가 발생했어요." }, 500);
  }
}
