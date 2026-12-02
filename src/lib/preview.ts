import { AsyncLocalStorage } from "node:async_hooks";
import type { NextRequest } from "next/server";

const globalScope = globalThis as typeof globalThis & { liveboostPreviewScope?: AsyncLocalStorage<boolean> };
const previewScope = globalScope.liveboostPreviewScope ??= new AsyncLocalStorage<boolean>();

export const testToolsEnabled = () => process.env.LIVEBOOST_TEST_TOOLS === "true" ||
  (process.env.NODE_ENV !== "production" && process.env.LIVEBOOST_TEST_TOOLS !== "false");

function previewOrigin(host: string | null) {
  const configured = process.env.LIVEBOOST_PREVIEW_URL;
  if (process.env.NODE_ENV !== "development" || process.env.LIVEBOOST_TEST_TOOLS === "false" ||
      process.env.LIVEBOOST_PREVIEW_DEMO !== "true" || !configured || !URL.canParse(configured)) return null;
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password || url.hostname.includes("*")) return null;
  if (url.host === host) return url.origin;
  // Cloudflare Quick Tunnel은 다시 켤 때마다 주소가 바뀌므로, 등록 주소가 Quick Tunnel이면 다른 Quick Tunnel 주소도 허용합니다.
  return quickTunnelHost(url.host) && host && quickTunnelHost(host) ? `https://${host}` : null;
}

export const quickTunnelHost = (host: string) => /^[a-z0-9-]+\.trycloudflare\.com$/.test(host);

export const previewHostEnabled = (host: string | null) => previewOrigin(host) !== null;
export const usingPreviewData = () => previewScope.getStore() === true;

export function withHostData<T>(host: string | null, work: () => T): T {
  return previewScope.run(previewHostEnabled(host), work);
}

export function previewRequestAllowed(request: NextRequest) {
  const expected = previewOrigin(request.headers.get("host"));
  if (!expected) return false;
  const origin = request.headers.get("origin");
  return request.method === "GET" && origin === null ? true : origin === expected;
}
