"use client";

import {useState} from 'react';
import {Award, Copy} from 'lucide-react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {record} from '../lib/auth-session';
import {decodeRewards, milestoneProgress, type EarnedReward} from '../lib/rewards';
import {FramePreview} from './reward-cosmetics';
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
  const [equipping, setEquipping] = useState(false);
  const [message, setMessage] = useState('');
  if (page.failed) return <section aria-label="Phần thưởng"><p role="alert">Chưa tải được phần thưởng.</p><Button onClick={page.reload}>Thử lại</Button></section>;
  if (!page.data) return <p role="status">Đang tải phần thưởng…</p>;
  if (!page.data.enabled) return <p>Phần thưởng đang tạm tắt.</p>;
  const data = page.data, progress = milestoneProgress(data), catalog = (data.catalog ?? []).filter(item=>item.condition === 'STREAK_DAYS' || !item.condition);
  async function equip(grant: EarnedReward) {
    setEquipping(true); setMessage('');
    try {
      await request(`/api/v1/rewards/${grant.id}/equip`, value => record(value), {method:'POST',body:{equipped: !grant.equipped}});
      page.reload(); window.dispatchEvent(new Event('signvoice:rewards-equipped'));
      setMessage(grant.equipped ? 'Đã tháo trang bị.' : 'Đã trang bị cho hồ sơ.');
    } catch {setMessage('Chưa trang bị được. Hãy thử lại.');} finally {setEquipping(false);}
  }
  return <section className="rewards" aria-label="Phần thưởng">
    <header className="rewards-heading"><Award aria-hidden="true" /><div><h2>Phần thưởng</h2><p>Chuỗi hiện tại: {data.streakDays} ngày</p></div></header>
    {message && <p role="status">{message}</p>}
    {data.next && <div className="reward-next"><div className="reward-ring" role="progressbar" aria-label={`Tiến độ ${data.next.name}`} aria-valuemin={0} aria-valuemax={data.next.threshold} aria-valuenow={Math.min(data.streakDays, data.next.threshold)}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" /><circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={`${progress.ratio * 100} 100`} /></svg><strong>{data.streakDays}</strong>
    </div><p>Còn <strong>{progress.remaining} ngày</strong> để nhận {data.next.name}</p></div>}
    {catalog.length > 0 && <div className="reward-roadmap"><h2>Hành trình một năm</h2><p>Mỗi mốc mở thêm huy hiệu, danh hiệu, khung và ảnh đại diện.</p><ol>{Array.from(new Set(catalog.map(item => item.threshold))).sort((a,b) => a-b).map(days => {
      const items=catalog.filter(item => item.threshold === days);
      const earned=items.filter(item => data.grants.some(grant => grant.definitionId === item.id));
      const next=items.some(item => item.id === data.next?.id);
      return <li key={days} className={earned.length === items.length ? 'is-earned' : next ? 'is-next' : 'is-locked'} aria-current={next ? 'step' : undefined}>
        <div className="reward-milestone-heading"><strong>{days === 365 ? '1 năm · 365 ngày' : `${days} ngày`}</strong><span>{earned.length === items.length ? 'Đã đạt' : next ? `Còn ${Math.max(0,days-data.streakDays)} ngày` : 'Chưa mở khóa'}</span></div>
        <div className="reward-milestone-items">{items.map(item => <span key={item.id} title={item.name}><FramePreview styleKey={item.frameStyle} icon={item.icon} avatarKey={item.avatarKey} /><span>{item.name}</span></span>)}</div>
      </li>;
    })}</ol></div>}
    <h2>Bộ sưu tập của bạn · {data.grants.length}</h2>
    {data.grants.length ? <ul className="reward-grid">{data.grants.map(grant => <li key={grant.id} className="reward-earned">
      <FramePreview styleKey={grant.frameStyle} icon={grant.icon} avatarKey={grant.avatarKey} /><strong>{grant.name}</strong><p>{grant.description}</p><p>{grant.message}</p>
      {['TITLE','AVATAR_FRAME','AVATAR_PICTURE'].includes(grant.kind) && <Button variant={grant.equipped ? 'default' : 'outline'} disabled={equipping} aria-pressed={grant.equipped === true} onClick={() => void equip(grant)}>{grant.equipped ? 'Đang dùng · Tháo' : 'Trang bị'}</Button>}{grant.kind === 'VOUCHER_CODE' && <Voucher grant={grant} />}
    </li>)}</ul> : <p>Học đều mỗi ngày để nhận phần thưởng đầu tiên.</p>}
  </section>;
}
export function RewardsPanel() {return useAppAccount().isGuest ? <p>Đăng nhập để nhận phần thưởng học tập.</p> : <RewardsContent />;}
