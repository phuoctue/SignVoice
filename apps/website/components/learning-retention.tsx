"use client";
import { useT } from "../lib/i18n/client";


import {AppLink} from './app-link';
import {useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {decodeRetention} from '../lib/learning-retention';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import './learning-retention.css';

export function RetentionSummary({value, editHref}: {value: unknown; editHref?: string}) {
  const t = useT("app");
  const data = decodeRetention(value);
  if (!data) return null;
  const {weekly, streak} = data;
  const ratio = Math.min(1, weekly.done / weekly.target);
  const unit = weekly.unit === 'words' ? t("words") : t("minutes");
  return <section className="retention-card" aria-label={t("weeklyGoal")}>
    <div className="retention-ring" role="progressbar" aria-label={t("weeklyProgress", { done: weekly.done, target: weekly.target, unit })}
      aria-valuemin={0} aria-valuemax={weekly.target} aria-valuenow={Math.min(weekly.done, weekly.target)}>
      <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" pathLength="100" strokeDasharray={`${ratio * 100} 100`} /></svg>
      <strong>{Math.round(ratio * 100)}%</strong>
    </div>
    <div className="retention-copy"><h3>{t("weeklyGoal")}</h3><p>{weekly.done}/{weekly.target} {unit} · {t("streakDays", { days: streak.days })}</p></div>
    {editHref && <AppLink href={editHref} className="retention-edit" aria-label={t("editWeeklyGoal")}>{t("edit")}</AppLink>}
    {streak.milestone && <p role="status" className="retention-milestone">{t("streakMilestone", { days: streak.milestone })}</p>}
    {ratio === 1 && <p role="status">{t("youHaveCompletedYourWeeklyGoal")}</p>}
  </section>;
}

export function RetentionSettings() {
  const t = useT("app");
  const {request} = useAppAccount();
  const page = useLearningPage('/api/v1/learning/retention', decodeRetention);
  const [unit, setUnit] = useState<'words' | 'minutes'>();
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save() {
    const amount = Number(target || page.data?.weekly.target);
    if (!Number.isInteger(amount) || amount < 1 || amount > 2000) {setMessage(t("chooseAGoalFrom1To2000")); return;}
    setBusy(true); setMessage('');
    try {
      await request('/api/v1/learning/weekly-goal', value => value === undefined ? undefined : true,
        {method: 'PATCH', body: {unit: unit ?? page.data?.weekly.unit, target: amount}});
      page.reload(); setMessage(t("weeklyGoalSaved"));
    } catch {setMessage(t("unableToSavePleaseTryAgain"));}
    finally {setBusy(false);}
  }
  return <section className="account-prefs retention-settings" aria-label={t("weeklyGoalSettings")}>
    <h3>{t("weeklyGoal")}</h3>
    <p className="account-muted">{t("chooseTheNumberOfWordsOrMinutes")}</p>
    <details className="settings-details"><summary>{t("details")}</summary><p>{t("weeklyMinutes")}</p><p>{t("retentionRules")}</p></details>
    <RetentionSummary value={page.data} />
    {page.failed && <p role="alert">{t("unableToLoadYourWeeklyGoal")} <button type="button" onClick={page.reload}>{t("tryAgain")}</button></p>}
    {page.data && <>
      <label className="retention-field"><span>{t("weeklyGoalUnit")}</span><select value={unit ?? page.data.weekly.unit} disabled={busy} onChange={event => setUnit(event.target.value as 'words' | 'minutes')}><option value="words">{t("words2")}</option><option value="minutes">{t("minutes2")}</option></select></label>
      <label className="retention-field"><span>{t("weeklyGoal")}</span><input type="number" min={1} max={2000} step={1} value={target || page.data.weekly.target} disabled={busy} onChange={event => setTarget(event.target.value)} /></label>
      <Button disabled={busy} onClick={() => void save()}>{busy ? t("saving") : t("saveWeeklyGoal")}</Button>
    </>}
    <p role="status">{message}</p>
  </section>;
}
