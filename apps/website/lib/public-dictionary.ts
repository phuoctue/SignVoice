import { createPublicDictionaryClient } from "@signvoice/api-client";

export function publicDictionary(origin = process.env.API_INTERNAL_ORIGIN ?? "", request: typeof fetch = fetch,
  { timeoutMs = 1_000, deadline }: { timeoutMs?: number; deadline?: AbortSignal } = {}) {
  const loopback = /^http:\/\/(?:127\.0\.0\.1|\[::1\]):\d+\/?$/.test(origin);
  if (!loopback && !origin.startsWith("https://")) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTP loopback origin with a port or an HTTPS origin");
  }
  return createPublicDictionaryClient(origin, (url, init) => {
    const headers = new Headers(init?.headers);
    if (loopback) headers.set("X-SignVoice-Prefetch", "1");
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = deadline ? AbortSignal.any([timeout, deadline]) : timeout;
    return request(url, { ...init, headers, signal });
  });
}

export function pageDictionary() {
  return publicDictionary(undefined, undefined, { timeoutMs: 5_000 });
}
