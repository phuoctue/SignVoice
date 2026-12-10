"use client";
import { useT } from "../../../../lib/i18n/client";


import { AvatarWithFrame } from "../../../../components/avatar-with-frame";
import { AvatarPicture, useMemberCosmetics } from "../../../../components/reward-cosmetics";
import {useAppAccount} from '../../../../components/app-session-guard';
import {useLearningPage} from '../tu-dien/use-learning-page';
import {decodeRewards} from '../../../../lib/rewards';
import '../../../../components/rewards.css';
import { ChevronRight, type LucideIcon } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { record } from "../../../../lib/auth-session";
import { text } from "../tu-dien/learn-data";
import { isObjectId } from "../tu-dien/library";
import "./account.css";

export const avatarColors = ["#245de9", "#087f75", "#7535d8", "#0a7d3f"] as const;
const avatarPath = /^\/user-media\/avatars\/([a-f\d]{24})\/[a-f\d]{64}\.(?:jpg|png|webp)$/;

export function decodeProfile(value: unknown) {
  const row = record(value);
  const id = row?._id ?? row?.id;
  if (!isObjectId(id) || id.length !== 24 || typeof row?.displayName !== "string") return;
  const avatar = text(row.avatarUrl);
  const match = avatarPath.exec(avatar);
  return {
    id, name: row.displayName, email: text(row.email), avatar: match?.[0] === avatar && match[1] === id ? avatar : "",
    accountType: text(row.accountType), role: text(row.role), isGuest: row.isGuest === true,
    roleLabel: text(row.customRoleName) || (row.role === "ADMIN" ? "Quản trị viên" : row.role === "STAFF" ? "Nhân viên" : "Người dùng"),
  };
}

export function decodeAccountSettings(value: unknown) {
  const row = record(value);
  if (!row) return;
  const color = typeof row.avatarColor === "number" && Number.isInteger(row.avatarColor) && row.avatarColor >= 0 && row.avatarColor < avatarColors.length
    ? row.avatarColor : 0;
  const reminder = record(row.studyReminder);
  const hour = reminder?.hour;
  const minute = reminder?.minute;
  return {
    color, notifications: row.notificationsEnabled !== false,
    reminder: reminder?.enabled === true && typeof hour === "number" && typeof minute === "number"
      ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` : "",
  };
}

export function ProfileAvatar({ name, color, image, preview }: { name: string; color: number; image?: string; preview?: string }) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() || "S";
  const cosmetics = useMemberCosmetics();
  return <span className="reward-appearance">
    <AvatarWithFrame
      avatarSrc={preview || (!cosmetics.picture?.avatarKey ? image : undefined)}
      avatarKey={!preview ? cosmetics.picture?.avatarKey : undefined}
      initial={initial}
      name={name}
      frameStyle={cosmetics.frame?.frameStyle}
      size={72}
      backgroundColor={avatarColors[color]}
      decorative
    />
    {cosmetics.title?.name && <small className="reward-equipped-title">{cosmetics.title.name}</small>}
  </span>;
}

type TileProps = { label: string; icon: ComponentProps<typeof MaterialIcon>["name"] | LucideIcon; tone?: "danger" } &
  (
    | { href: string; onClick?: never; disabled?: never; expanded?: never; controls?: never }
    | { href?: never; onClick: () => void; disabled?: boolean; expanded?: boolean; controls?: string }
  );

export function AccountTile({ label, icon, tone, href, onClick, disabled, expanded, controls }: TileProps) {
  const Icon = typeof icon === "string" ? undefined : icon;
  const className = tone === "danger" ? "account-tile account-tile-danger" : "account-tile";
  const content = <>
    <span className="account-tile-icon">{typeof icon === "string" ? <MaterialIcon name={icon} className="size-6" /> : Icon && <Icon size={20} strokeWidth={1.85} aria-hidden="true" />}</span>
    <span>{label}</span><ChevronRight className="account-tile-chevron" size={18} aria-hidden="true" />
  </>;
  return href ? <AppLink className={className} href={href}>{content}</AppLink>
    : <button className={className} type="button" onClick={onClick} disabled={disabled}
      aria-expanded={expanded} aria-controls={expanded ? controls : undefined}>{content}</button>;
}

export function AccountLoading() {
  const t = useT("app");
  return <div className="lib-progress" role="progressbar" aria-label={t("loading")} />;
}

export function EarnedAvatarPicker(){
  const t = useT("app");
 const {request}=useAppAccount();const rewards=useLearningPage('/api/v1/rewards',decodeRewards);const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function select(key:string){setBusy(true);setError('');try{await request('/api/v1/users/settings',record,{method:'PATCH',body:{avatarPicture:key}});rewards.reload();window.dispatchEvent(new Event('signvoice:rewards-equipped'));}catch{setError(t("unableToChangeYourAvatarPleaseTry"));}finally{setBusy(false);}}
 return <section aria-label={t("earnedAvatars")}><h3>{t("earnedAvatars")}</h3><p>{t("chooseACompanionEarnedThroughYourLearning")}</p>{rewards.failed?<p role="status">{t("unableToLoadAvatars")} <button type="button" onClick={rewards.reload}>{t("tryAgain")}</button></p>:<div className="reward-picture-grid">{rewards.data?.catalog?.filter(item=>item.kind==='AVATAR_PICTURE').map(item=>{const grant=rewards.data?.grants.find(g=>g.definitionId===item.id);const requirement=item.condition==='STREAK_DAYS'?t("streakRequirement", { days: item.threshold }):item.requirement || t("completeYourLearningGoal");const tier=[t("common"),t("rare"),t("epic"),t("legendary")][Math.max(0,Math.min(3,Math.floor((Number(item.avatarKey?.slice(-2) || 1)-1)/6)))];return <button key={item.id} type="button" disabled={!grant||busy} data-locked={!grant} aria-label={`${item.name} · ${tier} · ${grant?t("earned"):requirement}`} title={`${item.name} · ${grant?t("earned"):requirement}`} aria-pressed={grant?.equipped===true} onClick={()=>void select(item.avatarKey || '')}><AvatarPicture avatarKey={item.avatarKey} name={item.name} size={48}/><span className="reward-picture-name">{item.name}</span><small className="reward-picture-tier">{tier}</small></button>;})}</div>}<button type="button" disabled={busy} onClick={()=>void select('')}>{t("useTheDefaultAvatarColor")}</button>{error&&<p role="status">{error}</p>}</section>;
}
