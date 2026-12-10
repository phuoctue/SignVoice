"use client";
import { useT } from "../../../../../lib/i18n/client";


import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";

function PasswordField({ label, value, change, disabled, current = false, hint }: {
  label: string; value: string; change: (value: string) => void; disabled: boolean; current?: boolean; hint?: string;
}) {
  const t = useT("app");
  const [visible, setVisible] = useState(false);
  const id = useId();
  const Icon = visible ? EyeOff : Eye;
  return <div className="account-password-field">
    <label htmlFor={id}>{label}</label>
    <div>
      <LockKeyhole className="account-field-icon" size={20} aria-hidden="true" />
      <input id={id} placeholder={label} type={visible ? "text" : "password"} autoComplete={current ? "current-password" : "new-password"} required
        aria-describedby={hint ? `${id}-hint` : undefined} maxLength={128} value={value} readOnly={disabled}
        onChange={(event) => change(event.currentTarget.value)} />
      <Button variant="ghost" type="button" size="icon" disabled={disabled} aria-label={t(visible ? "hidePasswordLabel" : "showPasswordLabel", { label })}
        aria-pressed={visible} onClick={() => setVisible((previous) => !previous)}><Icon aria-hidden="true" /></Button>
    </div>
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>;
}

export function PasswordForm({ accountType }: { accountType: string }) {
  const t = useT("app");
  const { request, logout } = useAppAccount();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  const local = accountType === "LOCAL";
  const google = accountType === "GOOGLE";
  const title = google ? t("createASignInPassword") : t("changePassword");

  async function save() {
    if (action.current || !(local || google)) return;
    if (!/^(?=[\s\S]{8,128}$)(?=[\s\S]*[a-z])(?=[\s\S]*\d)/i.test(password)) {
      setError(t("use8128CharactersIncludingLettersAnd"));
      return;
    }
    if (local && password === current) { setError(t("yourNewPasswordMustDifferFromYour")); return; }
    if (password !== confirmation) { setError(t("passwordsDoNotMatch")); return; }
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError("");
    try {
      await request(google ? "/api/v1/auth/set-password" : "/api/v1/auth/change-password", record, {
        method: "POST", signal: controller.signal, body: google ? { newPassword: password } : { currentPassword: current, newPassword: password },
      });
      if (!controller.signal.aborted) {
        setCurrent(""); setPassword(""); setConfirmation("");
        await logout("/dang-nhap");
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(record(failure)?.code === "AUTH_REAUTHENTICATION_REQUIRED"
        ? t("signOutAndSignInWithGoogle")
        : t("unableToSaveYourPasswordCheckYour"));
    } finally {
      if (!controller.signal.aborted) { action.current = null; setBusy(false); }
    }
  }

  return <form className="account-form account-password" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <h4>{title}</h4>
    <p>{google
      ? t("createAPasswordForYourCurrentGoogle")
      : t("enterYourCurrentPasswordAndYourNew")}</p>
    {local && <PasswordField label={t("currentPassword")} value={current} change={setCurrent} disabled={busy} current />}
    <PasswordField label={t("newPassword")} value={password} change={setPassword} disabled={busy}
      hint={google ? t("use8128CharactersWithLettersAnd") : t("use8128CharactersWithLettersAnd2")} />
    <PasswordField label={t("confirmNewPassword")} value={confirmation} change={setConfirmation} disabled={busy} />
    {error && <p className="hub-error" role="alert">{error}</p>}
    <Button type="submit" disabled={busy}><LockKeyhole aria-hidden="true" />{busy ? t("saving") : google ? title : t("saveNewPassword")}</Button>
  </form>;
}
