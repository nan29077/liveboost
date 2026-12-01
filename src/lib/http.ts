import { NextRequest, NextResponse } from "next/server";
import { previewRequestAllowed, usingPreviewData } from "./preview";

export const cookieName = "liveboost_demo_session";
const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function isLocalHost(host: string | null) {
  if (!host || !URL.canParse(`http://${host}`)) return false;
  const url = new URL(`http://${host}`);
  return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash && localHosts.has(url.hostname);
}

/** 로컬 개발 서버로 들어온 같은 출처 요청인지 확인 (외부 공개 전 보호 장치) */
export function localRequest(request: NextRequest) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host) return false;
  try {
    const base = new URL(`http://${host}`);
    return isLocalHost(host) && (origin === null || new URL(origin).host === base.host);
  } catch { return false; }
}

export function siteRequest(request: NextRequest) {
  if (usingPreviewData()) return previewRequestAllowed(request);
  if (localRequest(request)) return true;
  const site = process.env.LIVEBOOST_SITE_URL;
  if (!site || !URL.canParse(site)) return false;
  const url = new URL(site);
  if (url.protocol !== "https:" || request.headers.get("host") !== url.host) return false;
  const origin = request.headers.get("origin");
  return request.method === "GET" && origin === null ? true : origin === url.origin;
}

export function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
}
