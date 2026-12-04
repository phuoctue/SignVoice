"use client";

import {AppLink} from './app-link';
import {useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {decodeRetention, RETENTION_RULES, WEEKLY_MINUTES_COPY} from '../lib/learning-retention';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import './learning-retention.css';

export function RetentionSummary({value, editHref}: {value: unknown; editHref?: string}) {
  const data = decodeRetention(value);
  if (!data) return null;
  const {weekly, streak} = data;
  const ratio = Math.min(1, weekly.done / weekly.target);
  const unit = weekly.unit === 'words' ? 'từ' : 'phút';
  return <section className="retention-card" aria-label="Mục tiêu tuần">
    <div className="retention-ring" role="progressbar" aria-label={`Mục tiêu tuần: ${weekly.done}/${weekly.target} ${unit}`}
      aria-valuemin={0} aria-valuemax={weekly.target} aria-valuenow={Math.min(weekly.done, weekly.target)}>
      <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" pathLength="100" strokeDasharray={`${ratio * 100} 100`} /></svg>
      <strong>{Math.round(ratio * 100)}%</strong>
    </div>
    <div className="retention-copy"><h3>Mục tiêu tuần</h3><p>{weekly.done}/{weekly.target} {unit} · Chuỗi {streak.days} ngày</p></div>
    {editHref && <AppLink href={editHref} className="retention-edit" aria-label="Sửa mục tiêu tuần">Sửa</AppLink>}
    {streak.milestone && <p role="status" className="retention-milestone">Bạn đã học liên tiếp {streak.milestone} ngày. Mỗi lần học đều là một bước tiến!</p>}
    {ratio === 1 && <p role="status">Bạn đã hoàn thành mục tiêu tuần!</p>}
  </section>;
}

export function RetentionSettings() {
  const {request} = useAppAccount();
  const page = useLearningPage('/api/v1/learning/retention', decodeRetention);
  const [unit, setUnit] = useState<'words' | 'minutes'>();
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save() {
    const amount = Number(target || page.data?.weekly.target);
    if (!Number.isInteger(amount) || amount < 1 || amount > 2000) {setMessage('Chọn mục tiêu từ 1 đến 2000.'); return;}
    setBusy(true); setMessage('');
    try {
      await request('/api/v1/learning/weekly-goal', value => value === undefined ? undefined : true,
        {method: 'PATCH', body: {unit: unit ?? page.data?.weekly.unit, target: amount}});
      page.reload(); setMessage('Đã lưu mục tiêu tuần.');
    } catch {setMessage('Chưa lưu được. Hãy thử lại.');}
    finally {setBusy(false);}
  }
  return <section className="account-prefs retention-settings" aria-label="Cài đặt mục tiêu tuần">
    <h3>Mục tiêu tuần</h3>
    <p className="account-muted">Chọn số từ hoặc phút học mỗi tuần.</p>
    <details className="settings-details"><summary>Chi tiết</summary><p>{WEEKLY_MINUTES_COPY}</p><p>{RETENTION_RULES}</p></details>
    <RetentionSummary value={page.data} />
    {page.failed && <p role="alert">Chưa tải được mục tiêu tuần. <button type="button" onClick={page.reload}>Thử lại</button></p>}
    {page.data && <>
      <label className="retention-field"><span>Đơn vị mục tiêu tuần</span><select value={unit ?? page.data.weekly.unit} disabled={busy} onChange={event => setUnit(event.target.value as 'words' | 'minutes')}><option value="words">Từ</option><option value="minutes">Phút</option></select></label>
      <label className="retention-field"><span>Mục tiêu tuần</span><input type="number" min={1} max={2000} step={1} value={target || page.data.weekly.target} disabled={busy} onChange={event => setTarget(event.target.value)} /></label>
      <Button disabled={busy} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu mục tiêu tuần'}</Button>
    </>}
    <p role="status">{message}</p>
  </section>;
}
