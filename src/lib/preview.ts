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
  return url.protocol === "https:" && !url.username && !url.password && !url.hostname.includes("*") && url.host === host ? url.origin : null;
}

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
