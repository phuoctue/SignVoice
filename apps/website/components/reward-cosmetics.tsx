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
export function FramePreview({styleKey,icon='🏅'}:{styleKey?:string;icon?:string}) {
  return <span aria-hidden="true" className="reward-frame-preview" data-frame={styleKey}><span>{icon}</span></span>;
}
function decodeEquipment(value:unknown) {
  const row=record(value); if(!Array.isArray(row?.items)) return;
  return row.items.flatMap(value => {const item=record(value); return typeof item?.kind === 'string' ? [{kind:item.kind,name:String(item.name || ''),icon:String(item.icon || ''),frameStyle:String(item.frameStyle || '')}] : [];});
}
function MemberAppearance({children,showTitle}:{children:ReactNode;showTitle:boolean}) {
  const equipment=useLearningPage('/api/v1/rewards/equipment',decodeEquipment);
  const reload=equipment.reload;
  useEffect(() => {window.addEventListener('signvoice:rewards-equipped',reload); return () => window.removeEventListener('signvoice:rewards-equipped',reload);},[reload]);
  const frame=equipment.data?.find(item => item.kind === 'AVATAR_FRAME');
  const emoji=equipment.data?.find(item => item.kind === 'EMOJI');
  const title=equipment.data?.find(item => item.kind === 'TITLE');
  return <span className="reward-appearance"><span className="reward-avatar-ring" data-frame={frame?.frameStyle}>{children}{emoji && <span className="reward-avatar-emoji" title={emoji.name}>{emoji.icon}</span>}</span>{showTitle && title && <small className="reward-equipped-title">{title.name}</small>}</span>;
}
export function RewardAppearance({children,showTitle=false}:{children:ReactNode;showTitle?:boolean}) {
  const account=useContext(AccountContext);
  return !account || account.isGuest ? children : <MemberAppearance showTitle={showTitle}>{children}</MemberAppearance>;
}
