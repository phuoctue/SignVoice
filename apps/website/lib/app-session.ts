import { appErrorMessage } from "./i18n/errors.ts";
import { parseLocale } from "./i18n/types.ts";
import { browserRequest } from "./auth-api.ts";
import { sessionExpired } from "./auth-rules.ts";
import { record } from "./auth-session.ts";
import { loadDisplayPrefs } from "./display-prefs.ts";
import { apiErrorMessage } from "./api-errors.ts";
import { LearningMetrics } from "./learning-metrics.ts";

export type ApiPath = `/api/v1/${string}`;
type RequestPath = ApiPath | "/sign-ai/v1/compose";
export type RawTextResponse = { text: string; contentType: string; contentDisposition: string | null };
const earlyLifetime = 10_000;
// The server replays a lost rotation for 10 s, so a timed-out first try (5 s) still leaves the retry well inside it.
const refreshTimeout = 5_000;
const refreshRetryDelay = 300;
const refreshChannelName = "signvoice-auth-refresh";
type ApiOptions = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal; responseType?: "blob"; timeoutMs?: number; retryThemeFor?: string };
/** Token broadcasts are an optimization; correctness relies on per-tab single-flight and backend grace. */
export type RefreshCoordination = {
  channel?: Pick<BroadcastChannel, "postMessage" | "close" | "addEventListener">;
};
type GuardResult =
  | { status: "anonymous" | "expired" | "unavailable" }
  | { status: "ready"; id: string | null; displayName: string; email: string; isGuest: boolean; sessionCutoffAt: string | null; permissions: string[] };

export class ApiError extends Error {
  readonly status: number;
  readonly code: unknown;
  readonly data?: Record<string, unknown>;
  readonly serverMessage?: string;
  readonly retryAfterMs: number;

  constructor(status: number, code: unknown, data?: Record<string, unknown>, serverMessage?: string, retryAfterMs = 1000) {
    super(appErrorMessage({ status, code }, parseLocale(typeof document === "undefined" ? "vi" : document.documentElement?.lang)));
    this.status = status;
    this.code = code;
    this.data = data;
    this.serverMessage = serverMessage;
    this.retryAfterMs = retryAfterMs;
  }
}

function browserCoordination(): RefreshCoordination {
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(refreshChannelName) : undefined;
  // Node (tests, SSR tools) would otherwise wait for this channel to close; browsers have no unref.
  (channel as { unref?: () => void } | undefined)?.unref?.();
  return { channel };
}

function tokenUser(token: string) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload?.userId === "string" ? payload.userId : undefined;
  } catch {
    return undefined;
  }
}

// Rotation in another tab revokes the old access row before its broadcast necessarily arrives.
function refreshable(code: unknown) {
  return code === "AUTH_TOKEN_EXPIRED" || code === "TOKEN_EXPIRED" || code === "AUTH_SESSION_INVALID";
}

export function createAppSession(
  onExpired: () => void,
  fetchApi: typeof fetch = fetch,
  coordination: RefreshCoordination = typeof window === "undefined" ? {} : browserCoordination(),
) {
  let access: string | undefined;
  let refreshing: Promise<void> | undefined;
  let signingOut = false;
  let logoutPending: Promise<boolean> | undefined;
  let verified = false;
  let accountId: string | undefined;
  const learningMetrics = new LearningMetrics(Date.now, typeof window === 'undefined' ? undefined : line => console.debug(line));
  const early = new Map<string, { startedAt: number; token: string | undefined; data: Promise<unknown> }>();
  const lifetime = new AbortController();
  const summaryLifetime = new AbortController();
  const summaries = new Map<string, Promise<unknown>>();
  let summaryTail: Promise<unknown> = Promise.resolve();
  let summaryRetryAt = 0;

  // Another tab refreshed: take its access token (same account only) instead of rotating the cookie again.
  coordination.channel?.addEventListener("message", (event) => {
    const token = (event as MessageEvent).data?.accessToken;
    if (typeof token !== "string" || !token || lifetime.signal.aborted || signingOut || !(access || refreshing)) return;
    if (!accountId || tokenUser(token) !== accountId) return;
    access = token;
  });

  function close() {
    learningMetrics.clear();
    access = undefined;
    early.clear();
    summaryLifetime.abort();
    lifetime.abort();
    coordination.channel?.close();
  }

  function expire(): never {
    if (!lifetime.signal.aborted) {
      close();
      if (!signingOut) onExpired();
    }
    throw new Error(sessionExpired);
  }

  /** `detached` keeps the request alive when the page goes away, so a server-side rotation is never left unanswered. */
  async function sendOnce(path: RequestPath, options: ApiOptions = {}, bearer?: string, detached = false) {
    const origin = "https://signvoice.invalid";
    const url = new URL(path, origin);
    const compose = path === "/sign-ai/v1/compose" && options.method === "POST";
    if (url.origin !== origin || url.hash || (!url.pathname.startsWith("/api/v1/") && !compose) ||
        url.pathname !== path.split("?")[0] || /%(?:2f|5c)/i.test(url.pathname)) {
      throw new Error("Đường dẫn API không hợp lệ.");
    }
    const headers = new Headers();
    if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
    if (options.body !== undefined) headers.set("Content-Type", "application/json");
    const controller = new AbortController();
    const abort = () => controller.abort();
    const signals = detached ? [] : options.signal ? [lifetime.signal, options.signal] : [lifetime.signal];
    for (const signal of signals) {
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    }
    const timeout = setTimeout(abort, detached ? refreshTimeout : options.timeoutMs ?? 15_000);
    try {
      const response = await fetchApi(path, {
        ...browserRequest,
        method: options.method ?? "GET",
        headers,
        body: JSON.stringify(options.body),
        signal: controller.signal,
        ...(detached ? { keepalive: true } : {}),
      });
      if (response.ok && options.responseType === "blob") return await response.blob();
      const payload = record(await response.json().catch(() => null));
      if (response.ok && !payload) throw new ApiError(502, "INVALID_RESPONSE");
      if (response.ok && compose) return payload;
      if (!response.ok || payload?.success !== true) {
        const err = record(payload?.error);
        const serverMessage = typeof err?.message === "string" && err.message.trim() ? err.message.trim() : undefined;
        const retryAfter = response.headers.get("Retry-After");
        const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : NaN;
        // Clamp before multiplying so even huge finite delta-seconds cannot overflow.
        const delay = Number.isFinite(seconds) ? Math.min(seconds, 30) * 1000
          : retryAfter && /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/.test(retryAfter) ? Date.parse(retryAfter) - Date.now() : NaN;
        const retryAfterMs = Number.isFinite(delay) && delay >= 0 ? Math.min(30_000, Math.max(1000, delay)) : 1000;
        throw new ApiError(response.status, err?.code, record(payload?.data), serverMessage, retryAfterMs);
      }
      return payload.data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const safe = new Error(apiErrorMessage(error));
      if (error instanceof Error) safe.name = error.name;
      throw safe;
    } finally {
      clearTimeout(timeout);
      for (const signal of signals) signal.removeEventListener("abort", abort);
    }
  }

  function summaryDelay(ms: number) {
    return new Promise<void>((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
      const timer = setTimeout(() => { summaryLifetime.signal.removeEventListener("abort", abort); resolve(); }, Math.min(30_000, Math.max(1000, ms)));
      if (summaryLifetime.signal.aborted) abort();
      else summaryLifetime.signal.addEventListener("abort", abort, { once: true });
    });
  }

  function send(path: RequestPath, options: ApiOptions = {}, bearer?: string, detached = false): Promise<unknown> {
    if (path.split("?")[0] !== "/api/v1/learning/progress/summary" || (options.method ?? "GET") !== "GET") {
      return sendOnce(path, options, bearer, detached);
    }
    const key = `${bearer}:${path}`;
    const existing = summaries.get(key);
    if (existing) return existing;
    // A page abort cannot cancel server computation. Keep its read alive for re-entry and serialize other summary pages.
    const pending = summaryTail.then(async () => {
      for (let attempt = 0; ; attempt++) {
        if (summaryLifetime.signal.aborted) throw new DOMException("Aborted", "AbortError");
        if (summaryRetryAt > Date.now()) await summaryDelay(summaryRetryAt - Date.now());
        try {
          if (summaryLifetime.signal.aborted) throw new DOMException("Aborted", "AbortError");
          return await sendOnce(path, { ...options, signal: summaryLifetime.signal }, bearer);
        } catch (error) {
          if (summaryLifetime.signal.aborted) throw new DOMException("Aborted", "AbortError");
          if (!(error instanceof ApiError) || error.status !== 429) throw error;
          summaryRetryAt = Date.now() + Math.max(1000, error.retryAfterMs);
          if (attempt >= 2) throw error;
        }
      }
    }).finally(() => { summaries.delete(key); });
    summaries.set(key, pending);
    summaryTail = pending.catch(() => {});
    return pending;
  }

  /** One network failure is retried; the server hands back the same pair if the first attempt had already rotated. */
  async function requestRefresh(duringLogout = false) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await send("/api/v1/auth/refresh", { method: "POST", body: {} }, undefined, true);
      } catch (error) {
        if (duringLogout || error instanceof ApiError || attempt > 0 || lifetime.signal.aborted) throw error;
        await new Promise((resolve) => setTimeout(resolve, refreshRetryDelay));
      }
    }
  }

  function refresh(duringLogout = false) {
    refreshing ??= (async () => {
      const token = record(await requestRefresh(duringLogout))?.accessToken;
      if (lifetime.signal.aborted && !duringLogout) expire();
      if (typeof token !== "string" || !token) throw new ApiError(200, undefined);
      if (accountId && tokenUser(token) !== accountId) {
        if (duringLogout) throw new ApiError(403, "ACCOUNT_CHANGED");
        expire();
      }
      access = token;
      if (!signingOut) coordination.channel?.postMessage({ accessToken: token });
    })()
      .catch((error: unknown) => {
        if (!duringLogout && error instanceof ApiError && [400, 401, 403].includes(error.status)) expire();
        throw error;
      })
      .finally(() => { refreshing = undefined; });
    return refreshing;
  }

  async function authorized(path: RequestPath, options?: ApiOptions, duringLogout = false) {
    for (let attempt = 0; ; attempt++) {
      if (!access || (signingOut && !duringLogout)) throw new Error(sessionExpired);
      const used = access;
      try {
        const result = await send(path, options, used);
        if (lifetime.signal.aborted || (signingOut && !duringLogout)) throw new Error(sessionExpired);
        return result;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401 || error.code === 'REAUTH_REQUIRED') {
          throw error;
        }
        if (signingOut && !duringLogout) throw new Error(sessionExpired);
        if (!refreshable(error.code) || attempt > 0) expire();
        // Only replay explicit theme assignments. Refresh and broadcasts enforce the same owner.
        const retryTheme = path === "/api/v1/users/settings" && options?.method === "PATCH"
          && verified && accountId && options.retryThemeFor === accountId;
        if ((options?.method ?? "GET") !== "GET" && !retryTheme) throw error;
        if (access === used) await refresh();
      }
    }
  }

  /** Takes a read started before /me finished. A failed one falls back to the normal request and its expiry handling. */
  async function takeEarly(path: RequestPath, options?: ApiOptions) {
    const read = verified && (options?.method ?? "GET") === "GET" ? early.get(path) : undefined;
    if (!read) return authorized(path, options);
    early.delete(path);
    // A read sent with another token (refresh in between) may belong to another account.
    if (read.token !== access || Date.now() - read.startedAt > earlyLifetime) return authorized(path, options);
    const result = await read.data.catch(() => authorized(path, options));
    if (options?.signal?.aborted) throw new DOMException("The request was canceled", "AbortError");
    if (lifetime.signal.aborted || signingOut) throw new Error(sessionExpired);
    return result;
  }

  async function request<T>(path: RequestPath, decode: (value: unknown) => T | undefined, options?: ApiOptions): Promise<T> {
    return learningMetrics.request(path, options?.method ?? 'GET', options?.body, async () => {
      const value = await takeEarly(path, options);
      if (options?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const data = decode(value);
      if (data === undefined) throw new Error("Phản hồi máy chủ không hợp lệ.");
      return data;
    });
  }

  async function requestBlob(path: ApiPath, options?: { signal?: AbortSignal }): Promise<Blob> {
    if (options?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const value = await authorized(path, { ...options, responseType: "blob" });
    if (options?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (!(value instanceof Blob)) throw new Error("Phản hồi máy chủ không hợp lệ.");
    return value;
  }

  /** Fetches a non-JSON authenticated response (such as CSV exports) using the same Bearer auth and refresh loop. */
  async function sendTextOnce(path: ApiPath, options: ApiOptions = {}, bearer?: string): Promise<RawTextResponse> {
    const origin = "https://signvoice.invalid";
    const url = new URL(path, origin);
    if (url.origin !== origin || url.hash || !url.pathname.startsWith("/api/v1/") ||
        url.pathname !== path.split("?")[0] || /%(?:2f|5c)/i.test(url.pathname)) {
      throw new Error("Đường dẫn API không hợp lệ.");
    }
    const headers = new Headers();
    if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
    const controller = new AbortController();
    const abort = () => controller.abort();
    const signals = options.signal ? [lifetime.signal, options.signal] : [lifetime.signal];
    for (const signal of signals) {
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    }
    const timeout = setTimeout(abort, options.timeoutMs ?? 20_000);
    try {
      const response = await fetchApi(path, {
        ...browserRequest,
        method: options.method ?? "GET",
        headers,
        signal: controller.signal,
      });
      const contentType = response.headers.get("Content-Type") ?? "";
      if (!response.ok) {
        const payload = record(await response.json().catch(() => null));
        const err = record(payload?.error);
        const serverMessage = typeof err?.message === "string" && err.message.trim() ? err.message.trim() : undefined;
        throw new ApiError(response.status, err?.code, record(payload?.data), serverMessage);
      }
      const text = await response.text();
      return { text, contentType, contentDisposition: response.headers.get("Content-Disposition") };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const safe = new Error(apiErrorMessage(error));
      if (error instanceof Error) safe.name = error.name;
      throw safe;
    } finally {
      clearTimeout(timeout);
      for (const signal of signals) signal.removeEventListener("abort", abort);
    }
  }

  async function requestText(path: ApiPath, options?: ApiOptions): Promise<RawTextResponse> {
    for (let attempt = 0; ; attempt++) {
      if (!access || signingOut) throw new Error(sessionExpired);
      const used = access;
      try {
        const result = await sendTextOnce(path, options, used);
        if (options?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        if (lifetime.signal.aborted || signingOut) throw new Error(sessionExpired);
        return result;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) {
          throw error;
        }
        if (signingOut) throw new Error(sessionExpired);
        if (!refreshable(error.code) || attempt > 0) expire();
        // A mutation may have side effects; only the caller can decide to submit it again.
        if ((options?.method ?? "GET") !== "GET") throw error;
        if (access === used) await refresh();
      }
    }
  }

  /** Early reads travel beside /me, but nothing can take their results until it has verified the account. */
  async function restore(hasHint: boolean, earlyPaths: readonly ApiPath[] = []): Promise<GuardResult> {
    if (!hasHint) return { status: "anonymous" };
    verified = false;
    const unverified = new AbortController();
    try {
      if (!access) await refresh();
      for (const path of earlyPaths) {
        const data = send(path, { signal: unverified.signal }, access);
        data.catch(() => {});
        early.set(path, { startedAt: Date.now(), token: access, data });
      }
      const user = record(await authorized("/api/v1/auth/me"));
      if (user?.isGuest === true) expire();
      const id = typeof user?.id === "string" && user.id ? user.id : null;
      if (typeof user?.isGuest === "boolean" && (id || !user.isGuest) && typeof user.displayName === "string" && user.displayName.trim()) {
        if (accountId && id !== accountId) expire();
        accountId = id ?? undefined;
        verified = true;
        return {
          status: "ready", id, displayName: user.displayName,
          email: typeof user.email === "string" ? user.email : "", isGuest: user.isGuest,
          permissions: !user.isGuest && Array.isArray(user.permissions) ? user.permissions.filter((permission): permission is string => typeof permission === "string") : [],
          sessionCutoffAt: typeof user.legacyGuestSessionCutoffAt === "string" && Number.isFinite(Date.parse(user.legacyGuestSessionCutoffAt))
            ? user.legacyGuestSessionCutoffAt : null,
        };
      }
      return { status: "unavailable" };
    } catch {
      return { status: lifetime.signal.aborted ? "expired" : "unavailable" };
    } finally {
      if (!verified) {
        early.clear();
        unverified.abort();
      }
    }
  }

  function restoreDisplayPrefs(isGuest: boolean, isCurrent: () => boolean) {
    const bearer = access;
    if (isGuest || !bearer) return;
    // An optional settings read must not run the session expiry or refresh handlers.
    return loadDisplayPrefs(
      () => send("/api/v1/users/settings", {}, bearer),
      () => !lifetime.signal.aborted && !signingOut && isCurrent(),
      accountId ?? null,
    );
  }

  function validLogoutAccess() {
    if (!access || !accountId || tokenUser(access) !== accountId) return false;
    try {
      const payload = JSON.parse(atob(access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return typeof payload.exp === "number" && payload.exp * 1000 > Date.now();
    } catch { return false; }
  }

  function logout(): Promise<boolean> {
    if (logoutPending) return logoutPending;
    signingOut = true;
    summaryLifetime.abort();
    logoutPending = (async () => {
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            if (!accountId) throw new ApiError(403, "UNVERIFIED_ACCOUNT");
            if (!validLogoutAccess()) {
              if (refreshing) await refreshing;
              if (!validLogoutAccess()) {
                access = undefined;
                await refresh(true);
              }
            }
            await send("/api/v1/auth/logout", { method: "POST" }, access, true);
            return true;
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              // A stale access row can still have a live refresh cookie in another tab.
              if (!access || !refreshable(error.code)) return true;
              access = undefined;
            } else if (error instanceof ApiError && ![429, 502, 503, 504].includes(error.status)) {
              break;
            }
            if (attempt < 2) await new Promise(resolve => setTimeout(resolve, refreshRetryDelay));
          }
        }
        console.warn("Server logout could not be confirmed after bounded retries");
        return false;
      } finally {
        close();
      }
    })().finally(() => { logoutPending = undefined; });
    return logoutPending;
  }

  async function openRealtime(signal: AbortSignal): Promise<Response> {
    const combined = AbortSignal.any([signal, lifetime.signal]);
    for (let attempt = 0; ; attempt++) {
      if (!access || signingOut || combined.aborted) throw new Error(sessionExpired);
      const used = access;
      const response = await fetchApi('/api/v1/realtime', {...browserRequest, signal: combined,
        headers: {Authorization: `Bearer ${used}`, Accept: 'text/event-stream'}});
      if (response.status === 401) {
        const payload = record(await response.json().catch(() => null));
        const code = record(payload?.error)?.code;
        if (code === "REAUTH_REQUIRED") throw new ApiError(401, code);
        if (!refreshable(code) || attempt > 0) expire();
        if (access === used) await refresh();
        continue;
      }
      if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('REALTIME_UNAVAILABLE');
      return response;
    }
  }
  return { restore, restoreDisplayPrefs, request, requestBlob, requestText, openRealtime, logout, close };
}
