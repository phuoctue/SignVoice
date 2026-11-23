"use client";

import { Camera, CircleHelp, Download, History, Info, Laptop, Mic, Shield, Trash2, UserMinus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { text } from "../../tu-dien/learn-data";
import { LearningError } from "../../tu-dien/learn-controls";
import { ModalDialog } from "../../tu-dien/library-controls";
import { isObjectId } from "../../tu-dien/library";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading, AccountTile, decodeProfile } from "../account-ui";

function decodeSessions(value: unknown) {
  if (!Array.isArray(value)) return;
  return value.flatMap((raw: unknown) => {
    const row = record(raw);
    if (!isObjectId(row?._id) || row._id.length !== 24) return [];
    return [{ id: row._id, current: row.current === true, device: text(row.deviceInfo), date: text(row.lastUsedAt) }];
  });
}

type Session = NonNullable<ReturnType<typeof decodeSessions>>[number];
const confirmations = {
  history: { title: "Xóa lịch sử?", message: "Toàn bộ hội thoại của tài khoản này sẽ bị xóa trên máy chủ.", label: "Xóa lịch sử" },
  data: { title: "Xóa dữ liệu?", message: "Hội thoại, yêu thích, lịch sử tra cứu, bộ sưu tập, từ riêng, ghi chú, tiến độ học tập, thông báo và cài đặt sẽ bị xóa trên máy chủ. Tài khoản vẫn được giữ.", label: "Xóa dữ liệu" },
  account: { title: "Xóa tài khoản vĩnh viễn?", message: "Tài khoản và dữ liệu cá nhân trên máy chủ sẽ bị xóa. Bạn không thể hoàn tác.", label: "Xóa vĩnh viễn" },
  session: { title: "Thu hồi phiên?", message: "Thiết bị này sẽ phải đăng nhập lại.", label: "Thu hồi" },
} as const;
type Intent = keyof typeof confirmations;

export default function PrivacyPage() {
  const { request, logout } = useAppAccount();
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const [sessions, setSessions] = useState<Session[]>();
  const [panel, setPanel] = useState<{ intent: Intent; id?: string }>();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  const active = panel && confirmations[panel.intent];
  const needsPassword = panel?.intent === "account" && profile.data?.accountType === "LOCAL";

  async function run(operation: (signal: AbortSignal) => Promise<void>, fallback: string) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setError("");
    setMessage("");
    try {
      await operation(controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) setError(record(failure)?.code === "PASSWORD_PROOF_INVALID" ? "Mật khẩu hiện tại không đúng." : fallback);
    } finally {
      if (!controller.signal.aborted) { action.current = null; setPending(false); }
    }
  }

  function open(intent: Intent, id?: string) {
    setError("");
    setMessage("");
    setPassword("");
    setPanel({ intent, id });
  }

  function close() {
    setPanel(undefined);
    setPassword("");
    setError("");
  }

  async function loadSessions(signal: AbortSignal) {
    const updated = await request("/api/v1/users/sessions", decodeSessions, { signal });
    if (!signal.aborted) setSessions(updated);
  }

  async function perform(signal: AbortSignal) {
    if (panel?.intent === "history") {
      await request("/api/v1/conversations", record, { method: "DELETE", signal });
      if (!signal.aborted) setMessage("Đã xóa lịch sử hội thoại.");
    } else if (panel?.intent === "data") {
      await request("/api/v1/users/data", record, { method: "DELETE", body: { confirm: true }, signal });
      if (!signal.aborted) setMessage("Đã xóa dữ liệu trên máy chủ.");
    } else if (panel?.intent === "account" && profile.data) {
      await request("/api/v1/users/account", record, {
        method: "DELETE", signal, body: { confirm: true, ...(needsPassword ? { currentPassword: password } : {}) },
      });
      if (!signal.aborted) { close(); await logout(); }
      return;
    } else if (panel?.intent === "session" && panel.id) {
      const response = await request(`/api/v1/users/sessions/${panel.id}`, record, { method: "DELETE", signal });
      if (signal.aborted) return;
      if (response.revokedCurrent === true) { close(); await logout("/dang-nhap"); return; }
      setSessions((current) => current?.filter((session) => session.id !== panel.id));
      setMessage("Đã thu hồi phiên đăng nhập.");
    }
    if (!signal.aborted) close();
  }

  function exportData() {
    void run(async (signal) => {
      const data = await request("/api/v1/users/data/export", record, { signal });
      if (signal.aborted) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "signvoice-du-lieu-ca-nhan.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Đã chuẩn bị tệp dữ liệu cá nhân.");
    }, "Chưa xuất được dữ liệu. Hãy thử lại.");
  }

  return <div className="account-page account-privacy">
    <AppHeaderContent title="Quyền riêng tư" />
    <div className="account-tile-stack">
      <AccountTile icon={Shield} label="Chính sách quyền riêng tư" href="/privacy" />
      <AccountTile icon={CircleHelp} label="Hướng dẫn xóa dữ liệu" href="/data-deletion" />
    </div>
    <div>
      <p className="account-notice"><Info size={20} strokeWidth={1.85} aria-hidden="true" />
        <span>Camera và microphone chỉ được yêu cầu khi bạn dùng chức năng tương ứng. Camera được xử lý bởi dịch vụ AI; nhận dạng giọng nói có thể dùng dịch vụ của trình duyệt.</span>
      </p>
      <div className="account-tile-stack">
        <AccountTile icon={Camera} label="Camera" href="/app/giao-tiep/ky-hieu-thanh-giong-noi" />
        <AccountTile icon={Mic} label="Microphone" href="/app/giao-tiep/giong-noi-thanh-ky-hieu" />
      </div>
    </div>
    <div className="account-tile-stack">
      <AccountTile icon={Download} label="Xuất dữ liệu cá nhân (JSON)" onClick={exportData} disabled={pending} />
      <AccountTile icon={Laptop} label="Phiên đăng nhập" onClick={() => void run(loadSessions, "Chưa tải được phiên đăng nhập. Hãy thử lại.")} disabled={pending} />
      {sessions?.length === 0 && <p>Không có phiên hoạt động.</p>}
      {sessions?.map((session) => <div className="account-card account-session" key={session.id}>
        <div>
          <strong>{session.current ? "Thiết bị hiện tại" : "Thiết bị khác"}</strong>
          <p>{session.device || "Không rõ trình duyệt"}</p>
          {session.date && <small>{session.date}</small>}
        </div>
        <Button variant="outline" type="button" disabled={pending} onClick={() => open("session", session.id)}>Thu hồi</Button>
      </div>)}
      <AccountTile icon={History} label="Xóa lịch sử hội thoại" onClick={() => open("history")} disabled={pending} />
      <AccountTile icon={Trash2} label="Xóa dữ liệu cá nhân" onClick={() => open("data")} disabled={pending} />
      <AccountTile icon={UserMinus} label="Xóa tài khoản" onClick={() => open("account")} disabled={pending || !profile.data || profile.busy} />
    </div>
    {(profile.busy || pending) && <AccountLoading />}
    {profile.failed && <LearningError message="Chưa tải được thông tin tài khoản. Hãy thử lại." retry={profile.reload} />}
    {!panel && error && <p role="alert" className="hub-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    {active && <ModalDialog open ariaLabel={active.title} onClose={close} canClose={!pending} dismissOnBackdrop={false}
      panelClassName="learn-goal-form account-confirm">
      <h2>{active.title}</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(perform, "Chưa thực hiện được yêu cầu. Hãy thử lại.");
      }}>
        <p>{active.message}</p>
        {needsPassword && <label>Mật khẩu hiện tại<input type="password" autoComplete="current-password" value={password}
          readOnly={pending} required maxLength={128} onChange={(event) => setPassword(event.currentTarget.value)} /></label>}
        {error && <p role="alert" className="hub-error">{error}</p>}
        <div className="learn-dialog-actions">
          <Button variant="ghost" type="button" onClick={close} disabled={pending}>Hủy</Button>
          <Button variant="destructive" type="submit" disabled={pending}>{pending ? "Đang xử lý…" : active.label}</Button>
        </div>
      </form>
    </ModalDialog>}
  </div>;
}
