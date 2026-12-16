"""Offline full-frame caption inventory v3 (FIX6). Run with the AI venv's Python -I; never modifies media.

Scans every 2nd frame at most (always including frame 0 and the final frame) and takes the
UNION of all per-frame text detections across the clip with NO adjacent-sample stability
requirement for including a region. Motion/temporal variance is used only to flag hand
overlap warnings, never to drop text.

Rules (FIX5 A-E + FIX6 1-3):
- Full-frame polarity-agnostic stroke detection (light-on-dark, dark-on-light, coloured/outlined,
  single-char, multi-line, transient, expanding and changing text).
- Full-width horizontal expansion (+ >=6 px vertical padding) for caption boxes in subtitle bands
  (lower/upper bands or boxes >35% wide), excluding static right-corner QIPEDC top-right and
  VieSign-10K bottom-right single-word labels verified unchanged across the clip.
- Changing text (multiple distinct states) whose union cannot be verified is marked uncertain.
- Hand/skin overlapsSigning is recomputed on final quantized boxes after full-width expansion.

Compact output schema (scale s=10000, outward-rounded integer boxes):
  0 -> none (verified no text-like region anywhere in the frame)
  1 -> uncertain (ambiguous/cluttered/unverified changing text; withheld in hidden mode)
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


def decode(path, stride=2):
    """Decode every stride-th frame (stride <= 2), always including frame 0 and count - 1."""
    assert 1 <= stride <= 2, f'stride must be 1 or 2, got {stride}'
    cap = cv2.VideoCapture(str(path))
    try:
        count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        if count <= 0:
            raise ValueError(f'{path.name}: empty video')
        frames = []
        for index in range(count):
            ok = cap.grab()
            if not ok:
                raise ValueError(f'{path.name}: frame {index}/{count} cannot decode')
            if index % stride == 0 or index == count - 1:
                ok, frame = cap.retrieve()
                if not ok:
                    raise ValueError(f'{path.name}: frame {index} cannot retrieve')
                frames.append(frame)
        if not frames:
            raise ValueError(f'{path.name}: empty video')
        return np.stack(frames), count
    finally:
        cap.release()


def detect_channel_and_logo(frames):
    """Return (channel_layout, logo_ignore_mask) ONLY for verified channel signatures."""
    h, w = frames.shape[1:3]
    mid = frames[len(frames) // 2]
    ignore = np.zeros((h, w), dtype=bool)
    if w <= h or w < 160 or h < 90:
        return 'other', ignore
    border = np.concatenate([
        mid[h // 4:3 * h // 4, 4:min(16, w)].reshape(-1, 3),
        mid[h // 4:3 * h // 4, max(0, w - 16):w - 4].reshape(-1, 3),
    ], axis=0)
    med_rgb = np.median(border, axis=0)[::-1]

    # QIPEDC teal: top-left QIPEDC logo + bottom-right regional credit.
    if np.abs(med_rgb - (31, 113, 140)).max() <= 28:
        ignore[int(h * 0.05):int(h * 0.30), int(w * 0.01):int(w * 0.18)] = True
        ignore[int(h * 0.84):int(h * 0.99), int(w * 0.76):w] = True
        return 'qipedc-teal', ignore
    # VieSign-10K blue background.
    if np.abs(med_rgb - (25, 73, 157)).max() <= 28:
        return 'viesign-blue', ignore
    # Hai Ly Song Cham chalkboard: top-right Made with KINEMASTER watermark.
    if np.abs(med_rgb - (52, 74, 73)).max() <= 22:
        ignore[0:int(h * 0.12), int(w * 0.60):w] = True
        return 'haily', ignore
    # NNKH Ha Noi navy: top-right small dragonfly icon.
    if np.abs(med_rgb - (23, 38, 95)).max() <= 28:
        ignore[0:int(h * 0.16), int(w * 0.86):w] = True
        return 'nnkh', ignore
    # Central Deaf Services light background: top-right green hands logo + brand.
    if med_rgb.min() >= 195:
        tr = mid[0:int(h * 0.20), int(w * 0.78):w].astype(np.int16)
        if ((tr[..., 1] > tr[..., 2] + 15) & (tr[..., 1] > 100)).sum() >= 20:
            ignore[0:int(h * 0.26), int(w * 0.75):w] = True
            return 'cds', ignore
    return 'other', ignore


def filter_glyph_components(stroke, scale, max_gh, max_gw):
    """Vectorized connected-component filter keeping glyph-sized stroke pieces."""
    num, labels, stats, _ = cv2.connectedComponentsWithStats(stroke.astype(np.uint8), connectivity=4)
    if num <= 1:
        return np.zeros(stroke.shape, dtype=np.uint8)
    cw = stats[1:, cv2.CC_STAT_WIDTH]
    ch = stats[1:, cv2.CC_STAT_HEIGHT]
    area = stats[1:, cv2.CC_STAT_AREA]
    ok = (
        (area >= 3) & (ch >= 2) & (ch <= max_gh)
        & ~((cw > max_gw) & (area >= 0.72 * cw * ch))
        & ~((cw > 45 * scale) & (ch <= 4 * scale))
        & ~((ch > 35 * scale) & (cw <= 5 * scale))
    )
    if not ok.any():
        return np.zeros(stroke.shape, dtype=np.uint8)
    lut = np.zeros(num, dtype=np.uint8)
    lut[1:] = ok.astype(np.uint8)
    return lut[labels]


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
    if sx < (0.60 if loose else 0.70) * sy or sx < (36.0 if loose else 52.0):
        return False
    h_f, w_f = gray_full.shape
    # Single-character alphabet/number captions (e.g. "1", "2", "a") on a uniform flat field near perimeter.
    if (
        not loose
        and max(4, int(round(4 * scale))) <= cw <= int(round(24 * scale))
        and max(8, int(round(9 * scale))) <= ch_h <= int(round(28 * scale))
        and pix >= int(round(14 * scale * scale))
        and sx >= 70.0
    ):
        cx = (gx + bx + cw * 0.5) / w_f
        cy = (gy + by + ch_h * 0.5) / h_f
        if cy < 0.25 or cy > 0.72 or cx < 0.20 or cx > 0.80:
            pad = max(6, int(round(8 * scale)))
            ry1, ry2 = max(0, gy + by - pad), min(h_f, gy + by + ch_h + pad)
            rx1, rx2 = max(0, gx + bx - pad), min(w_f, gx + bx + cw + pad)
            ring = np.ones((ry2 - ry1, rx2 - rx1), dtype=bool)
            ring[gy + by - ry1:gy + by + ch_h - ry1, gx + bx - rx1:gx + bx + cw - rx1] = False
            ring_vals = gray_full[ry1:ry2, rx1:rx2][ring]
            if ring_vals.size >= 20 and float(ring_vals.std()) < 10.0:
                return True
    if pix < int(round((16 if loose else 20) * scale * scale)):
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
    if max_trans < (3 if loose else 4) or mean_trans < (1.8 if loose else 2.1):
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


def prep_frame_channels(frame, ker_skin):
    """Compute grayscale, channel min/max, raw skin, and dilated skin once per frame."""
    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    b, gr, r = cv2.split(frame)
    fmax = cv2.max(cv2.max(b, gr), r)
    fmin = cv2.min(cv2.min(b, gr), r)
    rg = cv2.subtract(r, gr)
    rb = cv2.subtract(r, b)
    skin = (
        (r > 75) & (r < 235) & (gr > 45) & (rg > 9) & (rb > 12)
        & (fmin < 185) & (gr > (r >> 2) + (r >> 3) + (r >> 4)) & (b > (r >> 2))
    )
    skin_u8 = skin.astype(np.uint8)
    skin_dil = cv2.dilate(skin_u8, ker_skin) > 0
    return g, fmax, fmin, skin_u8, skin_dil


def detect_frame_text(g, fmax, fmin, skin_dil, base_valid, ker_th, ker_g, ker_line, ker_dil, scale, max_gh, max_gw):
    """Run polarity-agnostic text stroke detection on a single frame without temporal gating."""
    h, w = g.shape
    valid_px = base_valid & (~skin_dil)

    grad = cv2.max(
        cv2.morphologyEx(g, cv2.MORPH_GRADIENT, ker_g),
        cv2.max(cv2.morphologyEx(fmax, cv2.MORPH_GRADIENT, ker_g), cv2.morphologyEx(fmin, cv2.MORPH_GRADIENT, ker_g)),
    )
    sharp = cv2.dilate((grad >= 36).astype(np.uint8), ker_dil) > 0

    wth = cv2.max(cv2.morphologyEx(g, cv2.MORPH_TOPHAT, ker_th), cv2.morphologyEx(fmax, cv2.MORPH_TOPHAT, ker_th))
    light_stroke = (wth >= 48) & (fmax >= 155) & sharp & valid_px

    closed_g = cv2.morphologyEx(g, cv2.MORPH_CLOSE, ker_th)
    closed_min = cv2.morphologyEx(fmin, cv2.MORPH_CLOSE, ker_th)
    bth = cv2.max(cv2.subtract(closed_g, g), cv2.subtract(closed_min, fmin))
    dark_stroke = (bth >= 48) & ((closed_g >= 135) | (closed_min >= 150)) & sharp & valid_px

    frame_found = np.zeros((h, w), dtype=np.uint8)
    frame_loose = np.zeros((h, w), dtype=np.uint8)
    for stroke in (light_stroke, dark_stroke):
        if not stroke.any():
            continue
        glyphs = filter_glyph_components(stroke, scale, max_gh, max_gw)
        if not glyphs.any():
            continue
        grouped = cv2.dilate(glyphs, ker_line)
        num2, _, stats2, _ = cv2.connectedComponentsWithStats(grouped, connectivity=4)
        for i in range(1, num2):
            x, y, cw, ch_h, _ = stats2[i]
            sub = glyphs[y:y + ch_h, x:x + cw]
            if is_text_cluster(sub, g, x, y, scale, loose=False):
                frame_found[y:y + ch_h, x:x + cw] |= sub
                frame_loose[y:y + ch_h, x:x + cw] |= sub
            elif is_text_cluster(sub, g, x, y, scale, loose=True):
                frame_loose[y:y + ch_h, x:x + cw] |= sub
    return frame_found, frame_loose


def detect_captions(frames, return_meta=False):
    """Return (status, quantized_boxes[, meta]) using whole-clip union (no stability drop)."""
    n, orig_h, orig_w = frames.shape[:3]
    # Normalize working resolution to short side <= 360px so HD/square clips run at consistent speed.
    if min(orig_w, orig_h) > 380:
        ds_factor = 360.0 / min(orig_w, orig_h)
        w = max(16, int(round(orig_w * ds_factor)))
        h = max(16, int(round(orig_h * ds_factor)))
        work_frames = np.stack([cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA) for f in frames])
    else:
        w, h = orig_w, orig_h
        work_frames = frames

    scale = min(w, h) / 360.0
    layout, ignore = detect_channel_and_logo(work_frames)

    k_th = max(9, int(round(19 * scale)) | 1)
    ker_th = cv2.getStructuringElement(cv2.MORPH_RECT, (k_th, k_th))
    ker_g = np.ones((3, 3), np.uint8)
    ker_line = cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, int(round(31 * scale))), max(3, int(round(4 * scale)))))
    ker_dil = np.ones((3, 3), np.uint8)
    k_face = max(11, int(round(27 * scale)) | 1)
    ker_face = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_face, k_face))
    k_skin = max(7, int(round(9 * scale)) | 1)
    ker_skin = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_skin, k_skin))
    b_pad = max(2, int(round(2 * scale)))
    max_gh = int(round(56 * scale))
    max_gw = int(round(65 * scale))

    # Single channel/skin pass to build persistent face halo (no temporal/motion variance gating).
    skin_count = np.zeros((h, w), dtype=np.uint16)
    prepped = []
    for t in range(n):
        g, fmax, fmin, skin_u8, skin_dil = prep_frame_channels(work_frames[t], ker_skin)
        skin_count += skin_u8
        prepped.append((g, fmax, fmin, skin_dil))

    face_seed = skin_count >= max(3, int(n * 0.2))
    face_seed[:int(h * 0.10), :] = False
    face_seed[int(h * 0.68):, :] = False
    num_f, labels_f, stats_f, _ = cv2.connectedComponentsWithStats(face_seed.astype(np.uint8), connectivity=4)
    lut_f = np.zeros(num_f, dtype=np.uint8)
    if num_f > 1:
        lut_f[1:] = (stats_f[1:, cv2.CC_STAT_AREA] >= int(round(120 * scale * scale))).astype(np.uint8)
    face_zone = cv2.dilate(lut_f[labels_f], ker_face) > 0

    base_valid = (~ignore) & (~face_zone)
    base_valid[:b_pad, :] = False
    base_valid[-b_pad:, :] = False
    base_valid[:, :b_pad] = False
    base_valid[:, -b_pad:] = False

    union_text = np.zeros((h, w), dtype=np.uint8)
    union_loose = np.zeros((h, w), dtype=np.uint8)
    # Track distinct text states at half-resolution (spatial layout shifts + in-place word switches).
    stroke_reps = []
    sh, sw = max(1, h // 2), max(1, w // 2)
    min_state_pix = max(8, int(round(10 * scale * scale)))

    for g, fmax, fmin, skin_dil in prepped:
        frame_found, frame_loose = detect_frame_text(
            g, fmax, fmin, skin_dil, base_valid, ker_th, ker_g, ker_line, ker_dil, scale, max_gh, max_gw
        )
        union_text |= frame_found
        union_loose |= frame_loose

        if frame_found.any() and len(stroke_reps) < 12:
            cur_bin = cv2.resize(frame_found, (sw, sh), interpolation=cv2.INTER_AREA) > 0
            cur_valid = cv2.resize((~skin_dil).astype(np.uint8), (sw, sh), interpolation=cv2.INTER_NEAREST) > 0
            matches_existing = False
            for rep_bin, rep_valid in stroke_reps:
                both_valid = cur_valid & rep_valid
                p1 = rep_bin & both_valid
                p2 = cur_bin & both_valid
                uni = int((p1 | p2).sum())
                if uni < min_state_pix:
                    matches_existing = True
                    break
                inter = int((p1 & p2).sum())
                extra = int((p2 & (~p1)).sum())
                if (inter / float(uni) >= 0.35) and extra < max(min_state_pix, int(0.35 * int(p2.sum()))):
                    matches_existing = True
                    break
            if not matches_existing and int(cur_bin.sum()) >= min_state_pix:
                stroke_reps.append((cur_bin, cur_valid))

    distinct_states = len(stroke_reps) if stroke_reps else (1 if union_text.any() else 0)
    text_changes = distinct_states >= 2

    ker_merge = cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, int(round(25 * scale))), max(5, int(round(13 * scale)))))
    merged = cv2.dilate(union_text, ker_merge)
    num3, _, stats3, _ = cv2.connectedComponentsWithStats(merged)
    raw_boxes = []
    pad = max(4, int(round(4 * scale)))
    vpad_band = max(6, int(round(6 * scale)))
    min_box_pix = int(round(14 * scale * scale))
    for i in range(1, num3):
        x, y, cw, ch_h, _ = stats3[i]
        sub = union_text[y:y + ch_h, x:x + cw]
        if int(sub.sum()) < min_box_pix:
            continue
        bx, by, bw, bh = cv2.boundingRect(sub)
        x1 = max(0, x + bx - pad)
        y1 = max(0, y + by - pad)
        x2 = min(w, x + bx + bw + pad)
        y2 = min(h, y + by + bh + pad)
        raw_boxes.append([int(x1), int(y1), int(x2), int(y2)])

    raw_boxes = merge_same_line_boxes(raw_boxes, w, h)

    # Full-width expansion for subtitle bands (excluding static right-corner QIPEDC/VieSign labels).
    gained_full_width = False
    expanded = []
    all_corner = bool(raw_boxes)
    for x1, y1, x2, y2 in raw_boxes:
        is_corner = (
            (layout == 'qipedc-teal' and y2 <= 0.25 * h and x1 >= 0.30 * w)
            or (layout == 'viesign-blue' and y1 >= 0.68 * h and x1 >= 0.45 * w)
        )
        if not is_corner:
            all_corner = False
        yc = (y1 + y2) / (2.0 * h)
        in_band = (yc >= 0.68 or y1 >= 0.65 * h) or (yc <= 0.26 or y2 <= 0.28 * h)
        is_wide = (x2 - x1) > 0.35 * w
        if not is_corner and (in_band or is_wide):
            sub_u = union_text[y1:y2, x1:x2]
            if sub_u.any():
                _, sby, _, sbh = cv2.boundingRect(sub_u)
                ny1 = max(0, y1 + sby - vpad_band)
                ny2 = min(h, y1 + sby + sbh + vpad_band)
            else:
                ny1 = max(0, y1 - 2)
                ny2 = min(h, y2 + 2)
            expanded.append([0, int(ny1), w, int(ny2)])
            gained_full_width = True
        else:
            if is_corner and text_changes:
                sub_u = union_text[y1:y2, x1:x2]
                if sub_u.any():
                    sbx, sby, sbw, sbh = cv2.boundingRect(sub_u)
                    expanded.append([
                        max(0, x1 + sbx - vpad_band),
                        max(0, y1 + sby - vpad_band),
                        min(w, x1 + sbx + sbw + vpad_band),
                        min(h, y1 + sby + sbh + vpad_band),
                    ])
                    continue
            expanded.append([x1, y1, x2, y2])

    expanded = merge_same_line_boxes(expanded, w, h)
    total_area = sum((b[2] - b[0]) * (b[3] - b[1]) for b in expanded) / float(w * h)
    loose_pix = int(union_loose.sum())
    cov = np.zeros((h, w), dtype=bool)
    for x1, y1, x2, y2 in expanded:
        cov[y1:y2, x1:x2] = True
    loose_outside = int((union_loose > 0)[~cov].sum())
    all_full_width = bool(expanded) and all(b[0] == 0 and b[2] == w for b in expanded)

    meta = {
        'layout': layout,
        'distinctStates': distinct_states,
        'textChanges': text_changes,
        'gainedFullWidth': gained_full_width,
        'totalArea': round(total_area, 4),
        'looseOutside': loose_outside,
    }

    if not expanded:
        status = 'uncertain' if loose_pix >= int(round(30 * scale * scale)) else 'none'
        return (status, [], meta) if return_meta else (status, [])
    if total_area > 0.38 or len(expanded) > 4:
        meta['gainedFullWidth'] = False
        return ('uncertain', [], meta) if return_meta else ('uncertain', [])
    # Changing text whose union cannot be verified -> uncertain (withheld).
    if text_changes and not all_full_width and not all_corner:
        meta['gainedFullWidth'] = False
        return ('uncertain', [], meta) if return_meta else ('uncertain', [])
    if distinct_states >= 3 and loose_outside >= int(round(40 * scale * scale)):
        meta['gainedFullWidth'] = False
        return ('uncertain', [], meta) if return_meta else ('uncertain', [])

    qboxes = quantize_boxes(expanded, w, h)
    return ('caption', qboxes, meta) if return_meta else ('caption', qboxes)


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
    path, prev, stride = item
    cv2.setNumThreads(1)
    frames, count = decode(path, stride=stride)
    status, qboxes, meta = detect_captions(frames, return_meta=True)
    if status == 'none':
        return path.stem, 0, meta
    if status == 'uncertain':
        return path.stem, 1, meta
    coords = [v for box in qboxes for v in box]
    if isinstance(prev, list) and len(prev) >= 5 and prev[1:] == coords:
        return path.stem, prev, meta
    overlap = motion_overlap(frames, qboxes)
    if not overlap:
        h, w = frames.shape[1:3]
        slices = box_pixel_slices(qboxes, h, w)
        cap = cv2.VideoCapture(str(path))
        try:
            for index in range(count):
                ok = cap.grab()
                if not ok:
                    raise ValueError(f'{path.name}: overlap scan failed at frame {index}/{count}')
                # Frames already checked in motion_overlap (index % stride == 0 or last) cannot hit here; check remaining odd frames.
                if stride == 2 and index % 2 == 0 and index != count - 1:
                    continue
                ok, frame = cap.retrieve()
                if not ok:
                    raise ValueError(f'{path.name}: overlap retrieve failed at frame {index}/{count}')
                if skin_hit(frame, slices):
                    overlap = True
                    break
        finally:
            cap.release()
    return path.stem, [1 if overlap else 0, *coords], meta


def self_check():
    # 1. Static QIPEDC teal top-right label -> stays tight (not expanded to full width).
    frames = np.full((16, 360, 640, 3), (140, 113, 31), dtype=np.uint8)
    for frame in frames:
        cv2.putText(frame, 'caption', (460, 42), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    status, qboxes, meta = detect_captions(frames, return_meta=True)
    assert status == 'caption' and len(qboxes) == 1 and qboxes[0][0] > 7000 and not meta['gainedFullWidth'], (status, qboxes, meta)
    assert not motion_overlap(frames, qboxes)

    # 2. Dark-on-light subtitle in lower band -> expanded to full width with >=6px vertical padding.
    light = np.full((16, 360, 640, 3), (240, 245, 242), dtype=np.uint8)
    for frame in light:
        cv2.putText(frame, 'Xin chao ban', (40, 330), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (20, 20, 20), 2)
    status, qboxes, meta = detect_captions(light, return_meta=True)
    assert status == 'caption' and len(qboxes) == 1 and qboxes[0][0] == 0 and qboxes[0][2] == SCALE_INT and meta['gainedFullWidth'], (status, qboxes, meta)

    # 3. Transient single-frame subtitle at clip end (like 54c6d824 f201) -> included in union + full-width band.
    transient = np.full((24, 360, 640, 3), (30, 30, 30), dtype=np.uint8)
    for frame in transient[:-1]:
        cv2.putText(frame, 'Short sub', (220, 330), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    cv2.putText(transient[-1], 'Much wider final frame caption here', (20, 330), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    status, qboxes, meta = detect_captions(transient, return_meta=True)
    assert status == 'caption' and len(qboxes) == 1 and qboxes[0][0] == 0 and qboxes[0][2] == SCALE_INT and meta['textChanges'], (status, qboxes, meta)

    # 4. Changing non-band text across multiple positions -> marked uncertain (withheld).
    jumping = np.full((24, 360, 640, 3), (30, 30, 30), dtype=np.uint8)
    for frame in jumping[0:8]:
        cv2.putText(frame, 'First', (40, 140), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    for frame in jumping[8:16]:
        cv2.putText(frame, 'Second', (40, 190), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    for frame in jumping[16:24]:
        cv2.putText(frame, 'Third', (40, 240), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    status, qboxes, meta = detect_captions(jumping, return_meta=True)
    assert status == 'uncertain' and qboxes == [] and meta['distinctStates'] >= 3, (status, qboxes, meta)

    # 5. Empty flat video -> none.
    status, qboxes = detect_captions(np.zeros((16, 360, 640, 3), dtype=np.uint8))
    assert status == 'none' and qboxes == [], (status, qboxes)

    # 6. Cluttered static text-like noise across full frame -> uncertain (never 'none').
    clutter = np.full((360, 640, 3), 240, dtype=np.uint8)
    for y in range(40, 340, 35):
        cv2.putText(clutter, 'POSTER TEXT WALL CLUTTER NOISE', (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (15, 15, 15), 2)
    status, _ = detect_captions(np.repeat(clutter[None], 16, axis=0))
    assert status == 'uncertain', status

    # 7. Hand/skin overlap detection recomputed on expanded full-width band.
    light_hand = light.copy()
    for frame in light_hand[::2]:
        frame[320:330, 560:570] = (30, 70, 140)
    status, qboxes = detect_captions(light_hand)
    assert status == 'caption' and qboxes[0][0] == 0 and qboxes[0][2] == SCALE_INT
    assert motion_overlap(light_hand, qboxes)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--media', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--manifest', type=Path, help='Optional fixture subset for diagnostics')
    parser.add_argument('--stride', type=int, default=2, choices=(1, 2), help='Frame stride (1 or 2; always includes last frame)')
    parser.add_argument('--workers', type=int, default=min(16, os.cpu_count() or 4))
    parser.add_argument('--reuse-overlaps', action='store_true', help='Reuse completed full-frame scans for identical quantized boxes')
    parser.add_argument('--meta-output', type=Path, help='Optional path to write per-clip metadata (changing/fullWidth)')
    parser.add_argument('--self-check', action='store_true')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    if args.self_check:
        self_check()
        print('extractor v3 self-check PASS')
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
    metas = {}
    items = [(path, prev_entries.get(path.stem), args.stride) for path in paths]
    with ProcessPoolExecutor(max_workers=max(1, args.workers)) as pool:
        for key, value, meta in pool.map(extract, items, chunksize=2):
            entries[key] = value
            metas[key] = meta
            if len(entries) % 250 == 0:
                print(f'Extracted {len(entries)}/{len(paths)}', flush=True)

    payload = {'s': SCALE_INT, 'c': entries}
    raw = (json.dumps(payload, separators=(',', ':'), sort_keys=True) + '\n').encode('utf8')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(raw)
    gz_size = len(gzip.compress(raw, compresslevel=9))

    if args.meta_output:
        args.meta_output.parent.mkdir(parents=True, exist_ok=True)
        args.meta_output.write_text(json.dumps(metas, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf8')

    captioned = sum(isinstance(v, list) for v in entries.values())
    none_count = sum(v == 0 for v in entries.values())
    uncertain_count = sum(v == 1 for v in entries.values())
    overlaps = sum(isinstance(v, list) and v[0] == 1 for v in entries.values())
    full_width_clips = sum(1 for k, m in metas.items() if isinstance(entries[k], list) and m['gainedFullWidth'])
    changing_clips = sum(1 for m in metas.values() if m['textChanges'])
    print(json.dumps({
        'clips': len(entries),
        'stride': args.stride,
        'caption': captioned,
        'none': none_count,
        'uncertain': uncertain_count,
        'overlapsSigning': overlaps,
        'fullWidthBands': full_width_clips,
        'changingTextClips': changing_clips,
        'rawBytes': len(raw),
        'gzipBytes': gz_size,
    }))


if __name__ == '__main__':
    main()
