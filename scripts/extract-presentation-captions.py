"""Offline full-frame caption inventory v2. Run with the AI venv's Python -I; never modifies media.

Detects static text in any position/colour/polarity (light-on-dark, dark-on-light,
coloured/outlined, multi-line and changing subtitles) by accumulating per-frame static
text-line detections across sampled frames. Ignores a channel logo only when the
clip's border colour matches that known channel signature.

Compact output schema (scale s=10000, outward-rounded integer boxes):
  0 -> none (verified no static text-like region anywhere in the frame)
  1 -> uncertain (ambiguous/cluttered; withheld in hidden mode like unknown)
  [overlapFlag, x1, y1, w1, h1, ...] -> caption (verified opaque boxes + hand flag)
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import gzip
import json
import math
import os
from pathlib import Path
import re

import cv2
import numpy as np

SCALE_INT = 10000


def decode(path, samples=24):
    cap = cv2.VideoCapture(str(path))
    try:
        count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        wanted = set(np.linspace(0, max(0, count - 1), min(count, samples)).astype(int))
        frames = []
        for index in range(count):
            ok = cap.grab()
            if not ok:
                raise ValueError(f'{path.name}: frame {index}/{count} cannot decode')
            if index in wanted:
                ok, frame = cap.retrieve()
                if not ok:
                    raise ValueError(f'{path.name}: frame {index} cannot retrieve')
                frames.append(frame)
        if not frames:
            raise ValueError(f'{path.name}: empty video')
        return np.stack(frames), count
    finally:
        cap.release()


def known_logo_mask(frames):
    """Return boolean mask (True = ignore) ONLY for verified channel logo boxes."""
    h, w = frames.shape[1:3]
    mid = frames[len(frames) // 2]
    ignore = np.zeros((h, w), dtype=bool)
    if w <= h or w < 160 or h < 90:
        return ignore
    border = np.concatenate([
        mid[h // 4:3 * h // 4, 4:min(16, w)].reshape(-1, 3),
        mid[h // 4:3 * h // 4, max(0, w - 16):w - 4].reshape(-1, 3),
    ], axis=0)
    med_rgb = np.median(border, axis=0)[::-1]

    # QIPEDC teal: top-left QIPEDC logo + bottom-right regional credit.
    if np.abs(med_rgb - (31, 113, 140)).max() <= 28:
        ignore[int(h * 0.05):int(h * 0.30), int(w * 0.01):int(w * 0.18)] = True
        ignore[int(h * 0.84):int(h * 0.99), int(w * 0.76):w] = True
        return ignore
    # Hai Ly Song Cham chalkboard: top-right Made with KINEMASTER watermark.
    if np.abs(med_rgb - (52, 74, 73)).max() <= 22:
        ignore[0:int(h * 0.12), int(w * 0.60):w] = True
        return ignore
    # NNKH Ha Noi navy: top-right small dragonfly icon.
    if np.abs(med_rgb - (23, 38, 95)).max() <= 28:
        ignore[0:int(h * 0.16), int(w * 0.86):w] = True
        return ignore
    # Central Deaf Services light background: top-right green hands logo + brand.
    if med_rgb.min() >= 195:
        tr = mid[0:int(h * 0.20), int(w * 0.78):w].astype(np.int16)
        if ((tr[..., 1] > tr[..., 2] + 15) & (tr[..., 1] > 100)).sum() >= 20:
            ignore[0:int(h * 0.26), int(w * 0.75):w] = True
            return ignore
    return ignore


def is_text_cluster(sub_stroke, gray_full, gx, gy, scale, loose=False):
    bx, by, cw, ch_h = cv2.boundingRect(sub_stroke)
    if cw == 0 or ch_h == 0:
        return False
    tight = sub_stroke[by:by + ch_h, bx:bx + cw]
    pix = int(tight.sum())
    if ch_h < max(5, int(round(6 * scale))) or ch_h > int(round(75 * scale)):
        return False
    fill = pix / float(ch_h * cw)
    if fill < 0.06 or fill > 0.78:
        return False
    g_patch = gray_full[gy + by:gy + by + ch_h, gx + bx:gx + bx + cw]
    sx = float(np.abs(cv2.Sobel(g_patch, cv2.CV_32F, 1, 0, ksize=3)).mean())
    sy = float(np.abs(cv2.Sobel(g_patch, cv2.CV_32F, 0, 1, ksize=3)).mean())
    if sx < (0.35 if loose else 0.45) * sy or sx < 6.0:
        return False
    # Single-character alphabet/number captions (e.g. "1", "2", "a", "i") on a uniform flat field.
    if (
        not loose
        and max(3, int(round(3 * scale))) <= cw <= int(round(28 * scale))
        and max(8, int(round(9 * scale))) <= ch_h <= int(round(36 * scale))
        and pix >= int(round(12 * scale * scale))
        and sx >= 14.0
    ):
        pad = max(6, int(round(8 * scale)))
        h_f, w_f = gray_full.shape
        ry1, ry2 = max(0, gy + by - pad), min(h_f, gy + by + ch_h + pad)
        rx1, rx2 = max(0, gx + bx - pad), min(w_f, gx + bx + cw + pad)
        ring = np.ones((ry2 - ry1, rx2 - rx1), dtype=bool)
        ring[gy + by - ry1:gy + by + ch_h - ry1, gx + bx - rx1:gx + bx + cw - rx1] = False
        ring_vals = gray_full[ry1:ry2, rx1:rx2][ring]
        if ring_vals.size >= 20 and float(ring_vals.std()) < 14.0:
            return True
    if pix < int(round((10 if loose else 14) * scale * scale)):
        return False
    if cw < max(8, int(round(10 * scale))):
        return False
    if not loose and cw < ch_h * 0.95:
        return False
    r0 = int(ch_h * 0.2)
    r1 = max(r0 + 1, int(ch_h * 0.8))
    mid_band = tight[r0:r1, :]
    transitions = ((mid_band[:, 1:] > 0) & (mid_band[:, :-1] == 0)).sum(axis=1) + (mid_band[:, 0] > 0)
    max_trans = int(transitions.max()) if transitions.size else 0
    mean_trans = float(transitions.mean()) if transitions.size else 0.0
    if max_trans < (2 if loose else 3) or mean_trans < (1.2 if loose else 1.5):
        return False
    if not loose and cw > 55 * scale and mean_trans < cw / (36.0 * scale):
        return False
    num_c, _, stats_c, _ = cv2.connectedComponentsWithStats(tight)
    if sum(1 for i in range(1, num_c) if stats_c[i, cv2.CC_STAT_AREA] >= 3) < 2:
        return False
    return True


def merge_same_line_boxes(boxes, w, h):
    if len(boxes) <= 1:
        return boxes
    merged = [list(b) for b in boxes]
    changed = True
    while changed:
        changed = False
        out = []
        used = [False] * len(merged)
        for i in range(len(merged)):
            if used[i]:
                continue
            a = list(merged[i])
            used[i] = True
            for j in range(i + 1, len(merged)):
                if used[j]:
                    continue
                b = merged[j]
                ov_y = min(a[3], b[3]) - max(a[1], b[1])
                min_h = min(a[3] - a[1], b[3] - b[1])
                if min_h <= 0:
                    continue
                gap_x = max(0, max(a[0], b[0]) - min(a[2], b[2]))
                ov_x = min(a[2], b[2]) - max(a[0], b[0])
                gap_y = max(0, max(a[1], b[1]) - min(a[3], b[3]))
                if (ov_y >= 0.55 * min_h and gap_x <= 0.28 * w) or (ov_x > 0 and gap_y <= 0.03 * h):
                    a = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
                    used[j] = True
                    changed = True
            out.append(a)
        merged = out
    return merged


def quantize_boxes(pixel_boxes, w, h):
    """Outward-round pixel [x1, y1, x2, y2] boxes to SCALE_INT [x, y, w, h] integers."""
    quantized = []
    for x1, y1, x2, y2 in pixel_boxes:
        qx = max(0, min(SCALE_INT - 1, math.floor(x1 * SCALE_INT / w)))
        qy = max(0, min(SCALE_INT - 1, math.floor(y1 * SCALE_INT / h)))
        qx2 = max(qx + 1, min(SCALE_INT, math.ceil(x2 * SCALE_INT / w)))
        qy2 = max(qy + 1, min(SCALE_INT, math.ceil(y2 * SCALE_INT / h)))
        quantized.append((qx, qy, qx2 - qx, qy2 - qy))
    return quantized


def detect_captions(frames):
    """Return (status, quantized_boxes) where status is 'caption' | 'none' | 'uncertain'."""
    n, h, w = frames.shape[:3]
    scale = min(w, h) / 360.0
    ignore = known_logo_mask(frames)

    diffs = np.max(np.abs(frames[1:].astype(np.int16) - frames[:-1].astype(np.int16)), axis=3)
    same = diffs <= 8
    stable = np.zeros((n, h, w), dtype=bool)
    if n >= 4:
        run3 = same[:-2] & same[1:-1] & same[2:]
        stable[1:-2] |= run3
        stable[2:-1] |= run3
        stable[0] = run3[0]
        stable[-1] = run3[-1]
    elif n >= 2:
        stable[:] = same.all(axis=0)
    else:
        stable[:] = True

    k_th = max(9, int(round(19 * scale)) | 1)
    ker_th = cv2.getStructuringElement(cv2.MORPH_RECT, (k_th, k_th))
    ker_g = np.ones((3, 3), np.uint8)
    ker_line = cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, int(round(31 * scale))), max(3, int(round(4 * scale)))))
    ker_dil = np.ones((3, 3), np.uint8)
    k_face = max(11, int(round(27 * scale)) | 1)
    ker_face = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_face, k_face))
    b_pad = max(2, int(round(2 * scale)))

    static_skin_count = np.zeros((h, w), dtype=np.uint16)
    skin_masks = []
    for t in range(n):
        f = frames[t]
        fb, fg, fr = f[..., 0].astype(np.int16), f[..., 1].astype(np.int16), f[..., 2].astype(np.int16)
        skin = (
            (fr > 75) & (fr < 235)
            & (fg > 45) & (fg * 100 > fr * 45)
            & (fb * 100 > fr * 25)
            & (fr - fg > 9) & (fr - fb > 12)
            & (f.min(axis=2) < 185)
        )
        skin_masks.append(skin)
        static_skin_count += (skin & stable[t]).astype(np.uint16)

    # Confine static-face halo to real contiguous face blobs in head/upper-torso band (never 1-2px chroma noise!).
    face_seed = static_skin_count >= max(3, int(n * 0.2))
    face_seed[:int(h * 0.10), :] = False
    face_seed[int(h * 0.68):, :] = False
    num_f, labels_f, stats_f, _ = cv2.connectedComponentsWithStats(face_seed.astype(np.uint8))
    real_face = np.zeros((h, w), dtype=np.uint8)
    min_face_area = int(round(120 * scale * scale))
    for i in range(1, num_f):
        if stats_f[i, cv2.CC_STAT_AREA] >= min_face_area:
            real_face[labels_f == i] = 1
    face_zone = cv2.dilate(real_face, ker_face) > 0

    frame_text_hits = np.zeros((h, w), dtype=np.uint16)
    loose_text_hits = np.zeros((h, w), dtype=np.uint16)
    max_gh = int(round(56 * scale))
    max_gw = int(round(65 * scale))

    for t in range(n):
        f = frames[t]
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        fmax = f.max(axis=2)
        fmin = f.min(axis=2)

        valid_px = stable[t] & (~ignore) & (~skin_masks[t]) & (~face_zone)
        valid_px[:b_pad, :] = False
        valid_px[-b_pad:, :] = False
        valid_px[:, :b_pad] = False
        valid_px[:, -b_pad:] = False

        grad = np.maximum(
            cv2.morphologyEx(g, cv2.MORPH_GRADIENT, ker_g),
            np.maximum(cv2.morphologyEx(fmax, cv2.MORPH_GRADIENT, ker_g), cv2.morphologyEx(fmin, cv2.MORPH_GRADIENT, ker_g)),
        )
        sharp = cv2.dilate((grad >= 36).astype(np.uint8), ker_dil) > 0

        # Light-on-dark strokes (white/bright/coloured text on darker background).
        wth = np.maximum(
            cv2.morphologyEx(g, cv2.MORPH_TOPHAT, ker_th),
            cv2.morphologyEx(fmax, cv2.MORPH_TOPHAT, ker_th),
        )
        light_stroke = (wth >= 48) & (fmax >= 155) & sharp & valid_px

        # Dark-on-light strokes (black/dark/coloured text on lighter local surround).
        closed_g = cv2.morphologyEx(g, cv2.MORPH_CLOSE, ker_th)
        closed_min = cv2.morphologyEx(fmin, cv2.MORPH_CLOSE, ker_th)
        bth = np.maximum(cv2.subtract(closed_g, g), cv2.subtract(closed_min, fmin))
        dark_stroke = (bth >= 48) & ((closed_g >= 135) | (closed_min >= 150)) & sharp & valid_px

        frame_found = np.zeros((h, w), dtype=np.uint8)
        frame_loose = np.zeros((h, w), dtype=np.uint8)
        for stroke in (light_stroke, dark_stroke):
            if not stroke.any():
                continue
            num, labels, stats, _ = cv2.connectedComponentsWithStats(stroke.astype(np.uint8))
            glyphs = np.zeros((h, w), dtype=np.uint8)
            for i in range(1, num):
                x, y, cw, ch_h, area = stats[i]
                if area < 3 or ch_h < 2 or ch_h > max_gh:
                    continue
                if cw > max_gw and area / float(cw * ch_h) >= 0.72:
                    continue
                if cw > 45 * scale and ch_h <= 4 * scale:
                    continue
                if ch_h > 35 * scale and cw <= 5 * scale:
                    continue
                glyphs[y:y + ch_h, x:x + cw] |= (labels[y:y + ch_h, x:x + cw] == i).astype(np.uint8)

            grouped = cv2.dilate(glyphs, ker_line)
            num2, _, stats2, _ = cv2.connectedComponentsWithStats(grouped)
            for i in range(1, num2):
                x, y, cw, ch_h, _ = stats2[i]
                sub = glyphs[y:y + ch_h, x:x + cw]
                if is_text_cluster(sub, g, x, y, scale, loose=False):
                    frame_found[y:y + ch_h, x:x + cw] |= sub
                    frame_loose[y:y + ch_h, x:x + cw] |= sub
                elif is_text_cluster(sub, g, x, y, scale, loose=True):
                    frame_loose[y:y + ch_h, x:x + cw] |= sub

        frame_text_hits += frame_found
        loose_text_hits += frame_loose

    min_frames = 3 if n >= 12 else max(2, n // 4)
    text_mask = frame_text_hits >= min_frames
    loose_mask = loose_text_hits >= min_frames

    ker_merge = cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, int(round(25 * scale))), max(5, int(round(13 * scale)))))
    merged = cv2.dilate(text_mask.astype(np.uint8), ker_merge)
    num3, _, stats3, _ = cv2.connectedComponentsWithStats(merged)
    raw_boxes = []
    pad = max(4, int(round(4 * scale)))
    for i in range(1, num3):
        x, y, cw, ch_h, _ = stats3[i]
        sub = text_mask[y:y + ch_h, x:x + cw]
        if sub.sum() < int(round(14 * scale * scale)):
            continue
        bx, by, bw, bh = cv2.boundingRect(sub.astype(np.uint8))
        x1 = max(0, x + bx - pad)
        y1 = max(0, y + by - pad)
        x2 = min(w, x + bx + bw + pad)
        y2 = min(h, y + by + bh + pad)
        raw_boxes.append([int(x1), int(y1), int(x2), int(y2)])

    raw_boxes = merge_same_line_boxes(raw_boxes, w, h)
    total_area = sum((b[2] - b[0]) * (b[3] - b[1]) for b in raw_boxes) / float(w * h)
    loose_pix = int(loose_mask.sum())

    if not raw_boxes:
        if loose_pix >= int(round(20 * scale * scale)):
            return 'uncertain', []
        return 'none', []
    if total_area > 0.35 or len(raw_boxes) > 4:
        return 'uncertain', []
    return 'caption', quantize_boxes(raw_boxes, w, h)


def box_pixel_slices(qboxes, h, w):
    """Exact same outward integer rounding as computeVideoMaskRect at intrinsic video size."""
    slices = []
    for qx, qy, qw, qh in qboxes:
        x1 = max(0, math.floor(qx * w / SCALE_INT))
        y1 = max(0, math.floor(qy * h / SCALE_INT))
        x2 = min(w, math.ceil((qx + qw) * w / SCALE_INT))
        y2 = min(h, math.ceil((qy + qh) * h / SCALE_INT))
        slices.append((y1, y2, x1, x2))
    return slices


def motion_overlap(frames, qboxes):
    h, w = frames.shape[1:3]
    for y1, y2, x1, x2 in box_pixel_slices(qboxes, h, w):
        crop = frames[:, y1:y2, x1:x2]
        if crop.size == 0:
            continue
        gray = np.array([cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) for frame in crop])
        motion = gray.astype(np.float32).var(axis=0) > 100
        b, g, r = np.moveaxis(crop.astype(np.int16), -1, 0)
        warm = (r > 75) & (r - g > 9) & (r - b > 12)
        hand = cv2.dilate(warm.any(axis=0).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        if (motion & hand).sum() >= 4 or warm.sum(axis=(1, 2)).max() >= 4:
            return True
    return False


def skin_hit(frame, slices):
    for y1, y2, x1, x2 in slices:
        crop = frame[y1:y2, x1:x2]
        if crop.size == 0:
            continue
        b, g, r = np.moveaxis(crop.astype(np.int16), -1, 0)
        if ((r > 75) & (r - g > 9) & (r - b > 12)).sum() >= 4:
            return True
    return False


def extract(item):
    path, prev = item
    cv2.setNumThreads(1)
    frames, count = decode(path)
    status, qboxes = detect_captions(frames)
    if status == 'none':
        return path.stem, 0
    if status == 'uncertain':
        return path.stem, 1
    coords = [v for box in qboxes for v in box]
    if isinstance(prev, list) and len(prev) >= 5 and prev[1:] == coords:
        return path.stem, prev
    overlap = motion_overlap(frames, qboxes)
    if not overlap:
        h, w = frames.shape[1:3]
        slices = box_pixel_slices(qboxes, h, w)
        cap = cv2.VideoCapture(str(path))
        try:
            for index in range(count):
                ok, frame = cap.read()
                if not ok:
                    raise ValueError(f'{path.name}: overlap scan failed at frame {index}/{count}')
                if skin_hit(frame, slices):
                    overlap = True
                    break
        finally:
            cap.release()
    return path.stem, [1 if overlap else 0, *coords]


def self_check():
    # 1. Light-on-dark caption (top-right)
    frames = np.full((16, 360, 640, 3), (139, 111, 31), dtype=np.uint8)
    for frame in frames:
        cv2.putText(frame, 'caption', (460, 42), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    status, qboxes = detect_captions(frames)
    assert status == 'caption' and len(qboxes) == 1 and qboxes[0][0] > 7000, (status, qboxes)
    assert not motion_overlap(frames, qboxes)

    # 2. Dark-on-light caption (bottom-left)
    light = np.full((16, 360, 640, 3), (240, 245, 242), dtype=np.uint8)
    for frame in light:
        cv2.putText(frame, 'Xin chao ban', (40, 330), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (20, 20, 20), 2)
    status, qboxes = detect_captions(light)
    assert status == 'caption' and len(qboxes) == 1 and qboxes[0][0] < 1000 and qboxes[0][1] > 8000, (status, qboxes)

    # 3. Changing / appearing multiline subtitles on dark background
    changing = np.full((24, 360, 640, 3), (30, 30, 30), dtype=np.uint8)
    for frame in changing[4:12]:
        cv2.putText(frame, 'First line here', (60, 120), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    for frame in changing[13:21]:
        cv2.putText(frame, 'Second line below', (60, 320), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    status, qboxes = detect_captions(changing)
    assert status == 'caption' and len(qboxes) == 2, (status, qboxes)

    # 4. Empty flat video -> none
    status, qboxes = detect_captions(np.zeros((16, 360, 640, 3), dtype=np.uint8))
    assert status == 'none' and qboxes == [], (status, qboxes)

    # 5. Cluttered static text-like noise across full frame -> uncertain (never 'none'!)
    rng = np.random.default_rng(0)
    clutter = np.full((360, 640, 3), 240, dtype=np.uint8)
    for y in range(40, 340, 35):
        cv2.putText(clutter, 'POSTER TEXT WALL CLUTTER NOISE', (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (15, 15, 15), 2)
    status, _ = detect_captions(np.repeat(clutter[None], 16, axis=0))
    assert status == 'uncertain', status

    # 6. Hand/skin overlap detection
    for frame in frames[::2]:
        frame[30:40, 470:480] = (30, 70, 140)
    status, qboxes = detect_captions(frames)
    assert status == 'caption' and motion_overlap(frames, qboxes)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--media', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--manifest', type=Path, help='Optional fixture subset for diagnostics')
    parser.add_argument('--workers', type=int, default=min(16, os.cpu_count() or 4))
    parser.add_argument('--reuse-overlaps', action='store_true', help='Reuse completed full-frame scans for identical quantized boxes')
    parser.add_argument('--self-check', action='store_true')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    if args.self_check:
        self_check()
        print('extractor v2 self-check PASS')
        return
    if not args.media or not args.output:
        parser.error('--media and --output required')
    paths = sorted(args.media.glob('*.mp4'))
    if args.manifest:
        ids = {Path(row['videoUrl']).stem for row in json.loads(args.manifest.read_text(encoding='utf8'))}
        paths = [path for path in paths if path.stem in ids]
    assert paths and all(re.fullmatch('[a-f0-9]{64}', path.stem) for path in paths)

    prev_entries = {}
    if args.reuse_overlaps and args.output.is_file():
        prev_data = json.loads(args.output.read_text(encoding='utf8'))
        if prev_data.get('s') == SCALE_INT and isinstance(prev_data.get('c'), dict):
            prev_entries = prev_data['c']

    entries = {}
    items = [(path, prev_entries.get(path.stem)) for path in paths]
    with ProcessPoolExecutor(max_workers=max(1, args.workers)) as pool:
        for key, value in pool.map(extract, items, chunksize=8):
            entries[key] = value
            if len(entries) % 250 == 0:
                print(f'Extracted {len(entries)}/{len(paths)}', flush=True)

    payload = {'s': SCALE_INT, 'c': entries}
    raw = (json.dumps(payload, separators=(',', ':'), sort_keys=True) + '\n').encode('utf8')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(raw)
    gz_size = len(gzip.compress(raw, compresslevel=9))

    captioned = sum(isinstance(v, list) for v in entries.values())
    none_count = sum(v == 0 for v in entries.values())
    uncertain_count = sum(v == 1 for v in entries.values())
    overlaps = sum(isinstance(v, list) and v[0] == 1 for v in entries.values())
    print(json.dumps({
        'clips': len(entries),
        'caption': captioned,
        'none': none_count,
        'uncertain': uncertain_count,
        'overlapsSigning': overlaps,
        'rawBytes': len(raw),
        'gzipBytes': gz_size,
    }))


if __name__ == '__main__':
    main()
