import { requestJson } from "./request";

export function adRequest<T>(query: string, init?: RequestInit): Promise<T> {
  return requestJson<T>(`/api/ads${query ? `?${query}` : ""}`, { cache: "no-store", ...init }, "광고 정보를 불러오지 못했어요.");
}

export const adJson = (value: unknown): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
});

export const assetUrl = (id: string) => `/api/ads?asset=${encodeURIComponent(id)}`;
