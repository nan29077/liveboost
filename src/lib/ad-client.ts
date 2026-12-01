export async function adRequest<T>(query: string, init?: RequestInit): Promise<T> {
  const result = await fetch(`/api/ads${query ? `?${query}` : ""}`, { cache: "no-store", ...init });
  const payload = await result.json();
  if (!result.ok) throw new Error(payload.error ?? "광고 정보를 불러오지 못했어요.");
  return payload as T;
}

export const adJson = (value: unknown): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
});

export const assetUrl = (id: string) => `/api/ads?asset=${encodeURIComponent(id)}`;
