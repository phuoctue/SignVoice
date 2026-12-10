import enErrors from "../messages/en/errors.ts";
const offline = "Không có kết nối mạng. Kiểm tra mạng rồi bấm Thử lại.";
const busy = "Máy chủ đang bận, thử lại sau ít phút.";

/** Never use transport/parser text in the UI: it may contain internal addresses. */
export function apiErrorMessage(error: unknown, status?: number): string {
  const english = typeof document !== "undefined" && document.documentElement?.lang === "en";
  if (status !== undefined || error instanceof SyntaxError ||
      (error instanceof Error && (error.name === "TimeoutError" || error.message === busy || error.message === enErrors.busy))) return english ? enErrors.busy : busy;
  return english ? enErrors.offline : offline;
}

export async function fetchApiJson(path: string, init: RequestInit = {}, transport: typeof fetch = fetch): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) abort();
  else init.signal?.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; abort(); }, 15_000);
  try {
    const response = await transport(path, { ...init, signal: controller.signal });
    if (!response.ok) throw new Error(apiErrorMessage(undefined, response.status));
    return await response.json();
  } catch (error) {
    throw new Error(timedOut ? busy : apiErrorMessage(error));
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", abort);
  }
}

export function retainSearchResult<T>(previous: { query: string; data: T } | undefined, query: string, data?: T) {
  return data === undefined ? previous : { query, data };
}
