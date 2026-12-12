import config from '../../../backend/src/config/presentation-caption-regions.json' with {type: 'json'};

export type CaptionRegion = 'top' | 'bottom' | 'none' | 'unknown';
export type CaptionChoice = Exclude<CaptionRegion, 'unknown'>;
export function decodeCaptionRegion(value: unknown): CaptionRegion | undefined {
  return value === 'top' || value === 'bottom' || value === 'none' || value === 'unknown' ? value : undefined;
}
export function sourceCaptionRegion(notes = ''): CaptionRegion {
  return decodeCaptionRegion(config.profiles.find(profile => new RegExp(profile.sourcePattern, 'iu').test(notes.normalize('NFC')))?.region) ?? 'unknown';
}
export function captionBox(region: CaptionRegion) {
  return region === 'top' || region === 'bottom' ? config.regions[region] : undefined;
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
