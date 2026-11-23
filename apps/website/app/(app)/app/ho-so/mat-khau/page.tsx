"use client";

import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { LearningError } from "../../tu-dien/learn-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading, decodeProfile } from "../account-ui";

function PasswordField({ label, value, change, disabled, current = false, hint }: {
  label: string; value: string; change: (value: string) => void; disabled: boolean; current?: boolean; hint?: string;
}) {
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
      <Button variant="ghost" type="button" size="icon" disabled={disabled} aria-label={`${visible ? "Ẩn" : "Hiện"} ${label.toLocaleLowerCase("vi")}`}
        aria-pressed={visible} onClick={() => setVisible((previous) => !previous)}><Icon aria-hidden="true" /></Button>
    </div>
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>;
}

export default function PasswordPage() {
  const { request, logout } = useAppAccount();
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  const local = profile.data?.accountType === "LOCAL";
  const google = profile.data?.accountType === "GOOGLE";
  const title = google ? "Tạo mật khẩu đăng nhập" : "Đổi mật khẩu";

  async function save() {
    if (action.current || profile.busy || !profile.data || profile.data.isGuest || !(local || google)) return;
    if (!/^(?=[\s\S]{8,128}$)(?=[\s\S]*[a-z])(?=[\s\S]*\d)/i.test(password)) {
      setError("Mật khẩu cần 8–128 ký tự, gồm chữ cái và số.");
      return;
    }
    if (local && password === current) { setError("Mật khẩu mới phải khác mật khẩu hiện tại."); return; }
    if (password !== confirmation) { setError("Mật khẩu nhập lại chưa khớp."); return; }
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
        ? "Hãy đăng xuất rồi đăng nhập lại bằng Google trong vòng 10 phút trước khi tạo mật khẩu."
        : "Chưa lưu được mật khẩu. Hãy kiểm tra thông tin và thử lại.");
    } finally {
      if (!controller.signal.aborted) { action.current = null; setBusy(false); }
    }
  }

  return <div className="account-page account-narrow account-password">
    <AppHeaderContent title={title} />
    {profile.busy && <AccountLoading />}
    {profile.failed && <LearningError message="Chưa tải được thông tin tài khoản. Hãy thử lại." retry={profile.reload} />}
    {profile.data && (profile.data.isGuest || !(local || google)
      ? <p className="account-notice">Tài khoản liên kết quản lý mật khẩu tại nhà cung cấp đăng nhập.</p>
      : <form className="account-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <p>{google
          ? "Tạo mật khẩu cho email Google hiện tại. Google và email/mật khẩu dùng chung tài khoản. Bạn cần đăng nhập Google trong vòng 10 phút và đăng nhập lại sau khi tạo."
          : "Nhập mật khẩu hiện tại và nhập mật khẩu mới hai lần. Sau khi đổi thành công, bạn cần đăng nhập lại trên các thiết bị."}</p>
        {local && <PasswordField label="Mật khẩu hiện tại" value={current} change={setCurrent} disabled={busy} current />}
        <PasswordField label="Mật khẩu mới" value={password} change={setPassword} disabled={busy}
          hint={google ? "Dùng 8–128 ký tự, gồm chữ cái và số." : "Dùng 8–128 ký tự, gồm chữ cái và số, khác mật khẩu hiện tại."} />
        <PasswordField label="Nhập lại mật khẩu mới" value={confirmation} change={setConfirmation} disabled={busy} />
        {error && <p className="hub-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}><LockKeyhole aria-hidden="true" />{busy ? "Đang lưu…" : google ? title : "Lưu mật khẩu mới"}</Button>
      </form>)}
  </div>;
}
