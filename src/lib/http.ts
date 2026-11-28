import { NextRequest, NextResponse } from "next/server";

export const cookieName = "liveboost_demo_session";
const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** 로컬 개발 서버로 들어온 같은 출처 요청인지 확인 (외부 공개 전 보호 장치) */
export function localRequest(request: NextRequest) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host) return false;
  try {
    const base = new URL(`http://${host}`);
    return localHosts.has(base.hostname) && (origin === null || new URL(origin).host === base.host);
  } catch { return false; }
}

export function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
}
