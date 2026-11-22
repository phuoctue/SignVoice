"use client";

import { type FormEvent, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { migratedAppRoute } from "../lib/app-routes";
import { AuthRequestError, oauthProviders, requestAuth } from "../lib/auth-api";
import {
  authMessage, type AuthMode, authUrl, type FieldErrors, legacyDestination, oauthReturnKey, sessionExpired, signedInDestination,
  validateAuth,
} from "../lib/auth-rules";
import { clearSessionHint, finishGuestOperation, guestOperation, hasSessionHint, publishSession } from "../lib/auth-session";
import { ThemeToggle } from "./ui/site-navigation";
import "../app/(auth)/auth.css";

const headings = { login: "Đăng nhập", register: "Tạo tài khoản", forgot: "Quên mật khẩu?" };
const panelTitles: Record<AuthMode, string> = {
  login: "Tiếp tục hành trình cùng SignVoice",
  register: "Tạo tài khoản",
  forgot: "Quên mật khẩu?",
};
const forgotSubtitle = "Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.";
const collectionReturnKey = "signvoice.collection-return";
const guestConsent = "Bạn được dùng thử 10 phút. Đóng ứng dụng không làm dừng hay đặt lại thời gian. Dữ liệu khách được giữ 7 ngày; muốn giữ lâu hơn, hãy tạo tài khoản. Mỗi thiết bị được thử lại sau 24 giờ.";
const TRANSITION_DURATION_MS = 650;

type Provider = "google" | "facebook";
type AuthShellProps = { initialMode: AuthMode; returnTo?: string; expired?: boolean; oauthResult?: string };

function legacyAuth(mode: "login" | "register", returnTo?: string) {
  const legacyReturn = migratedAppRoute(returnTo)?.legacy ?? returnTo;
  const query = legacyReturn ? `?${new URLSearchParams({ returnTo: legacyReturn })}` : "";
  return `/legacy-web#/${mode}${query}`;
}

/** Evaluates Flutter Curves.easeInOutCubic / CSS cubic-bezier(0.645, 0.045, 0.355, 1). */
function easeInOutCubicBezier(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const sampleX = (u: number) => ((3 * 0.645 * (1 - u) + 3 * 0.355 * u) * (1 - u) + u * u) * u;
  const sampleY = (u: number) => ((3 * 0.045 * (1 - u) + 3 * 1.0 * u) * (1 - u) + u * u) * u;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (sampleX(mid) < x) low = mid;
    else high = mid;
  }
  return sampleY((low + high) / 2);
}

function formOpacityForT(t: number): number {
  return Math.min(1, Math.max(0, (Math.abs(t - 0.5) - 0.12) / 0.38));
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.87h5.38c-.23 1.25-.94 2.31-2 3.02v2.51h3.24c1.89-1.74 2.98-4.31 2.98-7.35Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.89.6-2.03.95-3.38.95-2.6 0-4.81-1.76-5.6-4.13H3.05v2.59C4.7 19.76 8.09 22 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.89A5.99 5.99 0 0 1 6.09 12c0-.65.11-1.29.31-1.89V7.52H3.05A9.97 9.97 0 0 0 2 12c0 1.61.38 3.13 1.05 4.48l3.35-2.59Z" />
      <path fill="#EA4335" d="M12 5.98c1.47 0 2.79.51 3.82 1.51l2.87-2.87C16.96 3.01 14.7 2 12 2 8.09 2 4.7 4.24 3.05 7.52l3.35 2.59C7.19 7.74 9.4 5.98 12 5.98Z" />
    </svg>
  );
}

function FacebookMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#1877F2" />
      <path
        fill="#FFFFFF"
        d="M15.65 15.11 16.09 12.22h-2.77v-1.88c0-.79.39-1.56 1.63-1.56h1.26V6.32s-1.14-.19-2.24-.19c-2.29 0-3.78 1.39-3.78 3.9v2.19H7.65v2.89h2.54v6.99a10.2 10.2 0 0 0 3.13 0v-6.99h2.33Z"
      />
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.7 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a16.8 16.8 0 0 1-3.1 4.1M6.6 6.6A16.5 16.5 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.8-1.2" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

function BrandHandMark() {
  return (
    <svg width="36" height="36" viewBox="0 0 128 128" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" aria-hidden="true">
      <path d="M38 84q0-18 18-30M56 35v38M69 44v30M82 52v22M38 84q19 14 39 4M91 70q12 11 5 20M97 95q7 9 1 17" />
    </svg>
  );
}

function ExploreIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <polygon points="15.5 8.5 13.7 13.7 8.5 15.5 10.3 10.3 15.5 8.5" />
    </svg>
  );
}

export function AuthShell({ initialMode, returnTo, expired, oauthResult }: AuthShellProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayMode, setDisplayMode] = useState<AuthMode>(initialMode);
  const [moving, setMoving] = useState(false);
  const [textScaled, setTextScaled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [accepted, setAccepted] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState(expired ? sessionExpired : "");
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof oauthProviders>>>();
  const [providerError, setProviderError] = useState(false);
  const [guestFailed, setGuestFailed] = useState(false);
  const [guestFallback, setGuestFallback] = useState(false);
  const [separate, setSeparate] = useState(false);

  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  const departing = useRef(false);
  const tRef = useRef(initialMode === "register" ? 1 : 0);
  const modeRef = useRef<AuthMode>(initialMode);
  const displayModeRef = useRef<AuthMode>(initialMode);
  const frameRef = useRef(0);
  modeRef.current = mode;

  const isRegistration = mode === "register";
  const isForgot = mode === "forgot";
  const showingRegistration = displayMode === "register";
  const showingForgot = displayMode === "forgot";

  const applyProgress = useCallback((t: number, opacity = formOpacityForT(t)) => {
    tRef.current = t;
    const node = card.current;
    if (!node) return;
    node.style.setProperty("--auth-t", String(t));
    node.style.setProperty("--auth-form-opacity", String(opacity));
  }, []);

  const stopTransition = useCallback((target: AuthMode) => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    const targetT = target === "register" ? 1 : 0;
    applyProgress(targetT, 1);
    displayModeRef.current = target;
    setDisplayMode(target);
    setMoving(false);
  }, [applyProgress]);

  const completeOAuth = useEffectEvent(async (error: string) => {
    if (error) {
      setMessage(authMessage("oauth", 0, error));
      return;
    }
    if (!begin()) return;
    try {
      const data = await requestAuth("oauth", {});
      if (!departing.current) handoff(data.user);
    } catch (error) {
      if (!departing.current) setMessage(error instanceof AuthRequestError ? error.message : authMessage("oauth", 0));
    } finally {
      end();
    }
  });

  useEffect(() => {
    if (initialMode === "forgot") return;
    if (oauthResult === undefined) {
      try {
        window.sessionStorage.removeItem(oauthReturnKey);
      } catch { /* The OAuth return hint is optional. */ }
    }
    try {
      if (oauthResult !== undefined && window.sessionStorage.getItem(oauthReturnKey) === (returnTo ?? "")) {
        window.sessionStorage.removeItem(oauthReturnKey);
        window.history.replaceState(null, "", authUrl("login", returnTo));
        void completeOAuth(oauthResult);
      } else if (hasSessionHint(window.localStorage)) {
        window.location.replace(initialMode === "login" ? signedInDestination(returnTo) : legacyAuth(initialMode, returnTo));
        return;
      }
    } catch {
      setMessage("Trình duyệt không cho phép lưu phiên. Hãy cho phép lưu dữ liệu hoặc mở trang đăng nhập Flutter.");
      setGuestFallback(true);
    }
    const controller = new AbortController();
    void oauthProviders(controller.signal).then(setProviders).catch(() => {
      if (!controller.signal.aborted) setProviderError(true);
    });
    return () => controller.abort();
  }, [initialMode, oauthResult, returnTo]);

  useEffect(() => {
    const clearForm = () => {
      departing.current = true;
      form.current?.reset();
    };
    const restoreForm = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pagehide", clearForm);
    window.addEventListener("pageshow", restoreForm);
    return () => {
      window.removeEventListener("pagehide", clearForm);
      window.removeEventListener("pageshow", restoreForm);
    };
  }, []);

  useEffect(() => {
    const checkViewportAndMotion = () => {
      const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const scaled = rootSize / 16 >= 1.6;
      setTextScaled(scaled);
      const desktop = window.innerWidth >= 900 && !scaled;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!desktop || reduced) stopTransition(modeRef.current);
    };
    checkViewportAndMotion();
    const widthQuery = window.matchMedia("(min-width: 900px)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    widthQuery.addEventListener("change", checkViewportAndMotion);
    motionQuery.addEventListener("change", checkViewportAndMotion);
    window.addEventListener("resize", checkViewportAndMotion);
    return () => {
      widthQuery.removeEventListener("change", checkViewportAndMotion);
      motionQuery.removeEventListener("change", checkViewportAndMotion);
      window.removeEventListener("resize", checkViewportAndMotion);
    };
  }, [stopTransition]);

  useEffect(() => () => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
  }, []);

  function runTransition(next: "login" | "register") {
    const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const desktop = window.innerWidth >= 900 && rootSize / 16 < 1.6;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!desktop || reduced) {
      stopTransition(next);
      return;
    }

    if (document.activeElement instanceof HTMLElement && form.current?.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }

    const startT = tRef.current;
    const targetT = next === "register" ? 1 : 0;
    const distance = Math.abs(targetT - startT);
    if (distance < 0.001) {
      stopTransition(next);
      return;
    }

    const duration = TRANSITION_DURATION_MS * distance;
    const startTime = performance.now();
    setMoving(true);

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = easeInOutCubicBezier(progress);
      const currentT = startT + (targetT - startT) * eased;
      applyProgress(currentT);

      const side: "login" | "register" = currentT >= 0.5 ? "register" : "login";
      if (side === next && displayModeRef.current !== side) {
        displayModeRef.current = side;
        setDisplayMode(side);
      }

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        frameRef.current = 0;
        applyProgress(targetT, 1);
        displayModeRef.current = next;
        setDisplayMode(next);
        setMoving(false);
      }
    };

    frameRef.current = requestAnimationFrame(step);
  }

  function continueExistingSession(next: "login" | "register") {
    if (!hasSessionHint(window.localStorage)) return false;
    window.location.replace(next === "login" ? signedInDestination(returnTo) : legacyAuth(next, returnTo));
    return true;
  }

  function switchMode(next: "login" | "register") {
    if (next === mode && !moving) return;
    window.history.replaceState(null, "", authUrl(next, returnTo));
    document.title = `${headings[next]} | SignVoice`;
    setMode(next);
    setErrors({});
    setMessage("");
    setNotice("");
    setGuestFailed(false);
    setGuestFallback(false);
    runTransition(next);
  }

  function clearFieldError(name: keyof FieldErrors) {
    setErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  function begin() {
    if (submitting.current) return false;
    submitting.current = true;
    setBusy(true);
    setErrors({});
    setMessage("");
    setNotice("");
    return true;
  }

  function end() {
    submitting.current = false;
    if (!departing.current) setBusy(false);
  }

  function handoff(user: unknown, guest = false) {
    if (!publishSession(window.localStorage, user)) {
      setMessage("Không thể chuyển phiên đăng nhập. Hãy mở trang đăng nhập Flutter và thử lại.");
      setGuestFallback(true);
      return false;
    }
    try {
      window.sessionStorage.removeItem(collectionReturnKey);
      window.sessionStorage.removeItem(oauthReturnKey);
    } catch { /* Optional OAuth return hints. */ }
    window.location.replace(guest ? legacyDestination(returnTo) : signedInDestination(returnTo));
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const fields = new FormData(event.currentTarget);
    const get = (name: string) => String(fields.get(name) ?? "");
    const result = validateAuth(mode, {
      email: get("email"), password: get("password"), displayName: get("displayName"),
      confirmation: get("confirmation"), accepted,
    });
    if (!result.body) {
      setNotice("");
      setMessage("");
      setErrors(result.errors);
      const first = event.currentTarget.elements.namedItem(Object.keys(result.errors)[0]);
      if (first instanceof HTMLInputElement) first.focus();
      return;
    }
    if (!begin()) return;
    try {
      if (mode !== "forgot" && continueExistingSession(mode)) return;
      const data = await requestAuth(mode, result.body);
      if (departing.current) return;
      if (mode === "login") {
        handoff(data.user);
      } else if (mode === "register") {
        if (data.loginRequired !== true) throw new Error("Registration did not require login");
        clearSessionHint(window.localStorage);
        const password = form.current?.elements.namedItem("password");
        const confirmation = form.current?.elements.namedItem("confirmation");
        if (password instanceof HTMLInputElement) password.value = "";
        if (confirmation instanceof HTMLInputElement) confirmation.value = "";
        setVisible(false);
        setConfirmationVisible(false);
        switchMode("login");
        setNotice("Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.");
      } else {
        setNotice("Nếu email này có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu.");
      }
    } catch (error) {
      if (!departing.current) setMessage(error instanceof AuthRequestError ? error.message : authMessage(mode, 0));
    } finally {
      end();
    }
  }

  function startOAuth(provider: Provider) {
    if (!providers?.[provider] || submitting.current) return;
    if (isRegistration && !accepted) {
      setErrors({ accepted: "Vui lòng đồng ý với điều khoản để tiếp tục." });
      return;
    }
    if (!begin()) return;
    try {
      if (continueExistingSession(isRegistration ? "register" : "login")) return;
      try {
        window.sessionStorage.setItem(oauthReturnKey, returnTo ?? "");
      } catch { /* The legacy callback can still complete when session storage is unavailable. */ }
      window.location.assign(`/api/v1/auth/oauth/${provider}/start`);
    } catch {
      setMessage("Không mở được trang đăng nhập. Vui lòng thử lại.");
      end();
    }
  }

  function openGuest(newOperation: boolean) {
    if (submitting.current) return;
    setSeparate(newOperation);
    dialog.current?.showModal();
  }

  async function startGuest() {
    dialog.current?.close();
    if (!begin()) return;
    setGuestFailed(false);
    setGuestFallback(false);
    try {
      if (continueExistingSession("login")) return;
      const store = window.localStorage;
      let operation: ReturnType<typeof guestOperation>;
      try {
        operation = guestOperation(store, separate);
      } catch {
        setMessage("Không thể xác minh yêu cầu dùng thử đang chờ. Hãy tiếp tục trong Flutter.");
        setGuestFallback(true);
        return;
      }
      try {
        const data = await requestAuth("guest", operation);
        if (departing.current) return;
        finishGuestOperation(store, operation.requestKey);
        handoff(data.user, true);
      } catch (error) {
        if (departing.current) return;
        if (error instanceof AuthRequestError && error.status === 409) {
          finishGuestOperation(store, operation.requestKey, error.data?.nextTrialAvailableAt);
        }
        throw error;
      }
    } catch (error) {
      if (!departing.current) {
        setGuestFailed(true);
        setMessage(error instanceof AuthRequestError ? error.message : authMessage("guest", 0));
      }
    } finally {
      end();
    }
  }

  const fieldError = (name: keyof FieldErrors) => errors[name]
    ? <span id={`auth-error-${name}`} className="auth-field-error">{errors[name]}</span> : null;
  const errorProps = (name: keyof FieldErrors) => ({
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `auth-error-${name}` : undefined,
  });

  return (
    <div className="auth-viewport">
      <div className="auth-backdrop-glow" aria-hidden="true" />
      <a className="skip" href="#noi-dung">Đến nội dung chính</a>
      <header className="site-header auth-header">
        <div className="wrap mast">
          <a className="brand" href="/">
            {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
            <img src="/website-assets/signvoice-mark.svg" width={38} height={38} alt="" />
            <span>SignVoice</span>
          </a>
          <div className="mast-actions">
            <a className="auth-nav-link" href="/tu-dien">Từ điển</a>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="noi-dung" tabIndex={-1} className="auth-shell" data-mode={mode} data-testid="auth-shell">
        <div
          ref={card}
          className={`auth-card${isForgot ? " auth-card-forgot" : ""}${textScaled ? " auth-text-scaled" : ""}`}
        >
          <section className="auth-form-panel" aria-labelledby="auth-heading" inert={moving}>
            <div className="auth-form-inner">
              <div className="auth-form-head">
                {!showingRegistration && (
                  <span className="auth-logo-badge" aria-hidden="true">
                    {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
                    <img src="/website-assets/signvoice-mark.svg" width={28} height={28} alt="" />
                  </span>
                )}
                <h1 id="auth-heading">{panelTitles[displayMode]}</h1>
                {showingForgot && <p className="auth-subtitle">{forgotSubtitle}</p>}
              </div>

              {!isForgot && (
                <div className="auth-mobile-switch" data-testid="auth-mode-tabs">
                  <button
                    type="button"
                    className="auth-mobile-tab"
                    aria-pressed={!isRegistration}
                    disabled={busy}
                    data-testid="auth-tab-login"
                    onClick={() => switchMode("login")}
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    className="auth-mobile-tab"
                    aria-pressed={isRegistration}
                    disabled={busy}
                    data-testid="auth-tab-register"
                    onClick={() => switchMode("register")}
                  >
                    Đăng ký
                  </button>
                </div>
              )}

              {!showingForgot && (
                <>
                  <div className="auth-providers">
                    <div className="auth-provider-row">
                      {(["google", "facebook"] as const).map((provider) => {
                        const name = provider === "google" ? "Google" : "Facebook";
                        const label = `Tiếp tục với ${name}`;
                        const unavailable = providers?.[provider] === false;
                        const unavailableText = `${name} hiện chưa sẵn sàng.`;
                        return (
                          <div key={provider} className="auth-provider-item">
                            <button
                              type="button"
                              className="auth-provider-btn"
                              disabled={busy || !providers?.[provider]}
                              aria-label={label}
                              title={unavailable ? `${label} (${unavailableText})` : label}
                              aria-describedby={unavailable ? `auth-${provider}-unavailable` : undefined}
                              data-testid={`auth-${provider}`}
                              onClick={() => startOAuth(provider)}
                            >
                              {provider === "google" ? <GoogleMark /> : <FacebookMark />}
                            </button>
                            {unavailable && (
                              <span id={`auth-${provider}-unavailable`} className="sr-only">
                                {unavailableText}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {providerError && (
                      <p role="status" className="auth-provider-error">
                        Không tải được trạng thái Google/Facebook. Đăng nhập email vẫn khả dụng.
                      </p>
                    )}
                  </div>
                  <div className="auth-divider" aria-hidden="true"><span>hoặc dùng email</span></div>
                </>
              )}

              <form ref={form} className="auth-form" method="post" noValidate onSubmit={submit} aria-busy={busy} data-testid="auth-form">
                {!isForgot && (
                  <div className="auth-field" hidden={!showingRegistration}>
                    <label htmlFor="auth-name">Tên hiển thị</label>
                    <input
                      id="auth-name"
                      name="displayName"
                      autoComplete="name"
                      placeholder="Nguyễn Văn A"
                      disabled={busy}
                      onChange={() => clearFieldError("displayName")}
                      {...errorProps("displayName")}
                    />
                    {fieldError("displayName")}
                  </div>
                )}
                <div className="auth-field">
                  <label htmlFor="auth-email">Email</label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete={showingForgot ? "email" : "username"}
                    placeholder="email@example.com"
                    required
                    disabled={busy}
                    onChange={() => clearFieldError("email")}
                    {...errorProps("email")}
                  />
                  {fieldError("email")}
                </div>
                {!isForgot && (
                  <>
                    <div className="auth-field">
                      <label htmlFor="auth-password">Mật khẩu</label>
                      <div className="auth-input-wrap">
                        <input
                          id="auth-password"
                          name="password"
                          type={visible ? "text" : "password"}
                          autoComplete={showingRegistration ? "new-password" : "current-password"}
                          placeholder="••••••••"
                          required
                          disabled={busy}
                          onChange={() => clearFieldError("password")}
                          {...errorProps("password")}
                        />
                        <button
                          type="button"
                          className="auth-eye-btn"
                          disabled={busy}
                          aria-controls="auth-password"
                          aria-pressed={visible}
                          aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                          title={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                          onClick={() => setVisible(!visible)}
                          data-testid="auth-show-password"
                        >
                          <EyeIcon open={visible} />
                        </button>
                      </div>
                      {fieldError("password")}
                    </div>
                    <div className="auth-field" hidden={!showingRegistration}>
                      <label htmlFor="auth-confirmation">Nhập lại mật khẩu</label>
                      <div className="auth-input-wrap">
                        <input
                          id="auth-confirmation"
                          name="confirmation"
                          type={confirmationVisible ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Nhập lại mật khẩu"
                          disabled={busy || !showingRegistration}
                          onChange={() => clearFieldError("confirmation")}
                          {...errorProps("confirmation")}
                        />
                        <button
                          type="button"
                          className="auth-eye-btn"
                          disabled={busy}
                          aria-controls="auth-confirmation"
                          aria-pressed={confirmationVisible}
                          aria-label={confirmationVisible ? "Ẩn mật khẩu nhập lại" : "Hiện mật khẩu nhập lại"}
                          title={confirmationVisible ? "Ẩn mật khẩu nhập lại" : "Hiện mật khẩu nhập lại"}
                          onClick={() => setConfirmationVisible(!confirmationVisible)}
                        >
                          <EyeIcon open={confirmationVisible} />
                        </button>
                      </div>
                      {fieldError("confirmation")}
                    </div>
                    <div className="auth-field" hidden={!showingRegistration}>
                      <label className="auth-checkbox">
                        <input
                          type="checkbox"
                          name="accepted"
                          checked={accepted}
                          disabled={busy}
                          onChange={(event) => {
                            setAccepted(event.target.checked);
                            clearFieldError("accepted");
                          }}
                          {...errorProps("accepted")}
                        />
                        <span>Tôi đồng ý với Điều khoản dịch vụ và Chính sách quyền riêng tư.</span>
                      </label>
                      {fieldError("accepted")}
                    </div>
                  </>
                )}

                {displayMode === "login" && (
                  <div className="auth-forgot-row">
                    <a className="auth-link" href={authUrl("forgot", returnTo)}>Quên mật khẩu?</a>
                  </div>
                )}

                {message && <p className="auth-alert auth-alert-error" role="alert" data-testid="auth-error">{message}</p>}
                {notice && <p className="auth-alert auth-alert-success" role="status" data-testid="auth-notice">{notice}</p>}

                <button type="submit" className="button primary auth-submit" disabled={busy} data-testid="auth-submit">
                  {busy && <span className="auth-spinner" aria-hidden="true" />}
                  <span>{showingForgot ? "Gửi yêu cầu đặt lại mật khẩu" : headings[displayMode]}</span>
                </button>
              </form>

              {isForgot ? (
                <a className="auth-link auth-forgot-back" href={authUrl("login", returnTo)}>Về trang đăng nhập</a>
              ) : (
                <>
                  <p className="auth-mobile-text-switch">
                    <span>{showingRegistration ? "Đã có tài khoản?" : "Chưa có tài khoản?"}</span>{" "}
                    <button
                      type="button"
                      className="auth-inline-switch-btn"
                      disabled={busy}
                      data-testid="auth-mobile-text-switch"
                      onClick={() => switchMode(isRegistration ? "login" : "register")}
                    >
                      {showingRegistration ? "Đăng nhập" : "Đăng ký"}
                    </button>
                  </p>
                  <div className="auth-secondary-actions" hidden={showingRegistration}>
                    <button
                      type="button"
                      className="button secondary auth-guest-btn"
                      disabled={busy}
                      data-testid="auth-guest"
                      onClick={() => openGuest(false)}
                    >
                      <ExploreIcon />
                      <span>Khám phá bản dùng thử</span>
                    </button>
                    {guestFailed && (
                      <button type="button" className="auth-text-btn" disabled={busy} onClick={() => openGuest(true)}>
                        Bắt đầu yêu cầu riêng mới (không khôi phục dữ liệu cũ)
                      </button>
                    )}
                  </div>
                  {guestFallback && (
                    <a className="auth-link auth-forgot-back" href={legacyAuth(isRegistration ? "register" : "login", returnTo)}>
                      Mở trang đăng nhập Flutter
                    </a>
                  )}
                  <dialog ref={dialog} className="auth-dialog" aria-labelledby="auth-guest-heading" aria-describedby="auth-guest-consent">
                    <h2 id="auth-guest-heading">
                      {separate ? "Bắt đầu một yêu cầu riêng mới?" : "Dùng thử SignVoice trong 10 phút"}
                    </h2>
                    <p id="auth-guest-consent">
                      {separate && "Bạn đang bỏ việc thử lại yêu cầu cũ chưa rõ kết quả. Yêu cầu mới không khôi phục, chuyển hay xóa dữ liệu của khách cũ và vẫn phải chờ đủ thời gian máy chủ quy định. "}
                      {guestConsent}
                    </p>
                    <div className="auth-dialog-actions">
                      <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>Để sau</button>
                      <button type="button" className="button primary" onClick={startGuest} data-testid="auth-confirm-guest">Vào dùng thử</button>
                    </div>
                  </dialog>
                </>
              )}
            </div>
          </section>

          {!isForgot && (
            <aside className="auth-switch-panel">
              <div className="auth-switch-inner">
                <div className="auth-brand-emblem">
                  <BrandHandMark />
                </div>
                <h2 className="auth-switch-title">
                  {showingRegistration ? "Chào mừng trở lại!" : "Kết nối không khoảng cách"}
                </h2>
                <p className="auth-switch-copy">
                  {showingRegistration
                    ? "Đăng nhập để tiếp tục hành trình học và giao tiếp của bạn."
                    : "Cùng khám phá ngôn ngữ ký hiệu Việt Nam theo nhịp của bạn."}
                </p>
                <button
                  type="button"
                  className="auth-switch-btn"
                  disabled={busy}
                  data-testid="auth-switch"
                  onClick={() => switchMode(isRegistration ? "login" : "register")}
                >
                  {showingRegistration ? "Tôi đã có tài khoản" : "Tạo tài khoản mới"}
                </button>
              </div>
            </aside>
          )}
        </div>
      </main>

      <footer className="auth-footer">
        <div className="wrap auth-footer-inner">
          <div className="auth-footer-copy">
            <span>SignVoice · Học ngôn ngữ ký hiệu Việt Nam.</span>
            <p className="footer-sources">Nguồn video tham khảo: QIPEDC, KhangCN/Video_VSL (Apache 2.0) và namwu/ViSignLanguage-Video (CC BY 4.0).</p>
          </div>
          <nav className="auth-footer-links" aria-label="Liên kết hỗ trợ">
            <a href="/tu-dien">Từ điển</a>
            <a href="/privacy">Quyền riêng tư</a>
            <a href="/data-deletion">Xóa dữ liệu</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
