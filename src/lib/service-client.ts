import { requestJson } from "./request";

export function serviceRequest<T>(input?: Record<string, unknown>, view?: string): Promise<T> {
  return requestJson<T>(view ? `/api/service?view=${view}` : "/api/service", input ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  } : { cache: "no-store" });
}
