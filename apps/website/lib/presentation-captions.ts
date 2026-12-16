import measured from './measured-captions.json' with {type: 'json'};
import library from './library-captions.json' with {type: 'json'};
import config from '../../../backend/src/config/presentation-caption-regions.json' with {type: 'json'};
import {answerMaskKindForWord, answerMaskRectsForKind, type AnswerMaskBox} from './learning-text.ts';

export type CaptionRegion = 'top' | 'bottom' | 'none' | 'unknown';
export type CaptionChoice = Exclude<CaptionRegion, 'unknown'>;
export function captionLayoutFromBackground([r, g, b]: readonly number[]): CaptionRegion {
  // These source layouts have flat teal/title or blue/subtitle backgrounds. Fades stay unknown.
  if (Math.max(Math.abs(r - 31), Math.abs(g - 111), Math.abs(b - 139)) <= 20) return 'top';
  if (Math.max(Math.abs(r - 25), Math.abs(g - 73), Math.abs(b - 157)) <= 20) return 'bottom';
  return 'unknown';
}
export function decodeCaptionRegion(value: unknown): CaptionRegion | undefined {
  return value === 'top' || value === 'bottom' || value === 'none' || value === 'unknown' ? value : undefined;
}
export function sourceCaptionRegion(notes = ''): CaptionRegion {
  return decodeCaptionRegion(config.profiles.find(profile => new RegExp(profile.sourcePattern, 'iu').test(notes.normalize('NFC')))?.region) ?? 'unknown';
}
type Measurement = (typeof measured)[keyof typeof measured] | 'unsafe';
type LibraryCaption = {boxes: number[][]; overlapsSigning: boolean};
export function libraryCaption(path?: string): LibraryCaption | undefined {
  const hash = path?.match(/\/([a-f0-9]{64})\.mp4(?:[?#]|$)/)?.[1];
  return hash ? (library as Record<string, LibraryCaption>)[hash] : undefined;
}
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
// Decoded 640x360 lettering bounds (3px padding); opacity takes priority over hand overlap.
export const captionOverlapsSigning: Record<string, AnswerMaskBox> = {
  '1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab': {x: 308/640, y: 290/360, w: 309/640, h: 36/360},
  '88c9c8c093adaeb92eac85ce418c515535bcd386010920cf8abc8ae596a3650d': {x: 342/640, y: 292/360, w: 264/640, h: 34/360},
  '254f066e63e36c1781a340896dcd2fcf5b8cdda5d860d6fa791e8d158de8ca64': {x: 288/640, y: 23/360, w: 336/640, h: 27/360},
};
const uncaptionedHash = '0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449';
export function captionOverlapsSigningForPath(path?: string): boolean {
  return libraryCaption(path)?.overlapsSigning ?? Boolean(captionOverlapsSigning[path?.match(/\/([a-f0-9]{64})\.mp4(?:[?#]|$)/)?.[1] ?? '']);
}
// QIPEDC's one/two-line title area ends at x=624; long central titles are measured separately.
const topFallback = {x: 384/640, y: 23/360, w: 243/640, h: 44/360, color: 'rgb(31, 111, 139)'};
const bottomFallback = {x: 384/640, y: 280/360, w: 233/640, h: 48/360, color: 'rgb(25, 73, 157)'};
export function presentationMaskRects(path: string | undefined, region: CaptionRegion, override?: CaptionRegion, hiddenAnswer = false): readonly (AnswerMaskBox & {color: string})[] | undefined {
  if (hiddenAnswer) {
    const caption = libraryCaption(path);
    if (caption) return caption.boxes.length ? caption.boxes.map(([x, y, w, h]) => ({x, y, w, h, color: y < .5 ? topFallback.color : bottomFallback.color})) : undefined;
    const hash = path?.match(/\/([a-f0-9]{64})\.mp4(?:[?#]|$)/)?.[1];
    if (hash === uncaptionedHash) return undefined;
    const measuredBox = measurement(path);
    // Live questions omit source metadata; preview choices must never reveal a hidden answer.
    if (measuredBox && typeof measuredBox !== 'string') return [{...measuredBox, color: answerMaskRectsForKind(measuredBox.region === 'top' ? 'QIPEDC_TOP_RIGHT' : 'VIESIGN_BOTTOM_RIGHT')[0].color}];
    const overlap = captionOverlapsSigning[hash ?? ''];
    if (overlap) return [{...overlap, color: answerMaskRectsForKind(hash === '254f066e63e36c1781a340896dcd2fcf5b8cdda5d860d6fa791e8d158de8ca64' ? 'QIPEDC_TOP_RIGHT' : 'VIESIGN_BOTTOM_RIGHT')[0].color}];
    // Ignore preview overrides. Only an identified layout can omit the other caption area.
    return region === 'top' ? [topFallback] : region === 'bottom' ? [bottomFallback] : [topFallback, bottomFallback];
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
