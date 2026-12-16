"""Decode R4's sorted 150 teal / 50 blue sample and fixtures against runtime masks.

Independent oracle: all-frame majority white lettering in the source caption band,
excluding left source logos/variant labels; warm pixels screen hand candidates.
This is a conservative pixel check, not anatomical or semantic expert approval.
Run using the AI venv Python -I from repository root.
"""
import argparse
import json
from pathlib import Path
import subprocess

import cv2
import numpy as np


def read(path):
    cap = cv2.VideoCapture(str(path))
    try:
        expected = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        frames = []
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            frames.append(frame)
        assert len(frames) == expected > 0, path.name
        return frames
    finally:
        cap.release()


def background(frame):
    rgb = frame[frame.shape[0]//2, 0, ::-1].astype(int)
    if np.abs(rgb - (31, 111, 139)).max() <= 20:
        return 'top'
    if np.abs(rgb - (25, 73, 157)).max() <= 20:
        return 'bottom'
    return 'none'


def text_bounds(frames, region):
    if region == 'none':
        return []
    top, bottom = (15, 55) if region == 'top' else (270, 360)
    whites = []
    for frame in frames:
        band = frame[top:bottom].astype(np.int16)
        b, g, r = np.moveaxis(band, -1, 0)
        whites.append((band.min(axis=2) > 175) & ~((r-g > 9) & (r-b > 12)))
    majority = np.mean(whites, axis=0) > .5
    # R4 notes that the separate left 'CACH 1/2' variant labels are not answer text.
    _, _, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(majority.astype(np.uint8), np.ones((3, 31), np.uint8)))
    answer = np.zeros_like(majority)
    for x, y, w, h, _ in stats[1:]:
        if x+w >= frames[0].shape[1]*.8:
            answer[y:y+h, x:x+w] |= majority[y:y+h, x:x+w]
    majority = answer
    if not majority.any():
        return []
    x, y, w, h = cv2.boundingRect(majority.astype(np.uint8))
    return [x, top+y, x+w, top+y+h]


def check(path, frames, region, masks, entry):
    height, width = frames[0].shape[:2]
    boxes = masks[path.stem]
    covered = np.zeros((height, width), bool)
    for box in boxes:
        # Same outward integer rounding as computeVideoMaskRect at intrinsic size.
        x, y = np.floor([box['x']*width, box['y']*height]).astype(int)
        right, bottom = np.ceil([(box['x']+box['w'])*width, (box['y']+box['h'])*height]).astype(int)
        covered[y:bottom, x:right] = True
    text = text_bounds(frames, region)
    text_covered = not text or covered[text[1]:text[3], text[0]:text[2]].all()
    hits = []
    for index, frame in enumerate(frames):
        # Test only the pixels actually painted by the renderer.
        b, g, r = frame[covered].astype(np.int16).T
        if ((r > 75) & (r-g > 9) & (r-b > 12)).sum() >= 4:
            hits.append(index)
    return dict(hash=path.stem, frames=len(frames), region=region, text=text,
                textFullyCovered=bool(text_covered), handCandidateFrames=len(hits),
                overlapsSigning=entry['overlapsSigning'], noCaption=not entry['boxes'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--media', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--sample', type=Path, help='Replay reviewClips from an earlier sweep without reselecting the sample')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    website = Path('apps/website')
    entries = json.loads((website/'lib/library-captions.json').read_text())
    assert set(entries) == {path.stem for path in args.media.glob('*.mp4')}, 'inventory must cover every local MP4 exactly'
    script = """
import data from './lib/library-captions.json' with {type:'json'};
import {presentationMaskRects} from './lib/presentation-captions.ts';
console.log(JSON.stringify(Object.fromEntries(Object.keys(data).map(hash =>
 [hash,presentationMaskRects(`/sign-media/${hash}.mp4`,'unknown','none',true) ?? []]))));
"""
    masks = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=website, text=True))
    fixtures = json.loads((website/'e2e/fixtures/presentation-captions.json').read_text(encoding='utf8'))
    fixture_ids = {Path(row['videoUrl']).stem for row in fixtures}
    regression_ids = {'5ba502a7ed2485e78ef90581c4526c758e0ec69bf4ff3d86d7999c29bcef5181',
                      '0a717c6f4f10f39aec69c65b550914cd389a879eb005a03afc5875ab2bb206f8',
                      '0c1acb73299f0960068b97977efdf5e2e4746f75194b9f86b0443460bfcec3f4',
                      '94a26eb2dac3ff16e15c0c403f78dbd9db7b1dea346f844dbaa0d6703e3f9b17'}
    # Exclude the original 13 fixtures, just as R4 did before FIX4 added regressions.
    original_fixture_ids = fixture_ids - regression_ids
    sample_ids = None
    if args.sample:
        sample_ids = {row['hash'] for row in json.loads(args.sample.read_text(encoding='utf8'))['reviewClips']}
        assert len(sample_ids) == 200
    selected, counts = [], dict(top=0, bottom=0)
    for path in sorted(args.media.glob('*.mp4')):
        if sample_ids is not None and path.stem not in sample_ids:
            continue
        if path.stem in original_fixture_ids:
            continue
        cap = cv2.VideoCapture(str(path))
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(cap.get(cv2.CAP_PROP_FRAME_COUNT))//2)
        ok, mid = cap.read()
        cap.release()
        assert ok, path.name
        if mid.shape != (360, 640, 3):
            continue
        region = background(mid)
        if region == 'none' or counts[region] == (150 if region == 'top' else 50):
            continue
        frames = read(path)
        if not text_bounds(frames, region):
            continue
        selected.append(check(path, frames, region, masks, entries[path.stem]))
        counts[region] += 1
        if len(selected) % 25 == 0:
            print(f'Validated {len(selected)}/200 review clips', flush=True)
        if counts == dict(top=150, bottom=50):
            break
    assert len(selected) == 200, counts
    assert sample_ids is None or {row['hash'] for row in selected} == sample_ids
    fixture_rows = []
    for row in fixtures:
        path = args.media / Path(row['videoUrl']).name
        frames = read(path)
        region = row.get('captionRegion', background(frames[len(frames)//2])) if frames[0].shape == (360, 640, 3) else 'none'
        fixture_rows.append(check(path, frames, region, masks, entries[path.stem]))
    def summary(rows):
        return dict(clips=len(rows), frames=sum(r['frames'] for r in rows),
                    textFullyCovered=sum(r['textFullyCovered'] and not r['noCaption'] for r in rows),
                    leaks=sum(not r['textFullyCovered'] for r in rows),
                    unflaggedHandIntersections=sum(bool(r['handCandidateFrames']) and not r['overlapsSigning'] for r in rows),
                    flagged=sum(r['overlapsSigning'] for r in rows), noCaption=sum(r['noCaption'] for r in rows))
    result = dict(method=__doc__, inventoryClips=len(entries), reviewSample=summary(selected),
                  reviewRegions={region: summary([row for row in selected if row['region'] == region]) for region in counts},
                  fixtures=summary(fixture_rows), reviewClips=selected, fixtureClips=fixture_rows)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(json.dumps({k: result[k] for k in ('inventoryClips', 'reviewSample', 'reviewRegions', 'fixtures')}))
    assert all(r['textFullyCovered'] for r in selected+fixture_rows), 'caption leaks; see output'
    assert all(not r['handCandidateFrames'] or r['overlapsSigning'] for r in selected+fixture_rows), 'unflagged hand intersection; see output'


if __name__ == '__main__':
    main()
