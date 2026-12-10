"use client";

import { useLocale } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { browserRequest } from "../lib/auth-api";
import { authPaths } from "../lib/auth-rules";
import { record } from "../lib/auth-session";
import { useT } from "../lib/i18n/client";
import { localePath } from "../lib/i18n/types";
import { resetMessage, resetToken, validateNewPassword } from "../lib/reset-password";
import { EyeIcon } from "./auth-shell";

type Status = "checking" | "invalid" | "form" | "done";

export function ResetPasswordShell() {
  const locale = useLocale();
  const t = useT("auth");
  const [status, setStatus] = useState<Status>("checking");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<ReturnType<typeof validateNewPassword>>({});
  const [message, setMessage] = useState("");
  const token = useRef<string>(undefined);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // Strict Mode re-runs this effect after the hash is gone, so keep a token already read.
    token.current = resetToken(window.location.hash) ?? token.current;
    // Drop the secret from the address bar and history as soon as it is read.
    window.history.replaceState(null, "", window.location.pathname);
    setStatus(token.current ? "form" : "invalid");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token.current) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    const found = validateNewPassword(password, String(fields.get("confirmation") ?? ""), locale);
    setErrors(found);
    setMessage("");
    if (found.password || found.confirmation) {
      const name = found.password ? "password" : "confirmation";
      (event.currentTarget.elements.namedItem(name) as HTMLInputElement | null)?.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/auth/reset-password", {
        ...browserRequest, method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.current, newPassword: password }),
      });
      const payload = record(await response.json().catch(() => null));
      if (response.ok && payload?.success === true) {
        token.current = undefined;
        form.current?.reset();
        setStatus("done");
      } else {
        const code = record(payload?.error)?.code;
        setMessage(resetMessage(response.status, typeof code === "string" ? code : undefined, response.headers.get("Retry-After"), locale));
        if (response.status === 400 && code !== "VALIDATION_ERROR") {
          token.current = undefined;
          setStatus("invalid");
        }
      }
    } catch {
      setMessage(resetMessage(0, undefined, undefined, locale));
    } finally {
      setBusy(false);
    }
  }

  const field = (name: "password" | "confirmation", label: string) => (
    <div className="auth-field">
      <label htmlFor={`reset-${name}`}>{label}</label>
      <div className="auth-input-wrap">
        <input id={`reset-${name}`} name={name} type={visible ? "text" : "password"} autoComplete="new-password"
          required disabled={busy} aria-invalid={Boolean(errors[name])}
          aria-describedby={errors[name] ? `reset-error-${name}` : undefined}
          onChange={() => setErrors((current) => ({ ...current, [name]: undefined }))} />
        {name === "password" && (
          <button type="button" className="auth-eye-btn" aria-pressed={visible} disabled={busy}
            aria-label={visible ? t("hidePassword") : t("showPassword")} onClick={() => setVisible(!visible)}>
            <EyeIcon open={visible} />
          </button>
        )}
      </div>
      {errors[name] && <span id={`reset-error-${name}`} className="auth-field-error">{errors[name]}</span>}
    </div>
  );

  return (
    <main id="noi-dung" tabIndex={-1} className="auth-shell" data-mode="forgot" data-testid="reset-shell">
      <div className="auth-card auth-card-forgot">
        <section className="auth-form-panel" aria-labelledby="auth-heading">
          <div className="auth-form-inner">
            <div className="auth-form-head">
              <span className="reset-icon" data-done={status === "done"}>
                <svg aria-hidden="true" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  {status === "done" ? (
                    <><circle cx="12" cy="12" r="9.5" /><path d="m8 12.5 3 3 5-6" /></>
                  ) : (
                    <><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4.5H8" /><rect x="9" y="11" width="6" height="5" rx="1" /><path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" /></>
                  )}
                </svg>
              </span>
              <h1 id="auth-heading">{status === "done" ? t("resetHeadingDone") : t("resetHeadingForm")}</h1>
            </div>
            {status === "checking" && <p className="auth-subtitle" role="status">{t("resetChecking")}</p>}
            {status === "done" && (
              <>
                <p className="auth-alert auth-alert-success" role="status" data-testid="reset-done">
                  {t("resetDoneNotice")}
                </p>
                <a className="button primary auth-submit" href={localePath(authPaths.login, locale)}>{t("resetBackToLogin")}</a>
              </>
            )}
            {status === "invalid" && (
              <>
                <p className="auth-alert auth-alert-error" role="alert" data-testid="reset-invalid">
                  {message || t("resetInvalidLink")}
                </p>
                <a className="button primary auth-submit" href={localePath(authPaths.forgot, locale)}>{t("resetRequestNewLink")}</a>
              </>
            )}
            {status === "form" && (
              <form ref={form} className="auth-form" noValidate onSubmit={submit} aria-busy={busy}>
                <p className="auth-subtitle">{t("resetPolicyHint")}</p>
                {field("password", t("resetNewPasswordLabel"))}
                {field("confirmation", t("resetConfirmPasswordLabel"))}
                {message && <p className="auth-alert auth-alert-error" role="alert">{message}</p>}
                <button type="submit" className="button primary auth-submit" disabled={busy}>
                  {busy && <span className="auth-spinner" aria-hidden="true" />}
                  <span>{busy ? t("resetSaving") : t("resetSubmit")}</span>
                </button>
                <a className="auth-link auth-forgot-back" href={localePath(authPaths.forgot, locale)}>{t("resetRequestNewLink")}</a>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
