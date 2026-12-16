import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import frames from '../e2e/fixtures/caption-overlap-frames.json' with {type: 'json'};
import measured from '../lib/measured-captions.json' with {type: 'json'};
import library from '../lib/library-captions.json' with {type: 'json'};
import {automaticBox, captionLayoutFromBackground, libraryCaption, measurement, captionBox, captionOverlapsSigningForPath, decodeCaptionChoices, decodeCaptionRegion, encodeCaptionChoices, sourceCaptionRegion, presentationMaskRects} from '../lib/presentation-captions.ts';
import {presentationStudentHref, presentationWord} from '../lib/presentation-data.ts';
import {computeVideoMaskRect} from './(app)/app/tu-dien/study-model.ts';

test('whole-library caption data is bounded and authoritative with missing metadata or forged overrides', () => {
  assert.ok(Object.keys(library).length >= 3956, 'every local managed clip has an entry');
  for (const [hash, entry] of Object.entries(library)) {
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(typeof entry.overlapsSigning, 'boolean');
    assert.ok(entry.boxes.length <= 2);
    for (const [x, y, w, h] of entry.boxes) {
      assert.ok([x, y, w, h].every(Number.isFinite));
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= 1.00000001 && y+h <= 1.00000001);
    }
    const path = `/sign-media/${hash}.mp4?cache=1#video`;
    const expected = presentationMaskRects(path, 'unknown', undefined, true);
    for (const region of ['top', 'bottom', 'none', 'unknown'] as const) {
      assert.deepEqual(presentationMaskRects(path, region, 'none', true), expected, 'preview metadata cannot override offline evidence');
    }
    if (!entry.boxes.length) {
      assert.equal(expected, undefined, 'known no-caption clips never use fallback');
      assert.equal(entry.overlapsSigning, false);
    }
  }
  assert.equal(libraryCaption('/sign-media/unknown.mp4'), undefined);
  assert.equal(presentationMaskRects('/sign-media/unknown.mp4', 'unknown', 'none', true)?.length, 2, 'new media retains fallback');
});

test('missing metadata uses source background layout and ambiguous/faded frames remain protected', () => {
  assert.equal(captionLayoutFromBackground([31, 111, 139]), 'top');
  assert.equal(captionLayoutFromBackground([25, 73, 157]), 'bottom');
  for (const rgb of [[0, 0, 0], [255, 255, 255], [90, 80, 70]]) assert.equal(captionLayoutFromBackground(rgb), 'unknown');
});

test('uncaptioned outdoor portrait clips keep roof, foliage and both signing areas visible', () => {
  for (const hash of [
    '06bd3c16c682033ca8d08d29ae3b61df909aca97a136aabe950b80b3cc5ca9e2',
    '09e2c354198d1b51705ade7c3115191c615a2d3c36deedffe684185160d65809',
    '0c14b1739e051bd07d47833ec27f464912f967b461193f67c28c78c1be611c77',
  ]) {
    const path = `/sign-media/${hash}.mp4`;
    assert.deepEqual(libraryCaption(path)?.boxes, []);
    assert.equal(presentationMaskRects(path, 'unknown', undefined, true), undefined);
    assert.equal(captionOverlapsSigningForPath(path), false);
  }
});

test('green instructional subtitles retain their leading words outside the old 22% crop', () => {
  for (const hash of [
    '0c1acb73299f0960068b97977efdf5e2e4746f75194b9f86b0443460bfcec3f4',
    '94a26eb2dac3ff16e15c0c403f78dbd9db7b1dea346f844dbaa0d6703e3f9b17',
  ]) {
    const boxes = presentationMaskRects(`/sign-media/${hash}.mp4`, 'unknown', 'none', true);
    assert.ok(boxes?.some(box => box.x < .1 && box.w > .8));
    assert.equal(captionOverlapsSigningForPath(`/sign-media/${hash}.mp4`), true);
  }
});

test('hidden answers always have opaque caption coverage despite missing or disabled metadata', () => {
  for (const path of ['/sign-media/unknown.mp4']) {
    for (const region of ['top', 'bottom', 'unknown', 'none'] as const) for (const override of [undefined, 'top', 'bottom', 'none'] as const) {
      const masks = presentationMaskRects(path, region, override, true);
      assert.ok(masks && masks.length === (region === 'top' || region === 'bottom' ? 1 : 2));
      const points = region === 'top' ? [[.97, .08], [.80, .16]] : region === 'bottom' ? [[.75, .85]] : [[.97, .08], [.80, .16], [.75, .85]];
      for (const [x, y] of points) {
        assert.ok(masks.some(box => box.x <= x && box.x + box.w >= x && box.y <= y && box.y + box.h >= y));
      }
      assert.ok(masks.every(box => /^rgb\([\d, ]+\)$/.test(box.color)), 'no translucent fallback');
      assert.ok(masks.every(box => box.x >= .6), 'unknown layouts never extend into the central signing column');
    }
  }
});

test('overlapping clips use opaque measured text boxes despite missing metadata or forged overrides', () => {
  for (const [hash, bounds] of [
    ['1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab', [308, 290, 309, 36]],
    ['88c9c8c093adaeb92eac85ce418c515535bcd386010920cf8abc8ae596a3650d', [342, 292, 264, 34]],
    ['254f066e63e36c1781a340896dcd2fcf5b8cdda5d860d6fa791e8d158de8ca64', [288, 23, 336, 27]],
  ] as const) for (const region of ['top', 'bottom', 'unknown', 'none'] as const) {
    for (const override of [undefined, 'top', 'bottom', 'none'] as const) {
      const masks = presentationMaskRects(`/sign-media/${hash}.mp4`, region, override, true);
      assert.ok(masks);
      assert.equal(masks?.length, 1);
      const mask = masks[0];
      assert.match(mask.color, /^rgb\(/, 'caption opacity never depends on filter support');
      assert.deepEqual([mask.x * 640, mask.y * 360, mask.w * 640, mask.h * 360].map(Math.round), bounds);
      assert.ok(mask.w * mask.h < .05, 'no source-wide fallback over the signer');
    }
  }
});

test('real decoded A0556 and T0227 fixtures bound text coverage and signing overlap', () => {
  const intersection = (a: number[], b: number[]) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  for (const frame of frames) {
    const png = readFileSync(new URL(`../e2e/fixtures/caption-frames/${frame.file}`, import.meta.url));
    assert.equal(createHash('sha256').update(png).digest('hex'), frame.sha256, 'annotations belong to this decoded frame');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], frame.size);
    const boxes = presentationMaskRects(`/sign-media/${frame.hash}.mp4`, 'unknown', 'none', true) ?? [];
    const bounds = boxes.map(box => [box.x * frame.size[0], box.y * frame.size[1], (box.x + box.w) * frame.size[0], (box.y + box.h) * frame.size[1]].map(Math.round));
    if (frame.text.length === 0) {
      assert.equal(boxes.length, 0, 'verified uncaptioned A0556 leaves fingertips uncovered');
      assert.equal(captionOverlapsSigningForPath(`/sign-media/${frame.hash}.mp4`), false);
    } else {
      assert.equal(bounds.length, 1);
      const text = frame.text;
      assert.deepEqual(intersection(bounds[0], text), text, 'all lettering is concealed');
      const overlap = intersection(bounds[0], frame.hand);
      const intersects = overlap[2] > overlap[0] && overlap[3] > overlap[1];
      assert.deepEqual(intersects ? overlap : [], frame.allowedOverlap, 'overlap stops at the measured text box');
      assert.equal(captionOverlapsSigningForPath(`/sign-media/${frame.hash}.mp4`), frame.allowedOverlap.length > 0, 'only genuine overlaps receive a warning');
    }
  }
});

test('hidden live questions retain tight measured masks without source metadata or with a stale override', () => {
  const path = '/sign-media/cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4.mp4';
  const geometry = (boxes: ReturnType<typeof presentationMaskRects>) => boxes?.map(({x, y, w, h, color}) => [x, y, w, h, color]);
  assert.deepEqual(geometry(presentationMaskRects(path, 'unknown', 'none', true)), geometry(presentationMaskRects(path, 'bottom')));
});

test('presentation masks follow the decoded frame inside wide, tall, mobile and fullscreen boxes', () => {
  const masks = presentationMaskRects('/sign-media/unknown.mp4', 'unknown', undefined, true);
  assert.ok(masks);
  for (const [width, height] of [[1200, 400], [360, 300], [1920, 1080], [640, 360]]) {
    const scale = Math.min(width / 640, height / 360);
    const left = 17 + (width - 640 * scale) / 2, top = 23 + (height - 360 * scale) / 2;
    for (const mask of masks) {
      const rect = computeVideoMaskRect({left: 17, top: 23, width, height}, {width: 640, height: 360}, mask);
      assert.ok(rect);
      assert.equal(rect.left, Math.floor(left + mask.x * 640 * scale));
      assert.equal(rect.top, Math.floor(top + mask.y * 360 * scale));
      assert.equal(rect.left + rect.width, Math.ceil(left + (mask.x + mask.w) * 640 * scale));
      assert.equal(rect.top + rect.height, Math.ceil(top + (mask.y + mask.h) * 360 * scale));
    }
  }
});

test('owner blue clips cover their caption bounds without reaching the signer', () => {
  for (const [hash, x, y, w, h] of [
    ['1f1be4d30fb1d1d2ac33106c2ebfca2939e25accb2d347bf85dbb9d76ede91e7', 481, 293, 63, 33],
    ['cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4', 474, 286, 74, 33],
    ['1ed5bf82e340648d39e0b74449f070a97c0bd3eaa61a4d179b72d904a497e077', 480, 293, 63, 25],
  ] as const) {
    const rects = presentationMaskRects(`/sign-media/${hash}.mp4`, 'bottom');
    assert.ok(rects, hash);
    assert.equal(rects.length, 1);
    const rect = rects[0];
    assert.deepEqual([rect.x * 640, rect.y * 360, rect.w * 640, rect.h * 360], [x, y, w, h]);
  }
});

test('QIPEDC chị keeps its measured caption region when the text fades out', () => {
  const path = '/sign-media/e73e6a2df024541bc598c63c9cf91ba97d02ab375d0afe88a86eda236e4dc89a.mp4';
  const rects = presentationMaskRects(path, sourceCaptionRegion('Nguồn: QIPEDC'));
  assert.ok(rects);
  assert.equal(rects.length, 1);
  assert.deepEqual([rects[0].x * 640, rects[0].y * 360, rects[0].w * 640, rects[0].h * 360].map(Math.round), [596, 26, 28, 23]);
  assert.equal(presentationMaskRects(path, 'none'), undefined);
});

test('every measured clip fails closed for unsafe and mismatched regions', () => {
  for (const [id, box] of Object.entries(measured)) {
    const path = `/sign-media/${id}.mp4`;
    for (const region of ['top', 'bottom', 'none', 'unknown'] as const) {
      for (const override of [undefined, 'top', 'bottom', 'none'] as const) {
        const allowed = typeof box !== 'string' && box.region === region && (override === undefined || override === region);
        assert.equal(Boolean(presentationMaskRects(path, region, override)?.length), allowed, `${id}: ${region}/${override}`);
      }
    }
  }
});

test('measurement checks caption pixels without covering the old mask extensions', t => {
  const available = spawnSync('python', ['-c', 'import cv2, numpy'], {encoding: 'utf8'});
  if (available.error || /No module named/.test(available.stderr ?? '')) {
    t.skip('Offline pixel verification requires Python, OpenCV and NumPy');
    return;
  }
  assert.equal(available.status, 0, available.stderr);
  const fixtures = [
    ['65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470', 'top', [[240, 20], [400, 60]], [592, 28]],
    ['cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4', 'bottom', [[310, 300], [390, 282]], [476, 288]],
  ] as const;
  const input = fixtures.map(([id, region, points, caption]) => ({
    rects: presentationMaskRects(`/sign-media/${id}.mp4`, region),
    box: measurement(`/sign-media/${id}.mp4`), points, caption,
  }));
  const check = spawnSync('python', ['-B', '-c', `
import importlib.util, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location('captions', 'e2e/measure-captions.py')
captions = importlib.util.module_from_spec(spec)
spec.loader.exec_module(captions)
for fixture in json.load(sys.stdin):
    for index, (x, y) in enumerate(fixture['points']):
        frame = np.zeros((360, 640, 3), dtype=np.uint8)
        frame[y:y+2, x:x+2] = [30, 70, 140]
        assert not captions.skin_hit(frame, [fixture['box']]), 'lettering alone must miss the fingertip'
        assert not captions.skin_hit(frame, fixture['rects']), 'old extensions must stay uncovered'
        frame[:] = 0
        x, y = fixture['caption']
        frame[y:y+2, x:x+2] = [30, 70, 140]
        assert captions.skin_hit(frame, fixture['rects']), 'caption pixels must be checked'
        frame[y, x] = 0
        assert not captions.skin_hit(frame, fixture['rects']), 'three warm pixels are below the existing threshold'
        frame[:] = 0
        frame[180:182, 100:102] = [30, 70, 140]
        assert not captions.skin_hit(frame, fixture['rects']), 'pixels outside the masks must not count'
`], {input: JSON.stringify(input), encoding: 'utf8'});
  assert.equal(check.status, 0, check.stderr || String(check.error));
});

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

test('presentation covers only measured lettering and unsafe clips reject every override', () => {
  const clock = '/sign-media/1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab.mp4';
  for (const override of [undefined, 'top', 'bottom', 'none'] as const) assert.equal(presentationMaskRects(clock, 'bottom', override), undefined);
  const qipedc = '/sign-media/65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470.mp4';
  const anh = '/sign-media/cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4.mp4';
  const qipedcMask = presentationMaskRects(qipedc, 'top');
  const anhMask = presentationMaskRects(anh, 'bottom');
  assert.ok(qipedcMask);
  assert.ok(anhMask);
  assert.equal(qipedcMask.length, 1);
  assert.equal(anhMask.length, 1);
  assert.ok(anhMask[0].x > .7, 'resting forearm left of caption stays visible');
  assert.ok(qipedcMask[0].x > .9, 'unused top row stays visible');
  assert.equal(presentationMaskRects(anh, 'bottom', 'top'), undefined);
  assert.deepEqual(presentationMaskRects(anh, 'bottom', 'bottom'), anhMask);
  assert.deepEqual(presentationMaskRects(qipedc, 'top', 'top'), qipedcMask);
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
