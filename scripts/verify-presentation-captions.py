"""Independent presentation caption verifier (FIX5).

Verifies the shipped compact index (apps/website/public/library-captions.json) through
the actual runtime TypeScript decision logic (hiddenCaptionDecision) against:
  1. Hand-annotated ground-truth set (>=40 clips, >=15 V31 clips, all R5 clips,
     R4 regressions, original fixtures, and A0556). Any uncovered annotated text
     pixel is a LEAK; an undetected annotated region ('none') is ALWAYS a LEAK.
     Clips with status 'uncertain'/'unknown' are withheld in hidden mode (0 leaks).
  2. Reconstructed 200-clip R4 sample (150 teal / 50 blue, 28,401 frames).
  3. Complete sweep of all 73 V31-licensed clips (*.v31-license.json), saving a
     visual contact sheet of masked/withheld midpoints to --v31-sheet.
  4. Unindexed/unknown hash check: must be withheld with 0 boxes (no fallback).

Run using the AI venv Python -I from repository root.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess

import cv2
import numpy as np


def read_frames(path):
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


def background_r4(frame):
    rgb = frame[frame.shape[0] // 2, 0, ::-1].astype(int)
    if np.abs(rgb - (31, 111, 139)).max() <= 20:
        return 'top'
    if np.abs(rgb - (25, 73, 157)).max() <= 20:
        return 'bottom'
    return 'none'


def text_bounds_r4(frames, region):
    if region == 'none':
        return []
    top, bottom = (15, 55) if region == 'top' else (270, 360)
    whites = []
    for frame in frames:
        band = frame[top:bottom].astype(np.int16)
        b, g, r = np.moveaxis(band, -1, 0)
        whites.append((band.min(axis=2) > 175) & ~((r - g > 9) & (r - b > 12)))
    majority = np.mean(whites, axis=0) > 0.5
    _, _, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(majority.astype(np.uint8), np.ones((3, 31), np.uint8)))
    answer = np.zeros_like(majority)
    for x, y, w, h, _ in stats[1:]:
        if x + w >= frames[0].shape[1] * 0.8:
            answer[y:y + h, x:x + w] |= majority[y:y + h, x:x + w]
    if not answer.any():
        return []
    x, y, w, h = cv2.boundingRect(answer.astype(np.uint8))
    return [x, top + y, x + w, top + y + h]


def covered_mask(decision, width, height):
    covered = np.zeros((height, width), bool)
    if decision['status'] == 'caption':
        for box in decision['boxes']:
            x = max(0, math.floor(box['x'] * width))
            y = max(0, math.floor(box['y'] * height))
            right = min(width, math.ceil((box['x'] + box['w']) * width))
            bottom = min(height, math.ceil((box['y'] + box['h']) * height))
            covered[y:bottom, x:right] = True
    return covered


def hand_candidate_frames(frames, covered):
    if not covered.any():
        return 0
    hits = 0
    for frame in frames:
        b, g, r = frame[covered].astype(np.int16).T
        if ((r > 75) & (r - g > 9) & (r - b > 12)).sum() >= 4:
            hits += 1
    return hits


def check_annotated(path, item, decision):
    frames = read_frames(path)
    height, width = frames[0].shape[:2]
    assert [width, height] == item['size'], f"{item['clip']}: size mismatch {[width, height]} vs {item['size']}"
    covered = covered_mask(decision, width, height)
    text_boxes = item['textBoxes']
    leaked_pixels = 0
    if text_boxes:
        if decision['withheld']:
            leaked_pixels = 0
        elif decision['status'] == 'none':
            leaked_pixels = sum((x2 - x1) * (y2 - y1) for x1, y1, x2, y2 in text_boxes)
        else:
            for x1, y1, x2, y2 in text_boxes:
                leaked_pixels += int((~covered[y1:y2, x1:x2]).sum())
    hand_hits = 0 if decision['withheld'] else hand_candidate_frames(frames, covered)
    return dict(
        clip=item['clip'],
        hash=item['hash'],
        v31=item['v31'],
        layout=item['layout'],
        frames=len(frames),
        status=decision['status'],
        withheld=decision['withheld'],
        annotatedBoxes=text_boxes,
        leakedPixels=leaked_pixels,
        textFullyCovered=(leaked_pixels == 0),
        handCandidateFrames=hand_hits,
        overlapsSigning=decision['overlapsSigning'],
    )


def check_r4_clip(path, frames, region, decision):
    height, width = frames[0].shape[:2]
    covered = covered_mask(decision, width, height)
    text = text_bounds_r4(frames, region)
    if not text:
        leaked = False
    elif decision['withheld']:
        leaked = False
    elif decision['status'] == 'none':
        leaked = True
    else:
        leaked = not covered[text[1]:text[3], text[0]:text[2]].all()
    hand_hits = 0 if decision['withheld'] else hand_candidate_frames(frames, covered)
    return dict(
        hash=path.stem,
        frames=len(frames),
        region=region,
        status=decision['status'],
        withheld=decision['withheld'],
        text=text,
        textFullyCovered=not leaked,
        handCandidateFrames=hand_hits,
        overlapsSigning=decision['overlapsSigning'],
    )


def render_v31_sheet(media, v31_ids, decisions, out_path):
    cols = 8
    rows = (len(v31_ids) + cols - 1) // cols
    tw, th = 240, 135
    sheet = np.full((rows * (th + 20), cols * tw, 3), 24, dtype=np.uint8)
    counts = {'caption': 0, 'none': 0, 'uncertain': 0, 'unknown': 0}
    for idx, cid in enumerate(v31_ids):
        dec = decisions[cid]
        st = dec['status']
        counts[st] = counts.get(st, 0) + 1
        cap = cv2.VideoCapture(str(media / f'{cid}.mp4'))
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        cap.set(cv2.CAP_PROP_POS_FRAMES, n // 2)
        ok, mid = cap.read()
        cap.release()
        assert ok, cid
        h, w = mid.shape[:2]
        if dec['withheld']:
            mid = cv2.GaussianBlur(mid, (31, 31), 0) // 3
            cv2.putText(mid, f'WITHHELD ({st})', (110, h // 2), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 210, 255), 3)
        elif st == 'caption':
            for box in dec['boxes']:
                x1 = max(0, math.floor(box['x'] * w))
                y1 = max(0, math.floor(box['y'] * h))
                x2 = min(w, math.ceil((box['x'] + box['w']) * w))
                y2 = min(h, math.ceil((box['y'] + box['h']) * h))
                color = (139, 111, 31) if box['y'] < 0.5 else (157, 73, 25)
                cv2.rectangle(mid, (x1, y1), (x2, y2), color, -1)
        r, c = divmod(idx, cols)
        y0, x0 = r * (th + 20), c * tw
        sheet[y0:y0 + th, x0:x0 + tw] = cv2.resize(mid, (tw, th))
        tag_col = (120, 255, 120) if st == 'caption' else (0, 210, 255) if dec['withheld'] else (200, 200, 255)
        ov_mark = '!' if dec['overlapsSigning'] else ''
        cv2.putText(sheet, f'{idx:02d}:{cid[:8]} [{st[0].upper()}{ov_mark}]', (x0 + 4, y0 + th + 14), cv2.FONT_HERSHEY_SIMPLEX, 0.37, tag_col, 1)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), sheet)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--media', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--sample', type=Path, help='Replay 200 reviewClips from an earlier sweep')
    parser.add_argument('--v31-sheet', type=Path, default=Path(r'E:\WorkSpace\SignVoice\Image\PRESMASK-FIX5-v31.png'))
    args = parser.parse_args()
    cv2.setNumThreads(1)

    website = Path('apps/website')
    index_path = website / 'public/library-captions.json'
    index = json.loads(index_path.read_text(encoding='utf8'))
    entries = index['c']
    all_mp4s = {path.stem for path in args.media.glob('*.mp4')}
    assert set(entries) == all_mp4s, 'inventory must cover every local MP4 exactly'

    # Evaluate actual runtime TypeScript decision logic for every hash + an unknown hash.
    unknown_hash = 'f' * 64
    script = """
import {readFileSync} from 'node:fs';
import {hiddenCaptionDecision} from './lib/presentation-captions.ts';
const index = JSON.parse(readFileSync('./public/library-captions.json', 'utf8'));
const keys = [...Object.keys(index.c), '""" + unknown_hash + """'];
console.log(JSON.stringify(Object.fromEntries(keys.map(hash =>
  [hash, hiddenCaptionDecision(`/sign-media/${hash}.mp4`, index)]))));
"""
    decisions = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=website, text=True))
    unk = decisions[unknown_hash]
    assert unk['status'] == 'unknown' and unk['withheld'] is True and unk['boxes'] == [], f'unknown must be withheld: {unk}'

    # 1. Independent hand-annotated ground truth (>=40 clips, >=15 V31).
    gt_items = json.loads((website / 'e2e/fixtures/caption-ground-truth.json').read_text(encoding='utf8'))
    assert len(gt_items) >= 40, f'ground truth requires >=40 clips, got {len(gt_items)}'
    assert sum(1 for x in gt_items if x['v31']) >= 15, 'ground truth requires >=15 V31 clips'
    gt_rows = [check_annotated(args.media / f"{item['hash']}.mp4", item, decisions[item['hash']]) for item in gt_items]
    a0556 = next(r for r in gt_rows if r['hash'] == '0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449')
    assert a0556['status'] == 'none' and not a0556['withheld'], f'A0556 exemption violated: {a0556}'

    # 2. 200-clip R4 sample.
    sample_path = args.sample or (website / 'e2e/fixtures/caption-library-sweep.json')
    sample_ids = {row['hash'] for row in json.loads(sample_path.read_text(encoding='utf8'))['reviewClips']}
    assert len(sample_ids) == 200
    selected = []
    counts = dict(top=0, bottom=0)
    for cid in sorted(sample_ids):
        path = args.media / f'{cid}.mp4'
        frames = read_frames(path)
        region = background_r4(frames[len(frames) // 2])
        assert region in ('top', 'bottom'), cid
        selected.append(check_r4_clip(path, frames, region, decisions[cid]))
        counts[region] += 1
        if len(selected) % 50 == 0:
            print(f'Validated {len(selected)}/200 R4 sample clips', flush=True)

    # 3. Sweep all V31 clips and render contact sheet.
    v31_ids = sorted(p.name.replace('.v31-license.json', '') for p in args.media.glob('*.v31-license.json'))
    assert len(v31_ids) == 73, f'expected 73 V31 clips, got {len(v31_ids)}'
    v31_counts = render_v31_sheet(args.media, v31_ids, decisions, args.v31_sheet)

    def summarize(rows):
        return dict(
            clips=len(rows),
            frames=sum(r['frames'] for r in rows),
            caption=sum(r['status'] == 'caption' for r in rows),
            none=sum(r['status'] == 'none' for r in rows),
            uncertain=sum(r['status'] == 'uncertain' for r in rows),
            leaks=sum(not r['textFullyCovered'] for r in rows),
            unflaggedHandIntersections=sum(bool(r['handCandidateFrames']) and not r['overlapsSigning'] for r in rows),
            flagged=sum(r['overlapsSigning'] for r in rows),
        )

    inv_counts = dict(
        total=len(entries),
        caption=sum(isinstance(v, list) for v in entries.values()),
        none=sum(v == 0 for v in entries.values()),
        uncertain=sum(v == 1 for v in entries.values()),
        overlapsSigning=sum(isinstance(v, list) and v[0] == 1 for v in entries.values()),
    )
    result = dict(
        method='FIX5 independent hand-annotated ground truth + R4 200-clip replay + all 73 V31 sweep',
        inventory=inv_counts,
        unknownWithheld=True,
        groundTruth=summarize(gt_rows),
        reviewSample=summarize(selected),
        reviewRegions={region: summarize([r for r in selected if r['region'] == region]) for region in counts},
        v31Sweep=dict(clips=len(v31_ids), counts=v31_counts, contactSheet=str(args.v31_sheet)),
        groundTruthClips=gt_rows,
        reviewClips=selected,
    )
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps({k: result[k] for k in ('inventory', 'unknownWithheld', 'groundTruth', 'reviewSample', 'v31Sweep')}))

    leaked_gt = [r for r in gt_rows if not r['textFullyCovered']]
    leaked_r4 = [r for r in selected if not r['textFullyCovered']]
    unflagged = [r for r in gt_rows + selected if r['handCandidateFrames'] and not r['overlapsSigning']]
    assert not leaked_gt, f'ground truth leaks: {leaked_gt}'
    assert not leaked_r4, f'R4 sample leaks: {leaked_r4}'
    assert not unflagged, f'unflagged hand intersections: {unflagged}'


if __name__ == '__main__':
    main()
