/** 서버 요청 공통 처리. 인터넷이 끊기거나 서버가 JSON이 아닌 응답을 보내도 한글 안내를 보여 준다. */
export async function requestJson<T>(url: string, init: RequestInit | undefined, fallback = "잠시 후 다시 시도해 주세요."): Promise<T> {
  let response: Response;
  try { response = await fetch(url, init); }
  catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.");
  }
  const payload = await response.json().catch((error) => {
    if (init?.signal?.aborted) throw error;
    return null;
  });
  if (!response.ok || payload === null) throw new Error(payload?.error ?? fallback);
  return payload as T;
}
