"use client";

import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, type InputHTMLAttributes, useEffect, useId, useRef, useState } from "react";
import { AuthRequestError } from "../lib/auth-api";
import { authMessage, type FieldErrors, validateAuth } from "../lib/auth-rules";
import { AppHeaderContent } from "./app-shell";
import { useGuest } from "./guest-area";
import { Button } from "./ui-app/button";

function Field({ label, error, secret = false, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; secret?: boolean }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <div className="guest-field">
    <label htmlFor={id}>{label}</label>
    <div>
      <input id={id} required aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
        {...input} type={secret && !visible ? "password" : input.type ?? "text"} />
      {secret && <Button variant="ghost" type="button" size="icon" disabled={input.disabled} aria-pressed={visible}
        aria-label={`${visible ? "Ẩn" : "Hiện"} ${label.toLocaleLowerCase("vi")}`} onClick={() => setVisible(!visible)}><Icon aria-hidden="true" /></Button>}
    </div>
    {error && <small id={`${id}-error`}>{error}</small>}
  </div>;
}

/** Registers over the current guest: converts while the server allows it, otherwise creates an unrelated account. */
export default function GuestConvert() {
  const guest = useGuest();
  const { trial, loading, failed, unknown, busy } = guest;
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const verified = trial !== undefined && !failed && !unknown;
  const convertible = guest.allows("convert");
  // Keeps the chosen operation on screen while it is running or a status read is in flight.
  const [converting, setConverting] = useState(true);
  useEffect(() => { if (verified && !loading && !busy) setConverting(convertible); }, [verified, loading, busy, convertible]);

  useEffect(() => {
    const clear = () => form.current?.reset();
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading || !verified) return;
    const element = event.currentTarget;
    const fields = new FormData(element);
    const get = (name: string) => String(fields.get(name) ?? "");
    const input = {
      email: get("email"), password: get("password"), displayName: get("displayName"),
      confirmation: get("confirmation"), accepted: fields.get("accepted") === "on",
    };
    const result = validateAuth("register", input);
    setMessage("");
    if (!result.body) {
      setErrors(result.errors);
      const first = element.elements.namedItem(Object.keys(result.errors)[0]);
      if (first instanceof HTMLInputElement) first.focus();
      return;
    }
    setErrors({});
    const body = { email: result.body.email, password: input.password, displayName: input.displayName.trim() };
    try {
      if (converting) {
        const rejected = await guest.convert(body);
        setErrors(rejected?.errors ?? {});
        setMessage(rejected?.message ?? "");
      } else await guest.registerFresh(body);
    } catch (error) {
      setMessage(error instanceof AuthRequestError ? error.message : authMessage("register", 0));
    } finally {
      for (const name of ["password", "confirmation"]) {
        const field = element.elements.namedItem(name);
        if (field instanceof HTMLInputElement) field.value = "";
      }
    }
  }

  const disabled = busy || !verified;
  const clear = (name: keyof FieldErrors) => () => setErrors((previous) => ({ ...previous, [name]: undefined }));
  const title = converting ? "Chuyển thành tài khoản" : "Tạo tài khoản";
  return <div className="account-page guest-convert" data-testid="guest-convert-page" data-mode={converting ? "convert" : "fresh"}>
    <AppHeaderContent title={title} />
    <form ref={form} className="account-card" method="post" noValidate onSubmit={submit} aria-busy={busy}>
      <h2>{title}</h2>
      <p>{converting
        ? "Giữ lại bài học, tiến độ, từ cá nhân, bộ sưu tập và yêu thích của bạn. Sau khi chuyển, hãy đăng nhập bằng email vừa tạo."
        : "Tài khoản mới này không khôi phục hay nhận dữ liệu khách. Dữ liệu khách không tự bị xóa; bỏ dữ liệu cần xác nhận riêng."}</p>
      {!verified && !loading && !busy && <div role="status">
        <p>Chưa xác minh được trạng thái dữ liệu khách. Kiểm tra lại trước khi đăng ký.</p>
        {guest.message && <p>{guest.message}</p>}
        <Button type="button" variant="outline" data-testid="guest-convert-check" onClick={() => void guest.reload()}>Kiểm tra trạng thái khách</Button>
      </div>}
      <Field label="Họ và tên" name="displayName" autoComplete="name" placeholder="Nguyễn Văn A" disabled={disabled} error={errors.displayName} onChange={clear("displayName")} />
      <Field label="Email" name="email" type="email" autoComplete="username" placeholder="email@example.com" disabled={disabled} error={errors.email} onChange={clear("email")} />
      <Field label="Mật khẩu" name="password" secret autoComplete="new-password" placeholder="Tối thiểu 8 ký tự" disabled={disabled} error={errors.password} onChange={clear("password")} />
      <Field label="Xác nhận mật khẩu" name="confirmation" secret autoComplete="new-password" placeholder="Nhập lại mật khẩu" disabled={disabled} error={errors.confirmation} onChange={clear("confirmation")} />
      <label className="guest-check">
        <input type="checkbox" name="accepted" defaultChecked disabled={disabled} aria-invalid={Boolean(errors.accepted)} onChange={clear("accepted")} />
        <span>Tôi đồng ý với Điều khoản dịch vụ và Chính sách quyền riêng tư.</span>
      </label>
      {errors.accepted && <p role="alert">{errors.accepted}</p>}
      {message && <p role="alert" data-testid="guest-convert-error">{message}</p>}
      {(busy || loading) && <div className="lib-progress" role="progressbar" aria-label="Đang kiểm tra với máy chủ" />}
      <Button type="submit" disabled={disabled || loading} data-testid="guest-convert-submit">Tạo tài khoản</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={guest.login}>Tôi đã có tài khoản</Button>
    </form>
  </div>;
}
