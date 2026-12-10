"use client";

import { useT } from "../lib/i18n/client";
import {useCallback, useContext, useEffect, useSyncExternalStore, type ContextType, type CSSProperties, type ReactNode} from 'react';
import {AccountContext} from './app-session-guard';
import {record} from '../lib/auth-session';
import {rewardEquipment, type EquippedItem} from '../lib/reward-equipment-store';
import {useAvatarImage} from '../lib/use-avatar-image';
import './reward-cosmetics.css';

export const frameOptions = [
  {key:'bronze',label:'Đồng'}, {key:'silver',label:'Bạc'}, {key:'gold',label:'Vàng'},
  {key:'emerald',label:'Ngọc lục bảo'}, {key:'sapphire',label:'Lam ngọc'}, {key:'ruby',label:'Hồng ngọc'},
  {key:'rainbow',label:'Cầu vồng'}, {key:'legend',label:'Huyền thoại'},
  {key:'aurora',label:'Cực quang'}, {key:'laurel',label:'Nguyệt quế'}, {key:'wings',label:'Đôi cánh'},
  {key:'flame',label:'Ngọn lửa'}, {key:'galaxy',label:'Ngân hà'}, {key:'crystal',label:'Pha lê'},
  {key:'dragon',label:'Rồng thiêng'}, {key:'phoenix',label:'Phượng hoàng'},
];
/** An avatar <img>: a failed load shows `fallback` for now and is tried again (never a permanent verdict). */
export function AvatarImage({src,size,fallback}:{src:string;size:number;fallback:ReactNode}) {
  const image=useAvatarImage(src);
  // biome-ignore lint/performance/noImgElement: Static avatar art and the validated account-scoped raster are served by the app itself.
  return image.failed ? fallback : <img key={image.attempt} src={src} alt="" width={size} height={size} onError={image.onError} />;
}
export function AvatarPicture({avatarKey,name='',size=56}:{avatarKey?:string;name?:string;size?:number}) {
  const c = useT("rewards");
  const valid = !!avatarKey && /^avatar-(0[1-9]|1[0-9]|2[0-4])$/.test(avatarKey);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toLocaleUpperCase('vi') || 'S';
  const fallback = <span className="reward-avatar-fallback" aria-hidden="true">{initials}</span>;
  return <span className="reward-avatar-picture" role="img" aria-label={name || c("rewardAvatar")} style={{'--reward-picture-size':`${size}px`} as CSSProperties}>
    {valid ? <AvatarImage src={`/avatars/${avatarKey}.svg`} size={size} fallback={fallback}/> : fallback}
  </span>;
}
export function FramePreview({styleKey,icon='🏅',avatarKey}:{styleKey?:string;icon?:string;avatarKey?:string}) {
  return <span aria-hidden="true" className="reward-frame-preview" data-frame={styleKey}><span>{avatarKey ? <AvatarPicture avatarKey={avatarKey} /> : icon}</span></span>;
}
function decodeEquipment(value:unknown):EquippedItem[]|undefined {
  const row=record(value); if(!Array.isArray(row?.items)) return;
  return row.items.flatMap(value => {const item=record(value); return typeof item?.kind === 'string' ? [{kind:item.kind,name:String(item.name || ''),icon:String(item.icon || ''),frameStyle:String(item.frameStyle || ''),avatarKey:String(item.avatarKey || '')}] : [];});
}
/** Shared per account: every avatar paints the last known picture at once; a failed read never clears it. */
type AppAccountValue=NonNullable<ContextType<typeof AccountContext>>;
function useEquipment(account:AppAccountValue) {
  const key=account.id ?? 'guest', {request}=account;
  const state=useSyncExternalStore(useCallback((notify:()=>void) => rewardEquipment.subscribe(key,notify),[key]),() => rewardEquipment.read(key),() => rewardEquipment.read('server'));
  const load=useCallback(() => request('/api/v1/rewards/equipment',decodeEquipment),[request]);
  useEffect(() => {
    rewardEquipment.refresh(key,load);
    const reload=() => rewardEquipment.refresh(key,load,true);
    window.addEventListener('signvoice:rewards-equipped',reload);
    return () => window.removeEventListener('signvoice:rewards-equipped',reload);
  },[key,load]);
  return state.data;
}
function MemberAppearance({account,children,showTitle,hidePicture}:{account:AppAccountValue;children:ReactNode;showTitle:boolean;hidePicture:boolean}) {
  const equipment=useEquipment(account);
  const frame=equipment?.find(item => item.kind === 'AVATAR_FRAME');
  const picture=equipment?.find(item => item.kind === 'AVATAR_PICTURE');
  const title=equipment?.find(item => item.kind === 'TITLE');
  return <span className="reward-appearance"><span className="reward-avatar-ring" data-frame={frame?.frameStyle}>{children}{picture && !hidePicture && <span className="reward-avatar-image"><AvatarPicture avatarKey={picture.avatarKey} name={picture.name} size={88}/></span>}</span>{showTitle && title && <small className="reward-equipped-title">{title.name}</small>}</span>;
}
export function useMemberCosmetics() {
  const account=useContext(AccountContext);
  const member=account && !account.isGuest ? account : null;
  const key=member ? (member.id ?? 'member') : 'guest';
  const request=member?.request;
  const state=useSyncExternalStore(
    useCallback((notify:()=>void) => rewardEquipment.subscribe(key,notify),[key]),
    () => rewardEquipment.read(key),
    () => rewardEquipment.read('server'),
  );
  const load=useCallback(() => request ? request('/api/v1/rewards/equipment',decodeEquipment) : Promise.resolve([]),[request]);
  useEffect(() => {
    if (!member) return;
    rewardEquipment.refresh(key,load);
    const reload=() => rewardEquipment.refresh(key,load,true);
    window.addEventListener('signvoice:rewards-equipped',reload);
    return () => window.removeEventListener('signvoice:rewards-equipped',reload);
  },[member,key,load]);
  const items=member ? state.data : undefined;
  return {
    frame: items?.find(item => item.kind === 'AVATAR_FRAME'),
    picture: items?.find(item => item.kind === 'AVATAR_PICTURE'),
    title: items?.find(item => item.kind === 'TITLE'),
  };
}
export function RewardAppearance({children,showTitle=false,hidePicture=false}:{children:ReactNode;showTitle?:boolean;hidePicture?:boolean}) {
  const account=useContext(AccountContext);
  return !account || account.isGuest ? children : <MemberAppearance account={account} showTitle={showTitle} hidePicture={hidePicture}>{children}</MemberAppearance>;
}
