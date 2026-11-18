import { createPublicDictionaryClient } from "@signvoice/api-client";

export function publicDictionary(origin = process.env.API_INTERNAL_ORIGIN ?? "", request: typeof fetch = fetch,
  deadline?: AbortSignal) {
  if (!/^http:\/\/(?:127\.0\.0\.1|\[::1\]):\d+\/?$/.test(origin)) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTP loopback origin with a port");
  }
  return createPublicDictionaryClient(origin, (url, init) => {
    const headers = new Headers(init?.headers);
    headers.set("X-SignVoice-Prefetch", "1");
    // Sitemap has its own longer ingress deadline than the HTML routes.
    const timeout = AbortSignal.timeout(deadline ? 2_000 : 1_000);
    const signal = deadline ? AbortSignal.any([timeout, deadline]) : timeout;
    return request(url, { ...init, headers, signal });
  });
}
