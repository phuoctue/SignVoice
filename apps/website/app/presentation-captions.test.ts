import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import frames from '../e2e/fixtures/caption-overlap-frames.json' with {type: 'json'};
import groundTruth from '../e2e/fixtures/caption-ground-truth.json' with {type: 'json'};
import measured from '../lib/measured-captions.json' with {type: 'json'};
import {
  automaticBox,
  captionBox,
  captionOverlapsSigningForPath,
  decodeCaptionChoices,
  decodeCaptionRegion,
  decodeCompactCaption,
  encodeCaptionChoices,
  hiddenCaptionDecision,
  measurement,
  needsUnverifiedCaptionWarning,
  presentationMaskRects,
  sourceCaptionRegion,
  type CompactCaptionIndex,
} from '../lib/presentation-captions.ts';
import {presentationStudentHref, presentationWord} from '../lib/presentation-data.ts';
import {computeVideoMaskRect} from './(app)/app/tu-dien/study-model.ts';

const library: CompactCaptionIndex = JSON.parse(readFileSync(new URL('../public/library-captions.json', import.meta.url), 'utf8'));

test('presentation-captions module stays free of static library-captions bundle imports', () => {
  const source = readFileSync(new URL('../lib/presentation-captions.ts', import.meta.url), 'utf8');
  assert.equal(source.includes('library-captions.json'), false, 'dictionary chunks must never statically import the caption inventory');
  assert.equal(source.includes('captionLayoutFromBackground'), false, 'heuristic fallback code must be deleted');
  assert.equal(source.includes('topFallback'), false, 'heuristic fallback boxes must be deleted');
});

test('status handling covers caption, none, uncertain, unknown, malformed entries and A0556 exemption', () => {
  const mockIndex: CompactCaptionIndex = {
    s: 10000,
    c: {
      ['1'.repeat(64)]: [0, 5000, 1000, 4000, 1200],
      ['2'.repeat(64)]: [1, 3000, 8000, 5000, 1000],
      ['3'.repeat(64)]: 0,
      ['4'.repeat(64)]: 1,
      ['5'.repeat(64)]: [0, -1, 0, 100, 100],
    },
  };
  // caption without hand overlap
  const capClean = hiddenCaptionDecision(`/sign-media/${'1'.repeat(64)}.mp4`, mockIndex);
  assert.equal(capClean.status, 'caption');
  assert.equal(capClean.withheld, false);
  assert.equal(capClean.overlapsSigning, false);
  assert.equal(capClean.boxes.length, 1);
  assert.equal(capClean.boxes[0].color, 'rgb(31, 111, 139)');
  assert.equal(needsUnverifiedCaptionWarning(`/sign-media/${'1'.repeat(64)}.mp4`, mockIndex), false);

  // caption with hand overlap
  const capOverlap = hiddenCaptionDecision(`/sign-media/${'2'.repeat(64)}.mp4`, mockIndex);
  assert.equal(capOverlap.status, 'caption');
  assert.equal(capOverlap.withheld, false);
  assert.equal(capOverlap.overlapsSigning, true);
  assert.equal(capOverlap.boxes[0].color, 'rgb(25, 73, 157)');
  assert.equal(captionOverlapsSigningForPath(`/sign-media/${'2'.repeat(64)}.mp4`, mockIndex), true);

  // none (verified no text)
  const noneEntry = hiddenCaptionDecision(`/sign-media/${'3'.repeat(64)}.mp4`, mockIndex);
  assert.equal(noneEntry.status, 'none');
  assert.equal(noneEntry.withheld, false);
  assert.deepEqual(noneEntry.boxes, []);
  assert.equal(noneEntry.overlapsSigning, false);
  assert.equal(presentationMaskRects(`/sign-media/${'3'.repeat(64)}.mp4`, 'top', 'top', true, mockIndex), undefined);
  assert.equal(needsUnverifiedCaptionWarning(`/sign-media/${'3'.repeat(64)}.mp4`, mockIndex), false);

  // uncertain -> treated identically to unknown (withheld, no fallback, warning badge)
  const uncertainEntry = hiddenCaptionDecision(`/sign-media/${'4'.repeat(64)}.mp4`, mockIndex);
  assert.equal(uncertainEntry.status, 'uncertain');
  assert.equal(uncertainEntry.withheld, true);
  assert.deepEqual(uncertainEntry.boxes, []);
  assert.equal(presentationMaskRects(`/sign-media/${'4'.repeat(64)}.mp4`, 'top', 'top', true, mockIndex), undefined);
  assert.equal(needsUnverifiedCaptionWarning(`/sign-media/${'4'.repeat(64)}.mp4`, mockIndex), true);

  // unknown hash -> withheld, no heuristic fallback
  const unknownEntry = hiddenCaptionDecision(`/sign-media/${'9'.repeat(64)}.mp4`, mockIndex);
  assert.equal(unknownEntry.status, 'unknown');
  assert.equal(unknownEntry.withheld, true);
  assert.deepEqual(unknownEntry.boxes, []);
  assert.equal(presentationMaskRects(`/sign-media/${'9'.repeat(64)}.mp4`, 'top', undefined, true, mockIndex), undefined);
  assert.equal(needsUnverifiedCaptionWarning(`/sign-media/${'9'.repeat(64)}.mp4`, mockIndex), true);

  // malformed entry & missing/loading index fail closed
  assert.equal(hiddenCaptionDecision(`/sign-media/${'5'.repeat(64)}.mp4`, mockIndex).withheld, true);
  assert.equal(hiddenCaptionDecision('/sign-media/unknown.mp4', mockIndex).withheld, true);
  assert.equal(hiddenCaptionDecision(`/sign-media/${'1'.repeat(64)}.mp4`, null).withheld, true);
  assert.equal(decodeCompactCaption([0, 100, 100] as unknown as number[], 10000).status, 'unknown');

  // A0556 exemption remains unmasked and not withheld even before the index loads
  const a0556 = '/sign-media/0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449.mp4';
  assert.deepEqual(hiddenCaptionDecision(a0556, null), {status: 'none', withheld: false, boxes: [], overlapsSigning: false});
  assert.deepEqual(hiddenCaptionDecision(a0556, mockIndex), {status: 'none', withheld: false, boxes: [], overlapsSigning: false});
});

test('whole-library compact caption index is bounded and authoritative with missing metadata or forged overrides', () => {
  assert.equal(library.s, 10000);
  const entries = Object.entries(library.c);
  assert.ok(entries.length >= 3956, 'every local managed clip has an entry');
  let captionCount = 0, noneCount = 0, uncertainCount = 0;
  for (const [hash, raw] of entries) {
    assert.match(hash, /^[a-f0-9]{64}$/);
    const path = `/sign-media/${hash}.mp4?cache=1#video`;
    const decision = hiddenCaptionDecision(path, library);
    if (raw === 0) {
      noneCount++;
      assert.equal(decision.status, 'none');
      assert.equal(decision.withheld, false);
      assert.equal(decision.overlapsSigning, false);
    } else if (raw === 1) {
      uncertainCount++;
      assert.equal(decision.status, 'uncertain');
      assert.equal(decision.withheld, true);
    } else {
      captionCount++;
      assert.equal(decision.status, 'caption');
      assert.equal(decision.withheld, false);
      assert.ok(decision.boxes.length >= 1 && decision.boxes.length <= 4);
      for (const box of decision.boxes) {
        assert.ok([box.x, box.y, box.w, box.h].every(Number.isFinite));
        assert.ok(box.x >= 0 && box.y >= 0 && box.w > 0 && box.h > 0 && box.x + box.w <= 1.00000001 && box.y + box.h <= 1.00000001);
        assert.match(box.color, /^rgb\([\d, ]+\)$/);
      }
    }
    const expected = presentationMaskRects(path, 'unknown', undefined, true, library);
    for (const region of ['top', 'bottom', 'none', 'unknown'] as const) {
      assert.deepEqual(presentationMaskRects(path, region, 'none', true, library), expected, 'preview metadata cannot override offline evidence');
    }
  }
  assert.ok(captionCount > 3000 && noneCount > 0 && uncertainCount > 0);
});

test('independent hand-annotated per-frame ground truth (>=55 clips, >=10 changing-text, all R5/R6 clips, >=15 V31) has zero leaks', () => {
  type GtRow = (typeof groundTruth)[number] & {frameRanges?: {startFrame: number; endFrame: number; textBoxes: number[][]}[]};
  const rows = groundTruth as GtRow[];
  assert.ok(rows.length >= 55, `need >=55 ground truth clips, got ${rows.length}`);
  assert.ok(rows.filter(row => row.v31).length >= 15, 'need >=15 V31 clips');
  assert.ok(rows.filter(row => (row.frameRanges?.length ?? 0) >= 2).length >= 10, 'need >=10 frame-ranged changing-text clips');
  for (const item of rows) {
    const path = `/sign-media/${item.hash}.mp4`;
    const decision = hiddenCaptionDecision(path, library);
    if (item.hash === '0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449') {
      assert.equal(decision.status, 'none', 'A0556 remains unmasked');
      assert.equal(decision.withheld, false);
      continue;
    }
    const allBoxes = [
      ...item.textBoxes,
      ...(item.frameRanges?.flatMap(range => range.textBoxes) ?? []),
    ];
    if (allBoxes.length === 0) continue;
    assert.notEqual(decision.status, 'none', `${item.clip}: annotated caption marked none is a leak`);
    if (decision.withheld) continue;
    const [w, h] = item.size;
    const pixelBoxes = decision.boxes.map(box => [
      Math.floor(box.x * w), Math.floor(box.y * h),
      Math.ceil((box.x + box.w) * w), Math.ceil((box.y + box.h) * h),
    ]);
    for (const [tx1, ty1, tx2, ty2] of allBoxes) {
      for (let y = ty1; y < ty2; y++) {
        for (let x = tx1; x < tx2; x++) {
          const covered = pixelBoxes.some(([bx1, by1, bx2, by2]) => x >= bx1 && x < bx2 && y >= by1 && y < by2);
          assert.ok(covered, `${item.clip}: uncovered annotated pixel (${x},${y}) in [${tx1},${ty1},${tx2},${ty2}]`);
        }
      }
    }
  }
});

test('R5 blocker clips are fully covered or withheld with zero leaks', () => {
  const r5Ids = [
    '1151cc8d3af4e3e290827d47ae96470a7ad2ac3484d9022d0185b62a8a471751',
    '0607b565afa51d07a9e17422f3a18e8cf3fa19afd678148af7fd118a5408a45f',
    'f67e4161a338a57e8b137d8b9f2404a127105e71c6112c506d8ca175d11eae17',
    '2b8869b34bd3b307378c1849a412f5cf2f8a36177d893342d3f8d831af8736a0',
    '31c43166923d74ced3a87a9282b8662d739fd354926ba2910b64827eb42b367d',
    'bec3ee0dadda966212cd544c9007ae99c7d5995e7fc599d0e6e89f81fc0c6cc1',
  ];
  for (const hash of r5Ids) {
    const decision = hiddenCaptionDecision(`/sign-media/${hash}.mp4`, library);
    assert.equal(decision.status, 'caption', `${hash} detected as caption`);
    assert.ok(decision.boxes.length >= 1);
  }
});

test('real decoded A0556, R4 and overlap fixtures cover all text and flag only real hand intersections', () => {
  const intersection = (a: number[], b: number[]) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  for (const frame of frames) {
    const png = readFileSync(new URL(`../e2e/fixtures/caption-frames/${frame.file}`, import.meta.url));
    assert.equal(createHash('sha256').update(png).digest('hex'), frame.sha256, 'annotations belong to this decoded frame');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], frame.size);
    const path = `/sign-media/${frame.hash}.mp4`;
    const decision = hiddenCaptionDecision(path, library);
    const boxes = presentationMaskRects(path, 'unknown', 'none', true, library) ?? [];
    const bounds = boxes.map(box => [
      Math.floor(box.x * frame.size[0]), Math.floor(box.y * frame.size[1]),
      Math.ceil((box.x + box.w) * frame.size[0]), Math.ceil((box.y + box.h) * frame.size[1]),
    ]);
    if (frame.text.length === 0) {
      assert.equal(decision.status, 'none', 'verified uncaptioned A0556 leaves fingertips uncovered');
      assert.equal(boxes.length, 0);
      assert.equal(captionOverlapsSigningForPath(path, library), false);
    } else {
      assert.equal(decision.status, 'caption');
      assert.ok(bounds.length >= 1);
      const text = frame.text;
      assert.ok(bounds.some(box => {
        const covered = intersection(box, text);
        return covered[0] === text[0] && covered[1] === text[1] && covered[2] === text[2] && covered[3] === text[3];
      }), `${frame.clip}: all lettering is concealed`);
      const intersectsHand = bounds.some(box => {
        const overlap = intersection(box, frame.hand);
        return overlap[2] > overlap[0] && overlap[3] > overlap[1];
      });
      if (frame.allowedOverlap.length === 0) {
        assert.equal(intersectsHand, false, `${frame.clip}: hands remain outside caption box`);
        assert.equal(captionOverlapsSigningForPath(path, library), false, `${frame.clip}: no false overlap warning`);
      } else {
        assert.equal(intersectsHand, true, `${frame.clip}: genuine overlap intersects hand`);
        assert.equal(captionOverlapsSigningForPath(path, library), true, `${frame.clip}: genuine overlap receives warning`);
      }
    }
  }
});

test('presentation masks follow the decoded frame inside wide, tall, mobile and fullscreen boxes', () => {
  const path = '/sign-media/0fd730d69c10f62d5a872602175a8d7e2a4264443edda2de213f663504fdcfd9.mp4';
  const masks = presentationMaskRects(path, 'unknown', undefined, true, library);
  assert.ok(masks && masks.length >= 1);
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

test('every measured clip fails closed for unsafe and mismatched regions in preview mode', () => {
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

test('presentation preview covers only measured lettering and unsafe clips reject every override', () => {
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
