import assert from 'node:assert/strict';
import {test} from 'node:test';
import {automaticBox, measurement, captionBox, decodeCaptionChoices, decodeCaptionRegion, encodeCaptionChoices, sourceCaptionRegion, presentationMaskRects} from '../lib/presentation-captions.ts';
import {answerMaskRectsForKind} from '../lib/learning-text.ts';
import {presentationStudentHref, presentationWord} from '../lib/presentation-data.ts';

test('lesson mask choices stay on public word IDs through selection and student URLs', () => {
  const a = 'a'.repeat(24), b = 'b'.repeat(24), c = 'c'.repeat(24);
  const choices = {[a]: 'none', [b]: 'bottom', [c]: 'top'} as const;
  const encoded = encodeCaptionChoices(choices);
  assert.deepEqual(decodeCaptionChoices(encoded), choices);
  const href = presentationStudentHref(`/bo-suu-tap/chia-se/${'d'.repeat(32)}?masks=${encodeURIComponent(encoded)}`, 3, true);
  assert.deepEqual(decodeCaptionChoices(new URL(href, 'https://example.test').searchParams.get('masks')), choices);
  assert.equal(new URL(href, 'https://example.test').searchParams.get('sign'), '3');
  assert.equal(decodeCaptionChoices(`${b}:b`)[a], undefined, 'unselected words cannot inherit another word’s override');
});

test('untrusted lesson overrides reject unknown regions, malformed IDs and oversized input', () => {
  const id = 'a'.repeat(24);
  assert.deepEqual(decodeCaptionChoices(`../me:t,${id}:b,${'b'.repeat(24)}:all,201:n`), {[id]: 'bottom'});
  assert.deepEqual(decodeCaptionChoices('x'.repeat(5601)), {});
  for (const value of [null, {}, 'all', '<script>', 'TOP']) assert.equal(decodeCaptionRegion(value), undefined);
});

test('ambiguous sources stay uncovered and explicit public no-mask metadata takes precedence', () => {
  assert.equal(sourceCaptionRegion('VieSign-10K without a clip identifier'), 'unknown');
  assert.equal(captionBox('unknown'), undefined);
  assert.equal(captionBox('none'), undefined);
  assert.equal(presentationWord({id: 'a'.repeat(24), word: 'Sign', categoryName: '', definition: '', usageExample: '', imagePaths: [], notes: 'QIPEDC', captionRegion: 'none'}).captionRegion, 'none');
});

test('source regions cover the observed long QIPEDC and blue anh captions without a full-width band', () => {
  // Caption bounds measured from the real 640x360 reference frames, independently of the profile data.
  for (const [region, left, top, right, bottom] of [['top', 237, 28, 623, 44], ['bottom', 310, 292, 615, 322]] as const) {
    const box = captionBox(region);
    assert.ok(box);
    assert.ok(box.x * 640 <= left && box.y * 360 <= top);
    assert.ok((box.x + box.w) * 640 >= right && (box.y + box.h) * 360 >= bottom);
    assert.ok(box.w * box.h < .07, 'the region covers less than 7% of the image');
  }
});

test('automatic masks require a matching decoded clip with no hand overlap', () => {
  const clock = '/sign-media/1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab.mp4';
  assert.equal(measurement(clock), 'unsafe');
  assert.equal(automaticBox(clock, 'bottom'), undefined);
  assert.equal(automaticBox('/sign-media/unknown.mp4', 'top'), undefined);
  const anh = '/sign-media/cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4.mp4';
  assert.equal(automaticBox(anh, 'top'), undefined);
  assert.equal(automaticBox(anh, 'bottom')?.w, 74 / 640);
});

test('presentation reuses review quiz solid masks and unsafe clips reject every override', () => {
  const clock = '/sign-media/1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab.mp4';
  for (const override of [undefined, 'top', 'bottom', 'none'] as const) assert.equal(presentationMaskRects(clock, 'bottom', override), undefined);
  const qipedc = '/sign-media/65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470.mp4';
  const anh = '/sign-media/cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4.mp4';
  assert.deepEqual(presentationMaskRects(qipedc, 'top'), answerMaskRectsForKind('QIPEDC_TOP_RIGHT'));
  assert.deepEqual(presentationMaskRects(anh, 'bottom'), answerMaskRectsForKind('VIESIGN_BOTTOM_RIGHT'));
  assert.equal(presentationMaskRects(anh, 'bottom', 'top'), undefined);
  assert.deepEqual(presentationMaskRects(anh, 'bottom', 'bottom'), answerMaskRectsForKind('VIESIGN_BOTTOM_RIGHT'));
  assert.deepEqual(presentationMaskRects(qipedc, 'top', 'top'), answerMaskRectsForKind('QIPEDC_TOP_RIGHT'));
  assert.equal(presentationMaskRects(qipedc, 'top', 'bottom'), undefined);
  assert.equal(presentationMaskRects(anh, 'bottom', 'none'), undefined);
  assert.equal(presentationMaskRects('/sign-media/unknown.mp4', 'top'), undefined);
  for (const region of ['none', 'unknown', 'top', 'bottom'] as const) {
    for (const override of ['top', 'bottom'] as const) {
      assert.equal(presentationMaskRects('/sign-media/unknown.mp4', region, override), undefined);
      assert.equal(presentationMaskRects('/sign-media/0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449.mp4', region, override), undefined, 'uncaptioned A0556 cannot accept a forged mask');
    }
  }
});
