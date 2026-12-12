import profiles from '../config/presentation-caption-regions.json';

export function presentationCaptionRegion(notes = '') {
  return profiles.profiles.find(profile => new RegExp(profile.sourcePattern, 'iu').test(notes.normalize('NFC')))?.region ?? 'unknown';
}

// Project only the public region, never the source notes or personal guidance.
export const presentationCaptionProjection = {$switch: {
  branches: profiles.profiles.map(profile => ({case: {$regexMatch: {input: {$ifNull: ['$notes', '']}, regex: profile.sourcePattern, options: 'i'}}, then: profile.region})),
  default: 'unknown',
}};
