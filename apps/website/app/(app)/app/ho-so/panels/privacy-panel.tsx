"use client";
import { useAppLabel } from "../../../../../lib/i18n/app-label";
import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";


import { CircleHelp, Download, History, Laptop, Shield, Trash2 } from "lucide-react";
import {PermanentAccountDeletion} from '../../../../../components/permanent-account-deletion';
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { clearDisplayPrefs } from "../../../../../lib/display-prefs";
import { LearningError } from "../../tu-dien/learn-controls";
import { text } from "../../tu-dien/learn-data";
import { isObjectId } from "../../tu-dien/library";
import { ModalDialog } from "../../tu-dien/library-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading, AccountTile, decodeProfile } from "../account-ui";
import { formatDeviceLabel, formatSessionTime, maskSessionIp } from "../session-format";

function decodeSessions(value: unknown) {
  if (!Array.isArray(value)) return;
  return value.flatMap((raw: unknown) => {
    const row = record(raw);
    if (!isObjectId(row?._id) || row._id.length !== 24) return [];
    return [{ id: row._id, current: row.current === true, device: text(row.deviceInfo), date: text(row.lastUsedAt), ip: maskSessionIp(text(row.ipAddress)) }];
  });
}

type Session = NonNullable<ReturnType<typeof decodeSessions>>[number];
const confirmations = {
  data: {title: "Xóa dữ liệu học tập và cá nhân?", message: "Xóa yêu thích, hội thoại, lịch sử tra cứu, tiến độ học, ghi chú, bộ sưu tập, thông báo và cài đặt. Không thể hoàn tác. Tài khoản và đăng nhập được giữ; phần thưởng trọn đời được giữ để tránh cấp trùng.", label: "Xóa dữ liệu"},
  history: { title: "Xóa lịch sử?", message: "Chỉ toàn bộ hội thoại của tài khoản này bị xóa trên máy chủ; các dữ liệu khác được giữ nguyên.", label: "Xóa lịch sử" },
  session: { title: "Thu hồi phiên?", message: "Thiết bị này sẽ phải đăng nhập lại.", label: "Thu hồi" },
} as const;
type Intent = keyof typeof confirmations;
const from = encodeURIComponent("/app/ho-so?muc=quyen-rieng-tu");

export function PrivacyPanel() {
  const label = useAppLabel();
  const t = useT("app");
  const locale = useLocale();
  const { request, logout } = useAppAccount();
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const [sessions, setSessions] = useState<Session[]>();
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [panel, setPanel] = useState<{ intent: Intent; id?: string }>();
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  const copy = panel && confirmations[panel.intent];
  const active = copy && { title: label(copy.title), message: label(copy.message), label: label(copy.label) };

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
      if (!controller.signal.aborted) setError(record(failure)?.code === "PASSWORD_PROOF_INVALID" ? t("yourCurrentPasswordIsIncorrect") : fallback);
    } finally {
      if (!controller.signal.aborted) { action.current = null; setPending(false); }
    }
  }

  function open(intent: Intent, id?: string) {
    setConfirmation("");
    setError("");
    setMessage("");
    setPanel({ intent, id });
  }

  function close() {
    setPanel(undefined);
    setError("");
  }

  async function loadSessions(signal: AbortSignal) {
    const updated = await request("/api/v1/users/sessions", decodeSessions, { signal });
    if (!signal.aborted) {
      setSessions(updated);
      setSessionsOpen(true);
    }
  }

  function toggleSessions() {
    if (sessionsOpen) {
      setSessionsOpen(false);
      return;
    }
    void run(loadSessions, t("unableToLoadSessionsPleaseTryAgain"));
  }

  async function perform(signal: AbortSignal) {
    if (panel?.intent === "data") {
      if (confirmation !== "XÓA") return;
      const result = await request("/api/v1/users/data", record, {method: "DELETE", signal, body: {confirm: true}});
      if (!signal.aborted) {
        clearDisplayPrefs();
        delete document.documentElement.dataset.mode;
        document.documentElement.dataset.theme = "default";
        delete document.documentElement.dataset.themeCustom;
        delete document.documentElement.dataset.motif;
        try {
          localStorage.removeItem("signvoice-theme");
          localStorage.removeItem("signvoice-appearance-theme");
          localStorage.removeItem("signvoice-bg-motion");
          localStorage.removeItem("signvoice-theme-resolved");
        } catch { /* Storage may be unavailable. */ }
        window.dispatchEvent(new Event("signvoice:theme-change"));
        window.dispatchEvent(new Event("signvoice:appearance-change"));
        const deleted = record(result.deleted) ?? {};
        const total = Object.values(deleted).reduce<number>((sum, count) => sum + (typeof count === "number" ? count : 0), 0);
        setMessage(t("dataDeletedCount", { count: total }));
      }
    } else if (panel?.intent === "history") {
      await request("/api/v1/conversations", record, { method: "DELETE", signal });
      if (!signal.aborted) setMessage(t("conversationHistoryDeleted"));
    } else if (panel?.intent === "session" && panel.id) {
      const response = await request(`/api/v1/users/sessions/${panel.id}`, record, { method: "DELETE", signal });
      if (signal.aborted) return;
      if (response.revokedCurrent === true) { close(); await logout("/dang-nhap"); return; }
      setSessions((current) => current?.filter((session) => session.id !== panel.id));
      setMessage(t("sessionRevoked"));
    }
    if (!signal.aborted) close();
  }

  async function exportData(signal: AbortSignal) {
    const data = await request("/api/v1/users/data/export", record, {signal, timeoutMs: 65000});
    if (signal.aborted) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}));
    const link = document.createElement("a");
    link.href = url; link.download = `signvoice-personal-data-${new Date().toISOString().slice(0,10)}.json`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(t("personalDataJSONFileDownloaded"));
  }
  return <div className="account-privacy">
    <div className="account-tile-stack">
      <AccountTile icon={Shield} label={t("privacyPolicy")} href={`/privacy?from=${from}`} />
      <AccountTile icon={CircleHelp} label={t("dataDeletionGuide")} href={`/data-deletion?from=${from}`} />
    </div>
    <div className="account-tile-stack">
      <AccountTile icon={Laptop} label={t("sessions")} expanded={sessionsOpen} controls="account-sessions-list"
        onClick={toggleSessions} disabled={pending} />
      {sessionsOpen && <div id="account-sessions-list" className="account-sessions-list">
        {sessions?.length === 0 && <p className="account-hint-note">{t("noActiveSessions")}</p>}
        {sessions?.map((session) => {
          const deviceLabel = label(formatDeviceLabel(session.device));
          const timeLabel = formatSessionTime(session.date, locale);
          return <div className="account-card account-session" key={session.id}>
            <div className="account-session-info">
              <div className="account-session-title">
                <strong title={session.device || undefined}>{deviceLabel}</strong>
                {session.current && <span className="account-badge">{t("current")}</span>}
              </div>
              <small>{t("lastActive")} {timeLabel || (session.current ? t("currentDevice") : t("otherDevice"))}{session.ip && ` · IP: ${session.ip}`}</small>
            </div>
            <Button variant="outline" size="sm" className="account-revoke-btn" type="button" disabled={pending}
              onClick={() => open("session", session.id)}>{t("revoke")}</Button>
          </div>;
        })}
      </div>}
      <AccountTile icon={Download} label={t("exportPersonalData")} onClick={() => void run(exportData, t("unableToExportDataTheDataMay"))} disabled={pending} />
      <p className="account-hint-note">{t("theJSONFileIncludesProgressAndSentence")}</p>
      <AccountTile icon={Trash2} label={t("deleteLearningAndPersonalData2")} tone="danger" onClick={() => open("data")} disabled={pending} />
      <AccountTile icon={History} label={t("deleteConversationHistory")} onClick={() => open("history")} disabled={pending} />
      {profile.data && <PermanentAccountDeletion needsPassword={profile.data.accountType === 'LOCAL'} />}
    </div>
    {(profile.busy || pending) && <AccountLoading />}
    {profile.failed && <LearningError message={t("unableToLoadAccountInformationPleaseTry")} retry={profile.reload} />}
    {!panel && error && <p role="alert" className="hub-error">{error}</p>}
    {message && <p role="status" className="account-status">{message}</p>}
    {active && <ModalDialog open ariaLabel={active.title} onClose={close} canClose={!pending} dismissOnBackdrop={false}
      panelClassName="learn-goal-form account-confirm">
      <h2>{active.title}</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(perform, t("unableToCompleteTheRequestPleaseTry"));
      }}>
        <p>{active.message}</p>
        {panel?.intent === "data" && <label>{t("typeXAToConfirm")}<input value={confirmation} required readOnly={pending} autoComplete="off" aria-invalid={Boolean(error) || undefined} aria-describedby={error ? "privacy-confirm-error" : undefined} onChange={event => setConfirmation(event.currentTarget.value)} /></label>}
        {error && <p id="privacy-confirm-error" role="alert" className="hub-error">{error}</p>}
        <div className="learn-dialog-actions">
          <Button variant="ghost" type="button" onClick={close} disabled={pending}>{t("cancel")}</Button>
          <Button variant="destructive" type="submit" disabled={pending || (panel?.intent === "data" && confirmation !== "XÓA")}>{pending ? t("processing") : active.label}</Button>
        </div>
      </form>
    </ModalDialog>}
  </div>;
}
