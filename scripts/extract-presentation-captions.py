"""Offline caption inventory. Run with the AI venv's Python -I; never modifies media.

Static bright glyphs on contrasting backgrounds are separated from moving signing.
Coordinates are normalized to the decoded video, with three source pixels of padding.
shortcut: detection targets the library's top/bottom title layouts, review new layouts
before adding their hashes to the shipped inventory.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re

import cv2
import numpy as np


def decode(path, samples=32):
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


def lettering(frames):
    """Majority glyph interiors + contrast edges reject background and transient hands."""
    height, width = frames.shape[1:3]
    boxes = []
    for start, end in ((.04, .24), (.70, 1.0)):
        top, bottom, left = round(height * start), round(height * end), 0
        # Burned-in library titles sit on a flat field; roof/foliage highlights are not glyphs.
        colors = frames[len(frames)//2, top:bottom, left:].astype(np.int32)//16
        codes = colors[..., 0]*256 + colors[..., 1]*16 + colors[..., 2]
        if np.bincount(codes.ravel(), minlength=4096).max()/codes.size < .35:
            continue
        band = frames[:, top:bottom, left:]
        brightness = band.min(axis=3)
        b, g, r = np.moveaxis(band.astype(np.int16), -1, 0)
        white = (brightness > 175) & ~((r-g > 9) & (r-b > 12))
        median = np.median(brightness, axis=0).astype(np.uint8)
        contrast = cv2.morphologyEx(median, cv2.MORPH_GRADIENT, np.ones((5, 5), np.uint8)) > 25
        # Fading text is static in space; compare variance only while it is bright.
        bright = np.where(white, brightness, 0).astype(np.float32)
        n = white.sum(axis=0).clip(1)
        variance = (bright ** 2).sum(axis=0)/n - (bright.sum(axis=0)/n) ** 2
        area = (white.mean(axis=0) > .5) & (variance < 900) & cv2.dilate(contrast.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        # Group adjacent glyphs into lines, retaining dots and Vietnamese diacritics.
        grouped = cv2.dilate(area.astype(np.uint8), np.ones((5, 21), np.uint8))
        _, _, stats, _ = cv2.connectedComponentsWithStats(grouped)
        selected = np.zeros_like(area)
        for x, y, w, h, _ in stats[1:]:
            glyphs = area[y:y+h, x:x+w]
            # Left source logos/variant labels are attribution, not the right-aligned answer.
            if left+x+w >= width*.8 and 8 <= glyphs.sum() and 4 <= h <= height * .15 and 5 <= w:
                selected[y:y+h, x:x+w] |= glyphs
        if selected.any():
            x, y, w, h = cv2.boundingRect(selected.astype(np.uint8))
            x, y = max(0, left+x-3), max(0, top+y-3)
            box = [x/width, y/height, min(w+6, width-x)/width, min(h+6, height-y)/height]
            # QIPEDC's small bottom-right regional credit is source attribution, like its left logo.
            if boxes and box[0] >= .78 and box[1] >= .84 and box[3] <= .08:
                continue
            boxes.append(box)
    return boxes


def motion_overlap(frames, boxes):
    height, width = frames.shape[1:3]
    for x, y, w, h in boxes:
        crop = frames[:, round(y*height):round((y+h)*height), round(x*width):round((x+w)*width)]
        gray = np.array([cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) for frame in crop])
        motion = gray.astype(np.float32).var(axis=0) > 100
        b, g, r = np.moveaxis(crop.astype(np.int16), -1, 0)
        warm = (r > 75) & (r-g > 9) & (r-b > 12)
        # Skin candidates constrain motion so fading letters do not become hands.
        hand = cv2.dilate(warm.any(axis=0).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
        if (motion & hand).sum() >= 4 or warm.sum(axis=(1, 2)).max() >= 4:
            return True
    return False


def extract(path, previous=None):
    frames, count = decode(path)
    boxes = lettering(frames)
    overlap = motion_overlap(frames, boxes)
    if previous and previous['boxes'] == boxes and isinstance(previous['overlapsSigning'], bool):
        return path.stem, dict(boxes=boxes, overlapsSigning=overlap or previous['overlapsSigning'])
    # Sampling locates static text; a complete pass catches brief fingers between samples.
    if boxes and not overlap:
        cap = cv2.VideoCapture(str(path))
        try:
            for index in range(count):
                ok, frame = cap.read()
                if not ok:
                    raise ValueError(f'{path.name}: overlap scan failed at frame {index}/{count}')
                if skin_hit(frame, boxes):
                    overlap = True
                    break
        finally:
            cap.release()
    return path.stem, dict(boxes=boxes, overlapsSigning=overlap)


def skin_hit(frame, boxes):
    height, width = frame.shape[:2]
    for x, y, w, h in boxes:
        crop = frame[round(y*height):round((y+h)*height), round(x*width):round((x+w)*width)]
        b, g, r = np.moveaxis(crop.astype(np.int16), -1, 0)
        if ((r > 75) & (r-g > 9) & (r-b > 12)).sum() >= 4:
            return True
    return False


def self_check():
    frames = np.full((12, 360, 640, 3), (139, 111, 31), dtype=np.uint8)
    for frame in frames:
        cv2.putText(frame, 'caption', (460, 42), cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 255, 255), 1)
    boxes = lettering(frames)
    assert len(boxes) == 1 and boxes[0][0] > .7
    assert not motion_overlap(frames, boxes)
    for frame in frames:
        cv2.putText(frame, 'LABEL', (150, 65), cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 255, 255), 1)
    assert lettering(frames) == boxes, 'left source labels must not extend the answer mask'
    assert lettering(np.zeros_like(frames)) == []
    clutter = np.random.default_rng(0).integers(0, 256, (360, 640, 3), dtype=np.uint8)
    assert lettering(np.repeat(clutter[None], 12, axis=0)) == []
    for frame in frames[::2]:
        frame[35:40, 465:470] = (30, 70, 140)
    assert motion_overlap(frames, boxes)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--media', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--manifest', type=Path, help='Optional fixture subset for diagnostics')
    parser.add_argument('--self-check', action='store_true')
    parser.add_argument('--reuse-overlaps', action='store_true', help='Reuse completed full-frame scans for immutable hashes with identical boxes')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    if args.self_check:
        self_check()
        print('extractor self-check PASS')
        return
    if not args.media or not args.output:
        parser.error('--media and --output required')
    paths = sorted(args.media.glob('*.mp4'))
    if args.manifest:
        ids = {Path(row['videoUrl']).stem for row in json.loads(args.manifest.read_text(encoding='utf8'))}
        paths = [path for path in paths if path.stem in ids]
    assert paths and all(re.fullmatch('[a-f0-9]{64}', path.stem) for path in paths)
    result = {}
    previous = json.loads(args.output.read_text(encoding='utf8')) if args.reuse_overlaps and args.output.is_file() else {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        for key, value in pool.map(extract, paths, (previous.get(path.stem) for path in paths)):
            result[key] = value
            if len(result) % 100 == 0:
                print(f'Extracted {len(result)}/{len(paths)}', flush=True)
    args.output.write_text(json.dumps(result, separators=(',', ':'), sort_keys=True)+'\n', encoding='utf8')
    print(json.dumps(dict(clips=len(result), captioned=sum(bool(v['boxes']) for v in result.values()),
                         overlapsSigning=sum(v['overlapsSigning'] for v in result.values()), bytes=args.output.stat().st_size)))


if __name__ == '__main__':
    main()
