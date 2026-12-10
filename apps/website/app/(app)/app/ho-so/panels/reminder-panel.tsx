"use client";
import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";


import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { LearningError } from "../../tu-dien/learn-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading } from "../account-ui";
import { Switch } from "../preferences";
import {RetentionSettings} from '../../../../../components/learning-retention';
import {BrowserReminderPermission} from '../../../../../components/browser-reminder-permission';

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

export function ReminderPanel() {
  const t = useT("app");
  const locale = useLocale();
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
    if (draft.enabled && draft.days.length === 0) { setError(t("chooseAtLeastOneStudyDay")); return; }
    const [hour, minute] = draft.time.split(":").map(Number);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) { setError(t("chooseAValidStudyTime")); return; }
    if (draft.enabled && (hour < 8 || hour >= 22)) {setError(t("chooseAStudyTimeBetween0800")); return;}
    setSaving(true);
    setError("");
    try {
      const weekdays = draft.days.length ? draft.days : allDays;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || draft.timezone;
      const updated = await request("/api/v1/users/settings", decodeReminder, { method: "PATCH", body: { studyReminder: { enabled: draft.enabled, hour, minute, weekdays, timezone } } });
      if (updated) { setSaved(updated); setDraft(updated); }
      notify.success(t("studyScheduleSaved"));
    } catch {
      setError(t("unableToSavePleaseTryAgain"));
    } finally {
      setSaving(false);
    }
  }

  const toggle = (day: number) => setDraft((current) => current && { ...current, days: current.days.includes(day) ? current.days.filter((item) => item !== day) : [...current.days, day].sort() });
  return <div className="account-reminder">
    <RetentionSettings />
    <section className="account-prefs retention-settings" aria-label={t("studyReminderSettings")}>
    <h3>{t("scheduledStudyReminders")}</h3>
    <p className="account-muted">{t("chooseTheStudyTimesAndDaysThat")}</p>
    <details className="settings-details"><summary>{t("details")}</summary><p>{t("quietHours")}</p><BrowserReminderPermission /></details>
    {page.busy && <AccountLoading />}
    {page.failed && <LearningError message={t("unableToLoadYourStudySchedulePlease")} retry={page.reload} />}
    {draft && <div className="account-prefs">
      <Switch id="reminder-enabled" label={t("scheduledStudyReminders")} hint={t("repeatOnTheSelectedDays")} checked={draft.enabled} disabled={saving}
        change={(enabled) => setDraft({ ...draft, enabled })} />
      <label className="account-time-field" htmlFor="reminder-time">
        <span className="account-field-label">{t("studyTime")}</span>
        <input id="reminder-time" type="time" value={draft.time} disabled={saving || !draft.enabled} required
          onChange={(event) => setDraft({ ...draft, time: event.currentTarget.value })} />
      </label>
      <div className="account-field-group">
        <span className="account-field-label">{t("repeatOn")}</span>
        <fieldset className="account-day-grid" aria-label={t("repeatOn")}>
          {allDays.map((day) => <button key={day} type="button" className="account-day-btn" aria-pressed={draft.days.includes(day)} disabled={saving || !draft.enabled}
            onClick={() => toggle(day)}>{new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day)))}</button>)}
        </fieldset>
      </div>
      {error && <p className="hub-error" role="alert">{error}</p>}
      {changed && <p className="account-notice" role="status">{t("youHaveUnsavedChangesSelectSaveSettings")}</p>}
      <Button type="button" className="account-full-btn" onClick={() => void save()} disabled={saving}><Check aria-hidden="true" />{saving ? t("saving") : t("saveSettings")}</Button>
    </div>}
    </section>
  </div>;
}
