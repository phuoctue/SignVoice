import { authMessage, type AuthMode } from "./auth-rules.ts";
import { record } from "./auth-session.ts";
import { markNewAccount } from "./first-run.ts";
import type { Locale } from "./i18n/types.ts";

type Operation = AuthMode | "oauth";
const endpoints: Record<Operation, string> = {
  login: "login", register: "register", forgot: "forgot-password", oauth: "oauth/complete",
};

export class AuthRequestError extends Error {
  readonly status: number;
  readonly data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export const browserRequest: RequestInit = {
  cache: "no-store",
  credentials: "same-origin",
  mode: "same-origin",
  redirect: "error",
};

export async function requestAuth(operation: Operation, body: object, locale: Locale = "vi") {
  let response: Response;
  try {
    response = await fetch(`/api/v1/auth/${endpoints[operation]}`, {
      ...browserRequest,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthRequestError(authMessage(operation, 0, "NETWORK_ERROR", undefined, locale), 0);
  }
  const payload = record(await response.json().catch(() => null));
  const data = record(payload?.data);
  if (response.ok && payload?.success === true && data) {
    if (operation === "register" && data.loginRequired === true && typeof window !== "undefined") {
      try { markNewAccount(window.localStorage, data.user); } catch { /* Optional onboarding never blocks registration. */ }
    }
    return data;
  }
  const code = record(payload?.error)?.code;
  throw new AuthRequestError(
    authMessage(operation, response.status, typeof code === "string" ? code : undefined, response.headers.get("Retry-After"), locale),
    response.status, data,
  );
}

export async function oauthProviders(signal: AbortSignal) {
  const response = await fetch("/api/v1/auth/oauth/providers", { ...browserRequest, signal });
  const payload = record(await response.json());
  const data = record(payload?.data);
  if (!response.ok || payload?.success !== true || typeof data?.google !== "boolean") {
    throw new Error("OAuth availability is unavailable");
  }
  return { google: data.google };
}
