export type AssistantAction = {kind:string;label:string;detail:string;topicId?:string;entryId?:string;page?:number;lesson?:number;count?:number};
export type Assistant = {actions:AssistantAction[];weekly:{text:string;source:'ai'|'rules'};generatedAt:string};
const objectId = /^[a-f\d]{24}$/i;
export function decodeAssistant(value:unknown):Assistant|undefined {
  if (!value || typeof value !== 'object') return;
  const data = value as Assistant;
  if (!Array.isArray(data.actions) || data.actions.length !== 3 || !data.weekly ||
    !['ai','rules'].includes(data.weekly.source) || typeof data.weekly.text !== 'string' || data.weekly.text.length > 900 ||
    typeof data.generatedAt !== 'string' || !Number.isFinite(Date.parse(data.generatedAt))) return;
  for (const action of data.actions) {
    if (!action || !['review','practice','lesson','goal','explore','progress'].includes(action.kind) ||
      typeof action.label !== 'string' || typeof action.detail !== 'string' ||
      !action.label.trim() || action.label.length > 200 || action.detail.length > 500 ||
      (action.topicId !== undefined && !objectId.test(action.topicId)) ||
      (action.entryId !== undefined && !objectId.test(action.entryId)) ||
      (action.page !== undefined && (!Number.isSafeInteger(action.page) || action.page < 1)) ||
      (['review','practice','lesson'].includes(action.kind) && !action.topicId) ||
      (['practice','lesson'].includes(action.kind) && (!action.entryId || !action.page))) return;
  }
  return data;
}

export function assistantHref(action:AssistantAction):string {
  if (action.kind === 'review') return `/app/tu-dien/on-tap?topic=${action.topicId}`;
  if (action.kind === 'practice' || action.kind === 'lesson') return `/app/tu-dien/dang-hoc?topic=${action.topicId}&word=${action.entryId}&page=${action.page}${action.kind === 'practice' ? '&step=camera' : ''}`;
  if (action.kind === 'explore') return '/app/tu-dien';
  return '/app/tu-dien/tien-do';
}
