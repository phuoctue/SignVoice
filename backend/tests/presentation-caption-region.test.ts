import {describe, expect, it} from 'vitest';
import {presentationCaptionRegion} from '../src/services/presentation-caption-region';

describe('public presentation caption source classification', () => {
  it.each([
    ['QIPEDC', 'top'],
    ['Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz).', 'top'],
    ['Nguồn: VieSign-10K (CC BY 4.0), clip T0010.', 'bottom'],
    ['Nguồn: VieSign-10K (CC BY 4.0), clip A0556.', 'none'],
    ['Nguồn: namwu/ViSignLanguage', 'none'],
    ['Nguồn: KhangCN/Video_VSL', 'none'],
    ['VieSign-10K without clip metadata', 'unknown'],
    ['', 'unknown'],
  ])('classifies %s without exposing attribution', (notes, region) => {
    expect(presentationCaptionRegion(notes)).toBe(region);
  });
});
