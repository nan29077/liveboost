import { randomUUID } from "node:crypto";
import type { MediaTerms } from "./catalog";

export interface MediaAdapter {
  reserve(campaignId: string): { reference: string };
}

// Local simulator. Production scheduling will use a provider-specific adapter.
export const localMedia: MediaAdapter = {
  reserve(campaignId) {
    return { reference: `mock-${campaignId}-${randomUUID().slice(0, 8)}` };
  },
};

// 공급사 계약별 필드는 운영 연동 서비스에서 원 단가와 판매 단위로 정규화한다.
export async function fetchMediaTerms(provider: "buzzvil" | "adpopcorn", offerId: string, productCode?: string): Promise<MediaTerms> {
  const endpoint = provider === "buzzvil" ? process.env.LIVEBOOST_BUZZVIL_TERMS_URL : process.env.LIVEBOOST_ADPOPCORN_TERMS_URL;
  const token = provider === "buzzvil" ? process.env.LIVEBOOST_BUZZVIL_TERMS_TOKEN : process.env.LIVEBOOST_ADPOPCORN_TERMS_TOKEN;
  const url = new URL(endpoint ?? "");
  if (url.protocol !== "https:") throw new Error("HTTPS media terms endpoint required");
  url.searchParams.set("offerId", offerId);
  if (productCode) url.searchParams.set("productCode", productCode);
  const response = await fetch(url, {
    cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error",
    headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) throw new Error("Media terms unavailable");
  const { unitCost, minQuantity, maxQuantity } = await response.json();
  return { provider, unitCost, minQuantity, maxQuantity };
}
