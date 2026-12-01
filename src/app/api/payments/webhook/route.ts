import { NextRequest } from "next/server";
import { handleWebhook } from "@/lib/billing";
import { json, localRequest } from "@/lib/http";
import { gateway } from "@/lib/payments";
import { previewHostEnabled } from "@/lib/preview";

// PG 웹훅 수신 경로. 실제 PG 관리자 화면에 이 주소(https://도메인/api/payments/webhook)를 등록한다.
// 서명 검증은 각 PG 어댑터의 parseWebhook이 맡는다.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (previewHostEnabled(request.headers.get("host"))) return json({ error: "payments unavailable in preview" }, 403);
  const provider = gateway();
  if (provider.testMode && !localRequest(request)) return json({ error: "test mode requires localhost" }, 403);
  const raw = await request.text();
  if (raw.length > 20000) return json({ error: "too large" }, 413);
  const event = provider.parseWebhook(raw, request.headers);
  if (!event) return json({ error: "invalid signature" }, 401);
  try {
    return json(handleWebhook(event));
  } catch (error) {
    console.error("payment webhook failed", error);
    return json({ error: "retry" }, 500); // PG가 다시 보내도록 500 응답
  }
}
