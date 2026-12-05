"use client";

import {useContext, useEffect, type ReactNode} from 'react';
import {AccountContext} from './app-session-guard';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {record} from '../lib/auth-session';
import './reward-cosmetics.css';

export const frameOptions = [
  {key:'bronze',label:'Đồng'}, {key:'silver',label:'Bạc'}, {key:'gold',label:'Vàng'},
  {key:'emerald',label:'Ngọc lục bảo'}, {key:'sapphire',label:'Lam ngọc'}, {key:'ruby',label:'Hồng ngọc'},
  {key:'rainbow',label:'Cầu vồng'}, {key:'legend',label:'Huyền thoại'},
];
export function AvatarPicture({avatarKey,name='',size=56}:{avatarKey?:string;name?:string;size?:number}) {
  return avatarKey && /^avatar-(0[1-9]|1[0-9]|2[0-4])$/.test(avatarKey) ? <img src={`/avatars/${avatarKey}.svg`} alt={name} width={size} height={size} className="reward-avatar-picture" /> : null;
}
export function FramePreview({styleKey,icon='🏅',avatarKey}:{styleKey?:string;icon?:string;avatarKey?:string}) {
  return <span aria-hidden="true" className="reward-frame-preview" data-frame={styleKey}><span>{avatarKey ? <AvatarPicture avatarKey={avatarKey} /> : icon}</span></span>;
}
function decodeEquipment(value:unknown) {
  const row=record(value); if(!Array.isArray(row?.items)) return;
  return row.items.flatMap(value => {const item=record(value); return typeof item?.kind === 'string' ? [{kind:item.kind,name:String(item.name || ''),icon:String(item.icon || ''),frameStyle:String(item.frameStyle || ''),avatarKey:String(item.avatarKey || '')}] : [];});
}
function MemberAppearance({children,showTitle,hidePicture}:{children:ReactNode;showTitle:boolean;hidePicture:boolean}) {
  const equipment=useLearningPage('/api/v1/rewards/equipment',decodeEquipment);
  const reload=equipment.reload;
  useEffect(() => {window.addEventListener('signvoice:rewards-equipped',reload); return () => window.removeEventListener('signvoice:rewards-equipped',reload);},[reload]);
  const frame=equipment.data?.find(item => item.kind === 'AVATAR_FRAME');
  const picture=equipment.data?.find(item => item.kind === 'AVATAR_PICTURE');
  const title=equipment.data?.find(item => item.kind === 'TITLE');
  return <span className="reward-appearance"><span className="reward-avatar-ring" data-frame={frame?.frameStyle}>{children}{picture && !hidePicture && <span className="reward-avatar-image"><AvatarPicture avatarKey={picture.avatarKey} name={picture.name} size={88}/></span>}</span>{showTitle && title && <small className="reward-equipped-title">{title.name}</small>}</span>;
}
export function RewardAppearance({children,showTitle=false,hidePicture=false}:{children:ReactNode;showTitle?:boolean;hidePicture?:boolean}) {
  const account=useContext(AccountContext);
  return !account || account.isGuest ? children : <MemberAppearance showTitle={showTitle} hidePicture={hidePicture}>{children}</MemberAppearance>;
}
