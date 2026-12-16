"""Independent per-frame presentation caption verifier (FIX6).

Verifies the shipped compact index (apps/website/public/library-captions.json) through
the actual runtime TypeScript decision logic (hiddenCaptionDecision) against:
  1. Negative-control proof: R6 blocker clips (0607b565, 54c6d824) MUST FAIL on the old
     6089c3b4 index and PASS on the new index.
  2. Extended hand-annotated ground-truth set (>=55 clips, including >=10 frame-ranged
     changing-text clips, all R5/R6 clips, R4 regressions, original fixtures, and A0556).
     Text coverage is checked on EVERY frame against the annotation valid at that frame.
     Any uncovered annotated text pixel is a LEAK; missing expected text ('none') is a LEAK.
     Clips with status 'uncertain'/'unknown' are withheld in hidden mode (0 leaks).
  3. Reconstructed 200-clip R4 sample (150 teal / 50 blue, 28,401 frames).
     Empty R4 detections NEVER return textFullyCovered=True (unless withheld).
  4. Fresh disjoint random 100-clip sample checked against independent per-frame text
     detections across all frames + all-frame hand-candidate intersection check.
  5. Complete sweep of all 73 V31-licensed clips (*.v31-license.json), saving a
     visual contact sheet of masked/withheld midpoints to --v31-sheet.
  6. Unindexed/unknown hash check: must be withheld with 0 boxes (no fallback).

Never imports scripts/extract-presentation-captions.py. Run using the AI venv Python -I.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
import math
import os
from pathlib import Path
import random
import subprocess

import cv2
import numpy as np

R6_CLIPS = (
    '0607b565afa51d07a9e17422f3a18e8cf3fa19afd678148af7fd118a5408a45f',
    '54c6d824883c090c6f792703d8f5fcf2d2f85c415ea136814f4a1a50094f0d5c',
)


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


def expected_boxes_for_frame(item, frame_index):
    ranges = item.get('frameRanges')
    if ranges:
        boxes = []
        for entry in ranges:
            if entry['startFrame'] <= frame_index <= entry['endFrame']:
                boxes.extend(entry['textBoxes'])
        return boxes
    return item['textBoxes']


def check_annotated(path, item, decision):
    frames = read_frames(path)
    height, width = frames[0].shape[:2]
    assert [width, height] == item['size'], f"{item['clip']}: size mismatch {[width, height]} vs {item['size']}"
    covered = covered_mask(decision, width, height)
    total_leaked_pixels = 0
    leaked_frames = 0
    first_leak_frame = None
    frames_with_text = 0
    for fidx in range(len(frames)):
        boxes = expected_boxes_for_frame(item, fidx)
        if not boxes:
            continue
        frames_with_text += 1
        if decision['withheld']:
            frame_leak = 0
        elif decision['status'] == 'none':
            frame_leak = sum((x2 - x1) * (y2 - y1) for x1, y1, x2, y2 in boxes)
        else:
            frame_leak = sum(int((~covered[y1:y2, x1:x2]).sum()) for x1, y1, x2, y2 in boxes)
        if frame_leak > 0:
            total_leaked_pixels += frame_leak
            leaked_frames += 1
            if first_leak_frame is None:
                first_leak_frame = fidx

    hand_hits = 0 if decision['withheld'] else hand_candidate_frames(frames, covered)
    return dict(
        clip=item['clip'],
        hash=item['hash'],
        v31=item['v31'],
        layout=item['layout'],
        frames=len(frames),
        framesWithAnnotatedText=frames_with_text,
        hasFrameRanges=bool(item.get('frameRanges')),
        status=decision['status'],
        withheld=decision['withheld'],
        annotatedBoxes=item['textBoxes'],
        frameRanges=item.get('frameRanges', []),
        leakedPixels=total_leaked_pixels,
        leakedFrames=leaked_frames,
        firstLeakFrame=first_leak_frame,
        textFullyCovered=(total_leaked_pixels == 0),
        handCandidateFrames=hand_hits,
        overlapsSigning=decision['overlapsSigning'],
    )


def check_r4_clip(path, frames, region, decision):
    height, width = frames[0].shape[:2]
    covered = covered_mask(decision, width, height)
    text = text_bounds_r4(frames, region)
    # FIX6: an empty detection on a captioned region NEVER silently passes as covered.
    detection_missing = (region != 'none') and (not text)
    if decision['withheld']:
        leaked = False
    elif detection_missing:
        leaked = True
    elif not text:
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
        detectionMissing=detection_missing,
        textFullyCovered=not leaked,
        handCandidateFrames=hand_hits,
        overlapsSigning=decision['overlapsSigning'],
    )


def independent_logo_ignore(mid):
    """Independent channel-logo mask for the fresh random 100-clip per-frame audit."""
    h, w = mid.shape[:2]
    ignore = np.zeros((h, w), dtype=bool)
    if w <= h or w < 160 or h < 90:
        return ignore
    border = np.concatenate([
        mid[h // 4:3 * h // 4, 4:min(16, w)].reshape(-1, 3),
        mid[h // 4:3 * h // 4, max(0, w - 16):w - 4].reshape(-1, 3),
    ], axis=0)
    rgb = np.median(border, axis=0)[::-1]
    if np.abs(rgb - (31, 113, 140)).max() <= 28:
        ignore[int(h * 0.05):int(h * 0.30), int(w * 0.01):int(w * 0.18)] = True
        ignore[int(h * 0.84):int(h * 0.99), int(w * 0.76):w] = True
    elif np.abs(rgb - (52, 74, 73)).max() <= 22:
        ignore[0:int(h * 0.12), int(w * 0.60):w] = True
    elif np.abs(rgb - (23, 38, 95)).max() <= 28:
        ignore[0:int(h * 0.16), int(w * 0.86):w] = True
    elif rgb.min() >= 195:
        tr = mid[0:int(h * 0.20), int(w * 0.78):w].astype(np.int16)
        if ((tr[..., 1] > tr[..., 2] + 15) & (tr[..., 1] > 100)).sum() >= 20:
            ignore[0:int(h * 0.26), int(w * 0.75):w] = True
    return ignore


def independent_frame_text_boxes(frame, ignore, ker_th, ker_line, ker_skin, scale):
    """Independent per-frame high-contrast text detector (never imports extractor)."""
    h, w = frame.shape[:2]
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    b, g, r = cv2.split(frame)
    fmax = cv2.max(cv2.max(b, g), r)
    fmin = cv2.min(cv2.min(b, g), r)
    skin = (
        (r > 75) & (r < 235) & (g > 45)
        & (cv2.subtract(r, g) > 9) & (cv2.subtract(r, b) > 12)
        & (fmin < 185) & (g > (r >> 2) + (r >> 3) + (r >> 4)) & (b > (r >> 2))
    )
    valid = (~ignore) & (~(cv2.dilate(skin.astype(np.uint8), ker_skin) > 0))
    pad = max(2, int(round(2 * scale)))
    valid[:pad, :] = False
    valid[-pad:, :] = False
    valid[:, :pad] = False
    valid[:, -pad:] = False

    gx = np.abs(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3))
    gy = np.abs(cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
    sharp = (gx >= 55.0)
    wth = cv2.morphologyEx(fmax, cv2.MORPH_TOPHAT, ker_th)
    closed = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, ker_th)
    bth = cv2.subtract(closed, gray)
    max_gh = int(round(56 * scale))

    boxes = []
    for mask in ((wth >= 55) & (fmax >= 165) & sharp & valid, (bth >= 55) & (closed >= 145) & sharp & valid):
        if not mask.any():
            continue
        # Remove isolated 1-2px speckles before grouping into candidate text lines.
        n0, lbl0, st0, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4)
        if n0 <= 1:
            continue
        ok0 = (st0[1:, cv2.CC_STAT_AREA] >= 3) & (st0[1:, cv2.CC_STAT_HEIGHT] >= 2) & (st0[1:, cv2.CC_STAT_HEIGHT] <= max_gh)
        if not ok0.any():
            continue
        lut0 = np.zeros(n0, dtype=np.uint8)
        lut0[1:] = ok0.astype(np.uint8)
        m_u8 = lut0[lbl0]
        grouped = cv2.dilate(m_u8, ker_line)
        num, _, stats, _ = cv2.connectedComponentsWithStats(grouped, connectivity=4)
        for i in range(1, num):
            x, y, cw, ch, _ = stats[i]
            sub = m_u8[y:y + ch, x:x + cw]
            bx, by, bw, bh = cv2.boundingRect(sub)
            if bh < max(6, int(round(7 * scale))) or bh > int(round(65 * scale)) or bw < max(12, int(round(12 * scale))):
                continue
            if bw < bh * 1.0:
                continue
            tight = sub[by:by + bh, bx:bx + bw]
            pix = int(tight.sum())
            fill = pix / float(bw * bh)
            if pix < int(round(24 * scale * scale)) or fill < 0.08 or fill > 0.72:
                continue
            rx1, ry1, rx2, ry2 = x + bx, y + by, x + bx + bw, y + by + bh
            sx = float(gx[ry1:ry2, rx1:rx2].mean())
            sy = float(gy[ry1:ry2, rx1:rx2].mean())
            if sx < 72.0 or sx < 0.80 * sy:
                continue
            r0, r1 = int(bh * 0.2), max(int(bh * 0.2) + 1, int(bh * 0.8))
            mid_band = tight[r0:r1, :]
            trans = ((mid_band[:, 1:] > 0) & (mid_band[:, :-1] == 0)).sum(axis=1) + (mid_band[:, 0] > 0)
            if int(trans.max()) < 4 or float(trans.mean()) < 2.2:
                continue
            nc, _, sc, _ = cv2.connectedComponentsWithStats(tight)
            glyph_cnt = sum(1 for k in range(1, nc) if sc[k, cv2.CC_STAT_AREA] >= 3)
            cx = (rx1 + rx2) / (2.0 * w)
            cy = (ry1 + ry2) / (2.0 * h)
            in_torso = (0.20 < cx < 0.80) and (0.25 < cy < 0.72)
            if in_torso and (glyph_cnt < 3 or bw < int(round(48 * scale))):
                continue
            if glyph_cnt < 2:
                continue
            boxes.append((rx1, ry1, rx2, ry2))
    return boxes


def _check_fresh_worker(item):
    path, decision = item
    cv2.setNumThreads(1)
    return check_fresh_random_clip(path, decision)


def check_fresh_random_clip(path, decision):
    frames = read_frames(path)
    height, width = frames[0].shape[:2]
    covered = covered_mask(decision, width, height)
    hand_hits = 0 if decision['withheld'] else hand_candidate_frames(frames, covered)
    leaked_frames = 0
    leaked_pixels = 0
    first_leak_frame = None

    if not decision['withheld']:
        if min(width, height) > 380:
            f_scale = 360.0 / min(width, height)
            ww, wh = max(16, int(round(width * f_scale))), max(16, int(round(height * f_scale)))
        else:
            ww, wh = width, height
        scale = min(ww, wh) / 360.0
        cov_w = cv2.resize(covered.astype(np.uint8), (ww, wh), interpolation=cv2.INTER_NEAREST) > 0 if (ww, wh) != (width, height) else covered
        mid_f = cv2.resize(frames[len(frames) // 2], (ww, wh), interpolation=cv2.INTER_AREA) if (ww, wh) != (width, height) else frames[len(frames) // 2]
        ignore = independent_logo_ignore(mid_f)
        k_th = max(9, int(round(19 * scale)) | 1)
        ker_th = cv2.getStructuringElement(cv2.MORPH_RECT, (k_th, k_th))
        ker_line = cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, int(round(29 * scale))), max(3, int(round(4 * scale)))))
        k_skin = max(7, int(round(9 * scale)) | 1)
        ker_skin = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_skin, k_skin))

        for fidx, frame in enumerate(frames):
            wf = cv2.resize(frame, (ww, wh), interpolation=cv2.INTER_AREA) if (ww, wh) != (width, height) else frame
            tboxes = independent_frame_text_boxes(wf, ignore, ker_th, ker_line, ker_skin, scale)
            if not tboxes:
                continue
            frame_leak = 0
            for x1, y1, x2, y2 in tboxes:
                uncovered = int((~cov_w[y1:y2, x1:x2]).sum())
                # Ignore 1-2px edge anti-aliasing tolerance; any substantial uncovered glyph area is a leak.
                if uncovered > max(8, int(0.05 * (x2 - x1) * (y2 - y1))):
                    frame_leak += uncovered
            if frame_leak > 0:
                leaked_frames += 1
                leaked_pixels += frame_leak
                if first_leak_frame is None:
                    first_leak_frame = fidx

    return dict(
        hash=path.stem,
        frames=len(frames),
        status=decision['status'],
        withheld=decision['withheld'],
        leakedPixels=leaked_pixels,
        leakedFrames=leaked_frames,
        firstLeakFrame=first_leak_frame,
        textFullyCovered=(leaked_pixels == 0),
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
        fw_mark = 'W' if st == 'caption' and any(b['x'] <= 0.001 and b['w'] >= 0.999 for b in dec['boxes']) else ''
        cv2.putText(sheet, f'{idx:02d}:{cid[:8]} [{st[0].upper()}{ov_mark}{fw_mark}]', (x0 + 4, y0 + th + 14), cv2.FONT_HERSHEY_SIMPLEX, 0.36, tag_col, 1)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), sheet)
    return counts


def evaluate_runtime_decisions(website, index_json_str, keys):
    script = """
import {hiddenCaptionDecision} from './lib/presentation-captions.ts';
const input = JSON.parse(await new Promise(resolve => {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => { buf += d; });
  process.stdin.on('end', () => resolve(buf));
}));
console.log(JSON.stringify(Object.fromEntries(input.keys.map(hash =>
  [hash, hiddenCaptionDecision(`/sign-media/${hash}.mp4`, input.index)]))));
"""
    payload = json.dumps({'index': json.loads(index_json_str), 'keys': keys})
    out = subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=website, input=payload, text=True)
    return json.loads(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--media', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--sample', type=Path, help='Replay 200 reviewClips from an earlier sweep')
    parser.add_argument('--old-index', type=Path, help='Old 6089c3b4 index JSON for R6 negative-control proof (defaults to git show 6089c3b4:...)')
    parser.add_argument('--fresh-seed', type=int, default=121616)
    parser.add_argument('--fresh-count', type=int, default=100)
    parser.add_argument('--v31-sheet', type=Path, default=Path(r'E:\WorkSpace\SignVoice\Image\PRESMASK-FIX6-v31.png'))
    args = parser.parse_args()
    cv2.setNumThreads(1)

    website = Path('apps/website')
    index_path = website / 'public/library-captions.json'
    index_text = index_path.read_text(encoding='utf8')
    index = json.loads(index_text)
    entries = index['c']
    scale_int = index['s']
    all_mp4s = {path.stem for path in args.media.glob('*.mp4')}
    assert set(entries) == all_mp4s, 'inventory must cover every local MP4 exactly'

    # Evaluate actual runtime TypeScript decision logic for every hash + an unknown hash.
    unknown_hash = 'f' * 64
    decisions = evaluate_runtime_decisions(website, index_text, [*entries.keys(), unknown_hash])
    unk = decisions[unknown_hash]
    assert unk['status'] == 'unknown' and unk['withheld'] is True and unk['boxes'] == [], f'unknown must be withheld: {unk}'

    # 1. Independent hand-annotated per-frame ground truth (>=55 clips, >=10 frame-ranged changing clips).
    gt_items = json.loads((website / 'e2e/fixtures/caption-ground-truth.json').read_text(encoding='utf8'))
    assert len(gt_items) >= 55, f'ground truth requires >=55 clips, got {len(gt_items)}'
    assert sum(1 for x in gt_items if x['v31']) >= 15, 'ground truth requires >=15 V31 clips'
    assert sum(1 for x in gt_items if x.get('frameRanges')) >= 10, 'ground truth requires >=10 frame-ranged changing-text clips'

    # 1a. Negative-control proof: R6 clips MUST FAIL on the old 6089c3b4 index!
    if args.old_index:
        old_index_text = args.old_index.read_text(encoding='utf8')
    else:
        old_index_text = subprocess.check_output(['git', 'show', '6089c3b4:apps/website/public/library-captions.json'], text=True)
    old_decisions = evaluate_runtime_decisions(website, old_index_text, list(R6_CLIPS))
    r6_proof = []
    for cid in R6_CLIPS:
        item = next(x for x in gt_items if x['hash'] == cid)
        old_row = check_annotated(args.media / f'{cid}.mp4', item, old_decisions[cid])
        new_row = check_annotated(args.media / f'{cid}.mp4', item, decisions[cid])
        assert not old_row['textFullyCovered'] and old_row['leakedPixels'] > 0, f'R6 clip {cid[:8]} MUST fail on old 6089c3b4 index: {old_row}'
        assert new_row['textFullyCovered'] and new_row['leakedPixels'] == 0, f'R6 clip {cid[:8]} MUST pass on new index: {new_row}'
        r6_proof.append(dict(
            clip=item['clip'],
            hash=cid,
            old6089c3b4=dict(status=old_row['status'], leakedPixels=old_row['leakedPixels'], leakedFrames=old_row['leakedFrames'], firstLeakFrame=old_row['firstLeakFrame'], passed=old_row['textFullyCovered']),
            newIndex=dict(status=new_row['status'], leakedPixels=new_row['leakedPixels'], leakedFrames=new_row['leakedFrames'], passed=new_row['textFullyCovered']),
        ))
    print('R6 negative-control proof PASS:', json.dumps(r6_proof), flush=True)

    # 1b. Check all ground truth clips per frame.
    gt_rows = [check_annotated(args.media / f"{item['hash']}.mp4", item, decisions[item['hash']]) for item in gt_items]
    a0556 = next(r for r in gt_rows if r['hash'] == '0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449')
    assert a0556['status'] == 'none' and not a0556['withheld'], f'A0556 exemption violated: {a0556}'

    # 2. 200-clip R4 sample (with fixed empty-detection handling).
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

    # 3. Sweep all 73 V31 clips and render updated contact sheet.
    v31_ids = sorted(p.name.replace('.v31-license.json', '') for p in args.media.glob('*.v31-license.json'))
    assert len(v31_ids) == 73, f'expected 73 V31 clips, got {len(v31_ids)}'
    v31_counts = render_v31_sheet(args.media, v31_ids, decisions, args.v31_sheet)

    # 4. Fresh random 100-clip sample disjoint from GT, R4-200 and V31, checked per frame.
    excluded = {item['hash'] for item in gt_items} | sample_ids | set(v31_ids)
    pool_ids = sorted(all_mp4s - excluded)
    fresh_ids = random.Random(args.fresh_seed).sample(pool_ids, args.fresh_count)
    fresh_items = [(args.media / f'{cid}.mp4', decisions[cid]) for cid in fresh_ids]
    fresh_rows = []
    with ProcessPoolExecutor(max_workers=min(12, os.cpu_count() or 4)) as pool:
        for idx, row in enumerate(pool.map(_check_fresh_worker, fresh_items, chunksize=2), 1):
            fresh_rows.append(row)
            if idx % 25 == 0:
                print(f'Validated {idx}/{len(fresh_ids)} fresh random per-frame clips', flush=True)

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

    full_width_clips = sum(
        1 for v in entries.values()
        if isinstance(v, list) and any(v[i] == 0 and v[i + 2] == scale_int for i in range(1, len(v), 4))
    )
    inv_counts = dict(
        total=len(entries),
        caption=sum(isinstance(v, list) for v in entries.values()),
        none=sum(v == 0 for v in entries.values()),
        uncertain=sum(v == 1 for v in entries.values()),
        overlapsSigning=sum(isinstance(v, list) and v[0] == 1 for v in entries.values()),
        fullWidthBands=full_width_clips,
    )
    result = dict(
        method='FIX6 per-frame ground truth + R6 6089c3b4 negative control + R4 200-clip replay + fresh random 100-clip per-frame audit + all 73 V31 sweep',
        inventory=inv_counts,
        unknownWithheld=True,
        r6RegressionProof=r6_proof,
        groundTruth=summarize(gt_rows),
        reviewSample=summarize(selected),
        reviewRegions={region: summarize([r for r in selected if r['region'] == region]) for region in counts},
        freshRandomSample=dict(seed=args.fresh_seed, **summarize(fresh_rows)),
        v31Sweep=dict(clips=len(v31_ids), counts=v31_counts, contactSheet=str(args.v31_sheet)),
        groundTruthClips=gt_rows,
        reviewClips=selected,
        freshRandomClips=fresh_rows,
    )
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps({k: result[k] for k in ('inventory', 'unknownWithheld', 'r6RegressionProof', 'groundTruth', 'reviewSample', 'freshRandomSample', 'v31Sweep')}))

    leaked_gt = [r for r in gt_rows if not r['textFullyCovered']]
    leaked_r4 = [r for r in selected if not r['textFullyCovered']]
    leaked_fresh = [r for r in fresh_rows if not r['textFullyCovered']]
    unflagged = [r for r in gt_rows + selected + fresh_rows if r['handCandidateFrames'] and not r['overlapsSigning']]
    assert not leaked_gt, f'ground truth leaks: {leaked_gt}'
    assert not leaked_r4, f'R4 sample leaks: {leaked_r4}'
    assert not leaked_fresh, f'fresh random 100-clip leaks: {leaked_fresh}'
    assert not unflagged, f'unflagged hand intersections: {unflagged}'


if __name__ == '__main__':
    main()
