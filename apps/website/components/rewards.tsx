"use client";

import { useT } from "../lib/i18n/client";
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
  const c = useT("rewards");
  const {request} = useAppAccount();
  const [code, setCode] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function reveal() {
    setBusy(true); setMessage('');
    try {
      const result = await request(`/api/v1/rewards/${grant.id}/reveal`, value => {
        const code = record(value)?.code; return typeof code === 'string' ? code : undefined;
      }, {method: 'POST', body: {}});
      setCode(result);
    } catch {setMessage(c("unableToRevealTheCodePleaseTryAgain"));} finally {setBusy(false);}
  }
  async function copy() {try {await navigator.clipboard.writeText(code); setMessage(c("copied"));} catch {setMessage(c("selectTheCodeToCopyItManually"));}}
  return <div className="reward-voucher">
    {code ? <><code>{code}</code><Button variant="outline" aria-label={c("copyCodeFor", { name: grant.name })} onClick={() => void copy()}><Copy size={16} aria-hidden="true" />{c("copy")}</Button></>
      : <Button variant="outline" disabled={busy} onClick={() => void reveal()}>{busy ? c("opening") : c("viewVoucherCode")}</Button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
function RewardsContent() {
  const c = useT("rewards");
  const {request} = useAppAccount();
  const page = useLearningPage('/api/v1/rewards', decodeRewards);
  const [equipping, setEquipping] = useState(false);
  const [message, setMessage] = useState('');
  if (page.failed) return <section aria-label={c("rewards")}><p role="alert">{c("unableToLoadRewards")}</p><Button onClick={page.reload}>{c("tryAgain")}</Button></section>;
  if (!page.data) return <p role="status">{c("loadingRewards")}</p>;
  if (!page.data.enabled) return <p>{c("rewardsAreTemporarilyDisabled")}</p>;
  const data = page.data, progress = milestoneProgress(data), catalog = (data.catalog ?? []).filter(item=>item.condition === 'STREAK_DAYS' || !item.condition);
  async function equip(grant: EarnedReward) {
    setEquipping(true); setMessage('');
    try {
      await request(`/api/v1/rewards/${grant.id}/equip`, value => record(value), {method:'POST',body:{equipped: !grant.equipped}});
      page.reload(); window.dispatchEvent(new Event('signvoice:rewards-equipped'));
      setMessage(grant.equipped ? c("unequipped") : c("equippedOnYourProfile"));
    } catch {setMessage(c("unableToEquipPleaseTryAgain"));} finally {setEquipping(false);}
  }
  return <section className="rewards" aria-label={c("rewards")}>
    <header className="rewards-heading"><Award aria-hidden="true" /><div><h2>{c("rewards")}</h2><p>{c("currentStreakCount", {count: data.streakDays})}</p></div></header>
    {message && <p role="status">{message}</p>}
    {data.next && <div className="reward-next"><div className="reward-ring" role="progressbar" aria-label={c("progressFor", { name: data.next.name })} aria-valuemin={0} aria-valuemax={data.next.threshold} aria-valuenow={Math.min(data.streakDays, data.next.threshold)}>
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" /><circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={`${progress.ratio * 100} 100`} /></svg><strong>{data.streakDays}</strong>
    </div><p>{c.rich("remainingToReward", {count: progress.remaining, name: data.next.name, strong: chunks => <strong>{chunks}</strong>})}</p></div>}
    {catalog.length > 0 && <div className="reward-roadmap"><h2>{c("oneYearJourney")}</h2><p>{c("eachMilestoneUnlocksBadgesTitlesFramesAndAvatars")}</p><ol>{Array.from(new Set(catalog.map(item => item.threshold))).sort((a,b) => a-b).map(days => {
      const items=catalog.filter(item => item.threshold === days);
      const earned=items.filter(item => data.grants.some(grant => grant.definitionId === item.id));
      const next=items.some(item => item.id === data.next?.id);
      return <li key={days} className={earned.length === items.length ? 'is-earned' : next ? 'is-next' : 'is-locked'} aria-current={next ? 'step' : undefined}>
        <div className="reward-milestone-heading"><strong>{days === 365 ? c("oneYear365Days") : c("days2", { count: days })}</strong><span>{earned.length === items.length ? c("achieved") : next ? c("daysRemaining", { count: Math.max(0,days-data.streakDays) }) : c("locked")}</span></div>
        <div className="reward-milestone-items">{items.map(item => <span key={item.id} title={item.name}><FramePreview styleKey={item.frameStyle} icon={item.icon} avatarKey={item.avatarKey} /><span>{item.name}</span></span>)}</div>
      </li>;
    })}</ol></div>}
    <h2>{c("yourCollection")} {data.grants.length}</h2>
    {data.grants.length ? <ul className="reward-grid">{data.grants.map(grant => <li key={grant.id} className="reward-earned">
      <FramePreview styleKey={grant.frameStyle} icon={grant.icon} avatarKey={grant.avatarKey} /><strong>{grant.name}</strong><p>{grant.description}</p><p>{grant.message}</p>
      {['TITLE','AVATAR_FRAME','AVATAR_PICTURE'].includes(grant.kind) && <Button variant={grant.equipped ? 'default' : 'outline'} disabled={equipping} aria-pressed={grant.equipped === true} onClick={() => void equip(grant)}>{grant.equipped ? c("equippedRemove") : c("equip")}</Button>}{grant.kind === 'VOUCHER_CODE' && <Voucher grant={grant} />}
    </li>)}</ul> : <p>{c("studyEveryDayToEarnYourFirstReward")}</p>}
  </section>;
}
export function RewardsPanel() {
  const c = useT("rewards");return useAppAccount().isGuest ? <p>{c("signInToEarnLearningRewards")}</p> : <RewardsContent />;}
