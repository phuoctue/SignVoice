import measured from './measured-captions.json' with {type: 'json'};
import config from '../../../backend/src/config/presentation-caption-regions.json' with {type: 'json'};
import {answerMaskKindForWord, answerMaskRectsForKind, type AnswerMaskBox} from './learning-text.ts';

export type CaptionRegion = 'top' | 'bottom' | 'none' | 'unknown';
export type CaptionChoice = Exclude<CaptionRegion, 'unknown'>;
export type CaptionStatus = 'caption' | 'none' | 'uncertain' | 'unknown';
export type CompactCaptionValue = 0 | 1 | readonly number[];
export type CompactCaptionIndex = {s: number; c: Record<string, CompactCaptionValue>};
export type HiddenCaptionDecision = {
  status: CaptionStatus;
  withheld: boolean;
  boxes: readonly (AnswerMaskBox & {color: string})[];
  overlapsSigning: boolean;
};

const topMaskColor = 'rgb(31, 111, 139)';
const bottomMaskColor = 'rgb(25, 73, 157)';
const uncaptionedHash = '0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449';

export function mediaHash(path?: string): string | undefined {
  return path?.match(/\/([a-f0-9]{64})\.mp4(?:[?#]|$)/)?.[1];
}
export function decodeCaptionRegion(value: unknown): CaptionRegion | undefined {
  return value === 'top' || value === 'bottom' || value === 'none' || value === 'unknown' ? value : undefined;
}
export function sourceCaptionRegion(notes = ''): CaptionRegion {
  return decodeCaptionRegion(config.profiles.find(profile => new RegExp(profile.sourcePattern, 'iu').test(notes.normalize('NFC')))?.region) ?? 'unknown';
}
type Measurement = (typeof measured)[keyof typeof measured] | 'unsafe';
export function measurement(path?: string): Measurement | undefined {
  const hash = mediaHash(path);
  return hash ? measured[hash as keyof typeof measured] : undefined;
}
export function automaticBox(path: string | undefined, region: CaptionRegion) {
  const box = measurement(path);
  return box && typeof box !== 'string' && box.region === region ? box : undefined;
}
export function captionBox(region: CaptionRegion) {
  return region === 'top' || region === 'bottom' ? config.regions[region] : undefined;
}
// Decoded 640x360 lettering bounds (3px padding); opacity takes priority over hand overlap.
export const captionOverlapsSigning: Record<string, AnswerMaskBox> = {
  '1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab': {x: 308/640, y: 290/360, w: 309/640, h: 36/360},
  '88c9c8c093adaeb92eac85ce418c515535bcd386010920cf8abc8ae596a3650d': {x: 342/640, y: 292/360, w: 264/640, h: 34/360},
  '254f066e63e36c1781a340896dcd2fcf5b8cdda5d860d6fa791e8d158de8ca64': {x: 288/640, y: 23/360, w: 336/640, h: 27/360},
};
export function decodeCompactCaption(raw: CompactCaptionValue | undefined, scale: number): HiddenCaptionDecision {
  if (raw === 0) return {status: 'none', withheld: false, boxes: [], overlapsSigning: false};
  if (raw === 1) return {status: 'uncertain', withheld: true, boxes: [], overlapsSigning: false};
  if (Array.isArray(raw) && raw.length >= 5 && (raw.length - 1) % 4 === 0 && Number.isFinite(scale) && scale > 0) {
    const boxes: (AnswerMaskBox & {color: string})[] = [];
    for (let i = 1; i < raw.length; i += 4) {
      const [qx, qy, qw, qh] = [raw[i], raw[i + 1], raw[i + 2], raw[i + 3]];
      if (![qx, qy, qw, qh].every(Number.isFinite) || qx < 0 || qy < 0 || qw <= 0 || qh <= 0 || qx + qw > scale || qy + qh > scale) {
        return {status: 'unknown', withheld: true, boxes: [], overlapsSigning: false};
      }
      const x = qx / scale, y = qy / scale, w = qw / scale, h = qh / scale;
      boxes.push({x, y, w, h, color: y < 0.5 ? topMaskColor : bottomMaskColor});
    }
    return {status: 'caption', withheld: false, boxes, overlapsSigning: raw[0] === 1};
  }
  return {status: 'unknown', withheld: true, boxes: [], overlapsSigning: false};
}
export function hiddenCaptionDecision(path: string | undefined, index?: CompactCaptionIndex | null): HiddenCaptionDecision {
  const hash = mediaHash(path);
  // A0556 is independently verified uncaptioned; never mask or withhold it.
  if (hash === uncaptionedHash) return {status: 'none', withheld: false, boxes: [], overlapsSigning: false};
  if (hash && index && Object.hasOwn(index.c, hash)) {
    return decodeCompactCaption(index.c[hash], index.s);
  }
  // Fail closed: unindexed/unverified clips are withheld in hidden mode instead of guessing.
  return {status: 'unknown', withheld: true, boxes: [], overlapsSigning: false};
}
export function captionOverlapsSigningForPath(path?: string, index?: CompactCaptionIndex | null): boolean {
  const decision = hiddenCaptionDecision(path, index);
  if (decision.status === 'caption') return decision.overlapsSigning;
  return Boolean(captionOverlapsSigning[mediaHash(path) ?? '']);
}
export function needsUnverifiedCaptionWarning(path?: string, index?: CompactCaptionIndex | null): boolean {
  if (!path || !index) return false;
  return hiddenCaptionDecision(path, index).withheld;
}
export function presentationMaskRects(path: string | undefined, region: CaptionRegion, override?: CaptionRegion, hiddenAnswer = false, index?: CompactCaptionIndex | null): readonly (AnswerMaskBox & {color: string})[] | undefined {
  if (hiddenAnswer) {
    const decision = hiddenCaptionDecision(path, index);
    return decision.status === 'caption' ? decision.boxes : undefined;
  }
  const box = automaticBox(path, region);
  if (!box || (override !== undefined && override !== region)) return undefined;
  const placement = override ?? region;
  if (placement !== 'top' && placement !== 'bottom') return undefined;
  // Each decoded clip has its own lettering bounds; source-wide masks can cover resting arms.
  return [{...box, color: answerMaskRectsForKind(answerMaskKindForWord(placement === 'top' ? 'QIPEDC' : 'VieSign-10K'))[0].color}];
}
// Public sign IDs keep overrides attached to the same word after filtering or reordering.
export function decodeCaptionChoices(value: string | null | undefined): Record<string, CaptionChoice> {
  const result: Record<string, CaptionChoice> = {};
  if (!value || value.length > 5600) return result;
  for (const pair of value.split(',')) {
    const match = /^([a-f0-9]{24}):(t|b|n)$/.exec(pair);
    if (match && Object.keys(result).length < 200) result[match[1]] = match[2] === 't' ? 'top' : match[2] === 'b' ? 'bottom' : 'none';
  }
  return result;
}
export function encodeCaptionChoices(choices: Record<string, CaptionChoice>) {
  return Object.entries(choices).filter(([id, choice]) => /^[a-f0-9]{24}$/.test(id) && ['top', 'bottom', 'none'].includes(choice)).slice(0, 200)
    .map(([id, choice]) => `${id}:${choice === 'top' ? 't' : choice === 'bottom' ? 'b' : 'n'}`).join(',');
}
