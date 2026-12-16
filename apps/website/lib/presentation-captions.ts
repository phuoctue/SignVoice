import measured from './measured-captions.json' with {type: 'json'};
import config from '../../../backend/src/config/presentation-caption-regions.json' with {type: 'json'};
import {answerMaskKindForWord, answerMaskRectsForKind} from './learning-text.ts';

export type CaptionRegion = 'top' | 'bottom' | 'none' | 'unknown';
export type CaptionChoice = Exclude<CaptionRegion, 'unknown'>;
export function decodeCaptionRegion(value: unknown): CaptionRegion | undefined {
  return value === 'top' || value === 'bottom' || value === 'none' || value === 'unknown' ? value : undefined;
}
export function sourceCaptionRegion(notes = ''): CaptionRegion {
  return decodeCaptionRegion(config.profiles.find(profile => new RegExp(profile.sourcePattern, 'iu').test(notes.normalize('NFC')))?.region) ?? 'unknown';
}
type Measurement = (typeof measured)[keyof typeof measured] | 'unsafe';
export function measurement(path?: string): Measurement | undefined {
  const hash = path?.match(/\/([a-f0-9]{64})\.mp4(?:[?#]|$)/)?.[1];
  return hash ? measured[hash as keyof typeof measured] : undefined;
}
export function automaticBox(path: string | undefined, region: CaptionRegion) {
  const box = measurement(path);
  return box && typeof box !== 'string' && box.region === region ? box : undefined;
}
export function captionBox(region: CaptionRegion) {
  return region === 'top' || region === 'bottom' ? config.regions[region] : undefined;
}
export function presentationMaskRects(path: string | undefined, region: CaptionRegion, override?: CaptionRegion, hiddenAnswer = false) {
  if (hiddenAnswer) {
    const measuredBox = measurement(path);
    // Live questions omit source metadata; preview choices must never reveal a hidden answer.
    if (measuredBox && typeof measuredBox !== 'string') return [{...measuredBox, color: answerMaskRectsForKind(measuredBox.region === 'top' ? 'QIPEDC_TOP_RIGHT' : 'VIESIGN_BOTTOM_RIGHT')[0].color}];
    return answerMaskRectsForKind(true);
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
