"use client";

import {useState} from 'react';
import {Award, Copy, Gift} from 'lucide-react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {record} from '../lib/auth-session';
import {decodeRewards, milestoneProgress, type EarnedReward} from '../lib/rewards';
import './rewards.css';

function Voucher({grant}: {grant: EarnedReward}) {
  const {request} = useAppAccount();
  const [code, setCode] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function reveal() {
    setBusy(true); setMessage('');
    try {
      const result = await request(`/api/v1/rewards/${grant.id}/reveal`, value => {
        const code = record(value)?.code; return typeof code === 'string' ? code : undefined;
      }, {method: 'POST', body: {}});
      setCode(result);
    } catch {setMessage('Chưa mở được mã. Hãy thử lại.');} finally {setBusy(false);}
  }
  async function copy() {try {await navigator.clipboard.writeText(code); setMessage('Đã sao chép.');} catch {setMessage('Chọn mã để sao chép thủ công.');}}
  return <div className="reward-voucher">
    {code ? <><code>{code}</code><Button variant="outline" aria-label={`Sao chép mã ${grant.name}`} onClick={() => void copy()}><Copy size={16} aria-hidden="true" />Sao chép</Button></>
      : <Button variant="outline" disabled={busy} onClick={() => void reveal()}>{busy ? 'Đang mở…' : 'Xem mã ưu đãi'}</Button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
function RewardsContent() {
  const {request} = useAppAccount();
  const page = useLearningPage('/api/v1/rewards', decodeRewards);
  const [dismissed, setDismissed] = useState<string[]>([]), [message, setMessage] = useState('');
  if (page.failed) return <section aria-label="Phần thưởng"><p role="alert">Chưa tải được phần thưởng.</p><Button onClick={page.reload}>Thử lại</Button></section>;
  if (!page.data) return <p role="status">Đang tải phần thưởng…</p>;
  if (!page.data.enabled) return <p>Phần thưởng đang tạm tắt.</p>;
  const data = page.data, progress = milestoneProgress(data);
  const fresh = data.grants.filter(grant => !grant.seen && !dismissed.includes(grant.id));
  async function acknowledge() {
    try {
      for (const grant of fresh) await request(`/api/v1/rewards/${grant.id}/seen`, value => record(value), {method: 'POST', body: {}});
      setDismissed(previous => [...previous, ...fresh.map(grant => grant.id)]);
    } catch {setMessage('Chưa lưu được. Hãy thử lại.');}
  }
  return <section className="rewards" aria-label="Phần thưởng">
    <header className="rewards-heading"><Award aria-hidden="true" /><div><h3>Phần thưởng</h3><p>Chuỗi hiện tại: {data.streakDays} ngày</p></div></header>
    {fresh.length > 0 && <div className="reward-celebration" role="status"><Gift aria-hidden="true" /><div><strong>Bạn đã nhận {fresh.length} phần thưởng!</strong><p>{fresh.map(grant => grant.name).join(' · ')}</p><Button variant="outline" onClick={() => void acknowledge()}>Tuyệt vời!</Button></div></div>}
    {message && <p role="status">{message}</p>}
    {data.next && <div className="reward-next"><div className="reward-ring" role="progressbar" aria-label={`Tiến độ ${data.next.name}`} aria-valuemin={0} aria-valuemax={data.next.threshold} aria-valuenow={Math.min(data.streakDays, data.next.threshold)}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" /><circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={`${progress.ratio * 100} 100`} /></svg><strong>{data.streakDays}</strong>
    </div><p>Còn <strong>{progress.remaining} ngày</strong> để nhận {data.next.name}</p></div>}
    {data.grants.length ? <ul className="reward-grid">{data.grants.map(grant => <li key={grant.id} className="reward-earned">
      <span className="reward-icon" aria-hidden="true">{grant.icon}</span><strong>{grant.name}</strong><p>{grant.description}</p>
      {grant.kind === 'TITLE' && <small>Danh hiệu</small>}{grant.kind === 'VOUCHER_CODE' && <Voucher grant={grant} />}
    </li>)}</ul> : <p>Học đều mỗi ngày để nhận phần thưởng đầu tiên.</p>}
  </section>;
}
export function RewardsPanel() {return useAppAccount().isGuest ? <p>Đăng nhập để nhận phần thưởng học tập.</p> : <RewardsContent />;}
