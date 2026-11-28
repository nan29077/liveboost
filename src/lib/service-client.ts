export async function serviceRequest<T>(input?: Record<string, unknown>, view?: string): Promise<T> {
  const response = await fetch(view ? `/api/service?view=${view}` : "/api/service", input ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "잠시 후 다시 시도해 주세요.");
  return data as T;
}
