import {record} from './auth-session.ts';

export type EarnedReward = {id: string; name: string; description: string; icon: string; kind: string; status: string; seen: boolean; message?:string; avatarKey?:string; definitionId?: string; equipped?: boolean; frameStyle?: string};
export type RewardMilestone = {id:string; name:string; icon:string; kind:string; threshold:number; condition?:string; message?:string; avatarKey?:string; requirement?:string; frameStyle?:string};
export type Rewards = {catalog?: RewardMilestone[]; enabled: boolean; streakDays: number; next: {id: string; name: string; icon: string; threshold: number} | null; grants: EarnedReward[]};
export function decodeRewards(value: unknown): Rewards | undefined {
  const row = record(value);
  if (typeof row?.enabled !== 'boolean' || typeof row.streakDays !== 'number' || !Number.isSafeInteger(row.streakDays) || row.streakDays < 0 || !Array.isArray(row.grants)) return;
  const next = record(row.next);
  if (next && (typeof next.id !== 'string' || typeof next.name !== 'string' || typeof next.threshold !== 'number' || !Number.isSafeInteger(next.threshold) || next.threshold <= 0)) return;
  return {catalog: Array.isArray(row.catalog) ? row.catalog.flatMap(value => {
    const item=record(value), criteria=record(item?.criteria);
    return typeof item?._id === 'string' && typeof item.name === 'string' && typeof criteria?.threshold === 'number' && Number.isSafeInteger(criteria.threshold) && criteria.threshold > 0
      ? [{id:item._id,name:item.name,icon:typeof item.icon === 'string' ? item.icon : '🏅',kind:String(item.kind),threshold:criteria.threshold,condition:String(criteria.type || "STREAK_DAYS"),message:String(item.message || ""),avatarKey:typeof item.avatarKey === "string" ? item.avatarKey : undefined,requirement:String(item.description || ""),frameStyle:typeof item.frameStyle === 'string' ? item.frameStyle : undefined}] : [];
  }) : [], enabled: row.enabled, streakDays: row.streakDays,
    next: next ? {id: next.id as string, name: next.name as string, icon: typeof next.icon === 'string' ? next.icon : '🏅', threshold: next.threshold as number} : null,
    grants: row.grants.flatMap(raw => {
      const item = record(raw);
      if (typeof item?._id !== 'string' || typeof item.name !== 'string' || typeof item.kind !== 'string' || !['GRANTED', 'CLAIMED'].includes(String(item.status))) return [];
      return [{id: item._id, name: item.name, description: typeof item.description === 'string' ? item.description : '',
        message:typeof item.message === 'string' ? item.message : '',avatarKey:typeof item.avatarKey === 'string' ? item.avatarKey : undefined,icon: typeof item.icon === 'string' ? item.icon : '🏅', kind: item.kind, status: String(item.status), seen: item.seenAt != null, definitionId: typeof item.definitionId === 'string' ? item.definitionId : undefined, equipped: item.equipped === true, frameStyle: typeof item.frameStyle === 'string' ? item.frameStyle : undefined}];
    })};
}
export function milestoneProgress(data: Rewards) {
  return {remaining: Math.max(0, (data.next?.threshold ?? data.streakDays) - data.streakDays),
    ratio: data.next ? Math.min(1, data.streakDays / data.next.threshold) : 0};
}
