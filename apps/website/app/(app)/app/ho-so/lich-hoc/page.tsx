"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { LearningError } from "../../tu-dien/learn-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading } from "../account-ui";
import { Switch } from "../preferences";

type Reminder = { enabled: boolean; time: string; days: number[]; timezone: string };
const allDays = [1, 2, 3, 4, 5, 6, 7];
const two = (value: number) => String(value).padStart(2, "0");

function decodeReminder(value: unknown): Reminder | undefined {
  const row = record(value);
  if (!row) return;
  const raw = record(row.studyReminder);
  const hour = typeof raw?.hour === "number" && raw.hour >= 0 && raw.hour <= 23 ? raw.hour : 19;
  const minute = typeof raw?.minute === "number" && raw.minute >= 0 && raw.minute <= 59 ? raw.minute : 0;
  const days = Array.isArray(raw?.weekdays) ? raw.weekdays.filter((day): day is number => Number.isInteger(day) && day >= 1 && day <= 7) : allDays;
  return { enabled: raw?.enabled === true, time: `${two(hour)}:${two(minute)}`, days: [...new Set(days)].sort(), timezone: typeof raw?.timezone === "string" ? raw.timezone : "Asia/Ho_Chi_Minh" };
}

const same = (a: Reminder, b: Reminder) => a.enabled === b.enabled && a.time === b.time && a.days.join() === b.days.join();

export default function StudyReminderPage() {
  const { request } = useAppAccount();
  const page = useLearningPage("/api/v1/users/settings", decodeReminder);
  const [saved, setSaved] = useState<Reminder>();
  const [draft, setDraft] = useState<Reminder>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const loaded = saved ?? page.data;
  useEffect(() => { if (page.data) setDraft((current) => current ?? page.data); }, [page.data]);
  const changed = Boolean(loaded && draft && !same(loaded, draft));

  async function save() {
    if (!draft || saving) return;
    if (draft.enabled && draft.days.length === 0) { setError("Chọn ít nhất một ngày học."); return; }
    const [hour, minute] = draft.time.split(":").map(Number);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) { setError("Chọn giờ học hợp lệ."); return; }
    setSaving(true);
    setError("");
    try {
      const weekdays = draft.days.length ? draft.days : allDays;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || draft.timezone;
      const updated = await request("/api/v1/users/settings", decodeReminder, { method: "PATCH", body: { studyReminder: { enabled: draft.enabled, hour, minute, weekdays, timezone } } });
      if (updated) { setSaved(updated); setDraft(updated); }
      notify.success("Đã lưu lịch học.");
    } catch {
      setError("Chưa lưu được. Hãy thử lại.");
    } finally {
      setSaving(false);
    }
  }

  const toggle = (day: number) => setDraft((current) => current && { ...current, days: current.days.includes(day) ? current.days.filter((item) => item !== day) : [...current.days, day].sort() });
  return <div className="account-page account-reminder">
    <AppHeaderContent title="Lịch học" />
    <div className="account-card account-prefs">
    {page.busy && <AccountLoading />}
    {page.failed && <LearningError message="Chưa tải được lịch học. Hãy thử lại." retry={page.reload} />}
    {draft && <>
      <h2>Lịch nhắc học</h2>
      <p>Chọn giờ và ngày bạn muốn được nhắc.</p>
      <Switch id="reminder-enabled" label="Nhắc học theo lịch" hint="Lặp lại vào những ngày được chọn bên dưới." checked={draft.enabled} disabled={saving}
        change={(enabled) => setDraft({ ...draft, enabled })} />
      <div className="account-card">
        <label className="account-slider" htmlFor="reminder-time">Giờ học
          <input id="reminder-time" type="time" value={draft.time} disabled={saving || !draft.enabled} required
            onChange={(event) => setDraft({ ...draft, time: event.currentTarget.value })} />
        </label>
        <fieldset className="account-chips" aria-label="Lặp lại vào">
          {allDays.map((day) => <button key={day} type="button" className="account-chip" aria-pressed={draft.days.includes(day)} disabled={saving || !draft.enabled}
            onClick={() => toggle(day)}>{day === 7 ? "CN" : `T${day + 1}`}</button>)}
        </fieldset>
      </div>
      {error && <p className="hub-error" role="alert">{error}</p>}
      {changed && <p className="account-notice" role="status">Bạn có thay đổi chưa lưu. Bấm “Lưu cài đặt” để áp dụng lịch mới.</p>}
      <p className="account-muted">Lịch được đồng bộ theo tài khoản. Khi đến giờ, chuông trên Web sẽ có lời nhắc trong khoảng 30 giây khi trang đang mở. Android có thể nhắc cả khi ứng dụng đóng.</p>
    </>}
    </div>
    {draft && <div className="account-reminder-save">
      <Button type="button" onClick={() => void save()} disabled={saving}><Check aria-hidden="true" />{saving ? "Đang lưu…" : "Lưu cài đặt"}</Button>
    </div>}
  </div>;
}
