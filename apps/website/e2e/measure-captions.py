"""Run from apps/website with Node, Python, OpenCV and NumPy:
python e2e/measure-captions.py [manifest.json media-dir] --check.
Defaults to the checked-in fixtures and SIGNVOICE_CAPTION_MEDIA_DIR.
"""
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np


def skin_hit(frame, rects):
    # Round outward to include partially covered pixels at CSS rectangle edges.
    covered = np.zeros(frame.shape[:2], dtype=bool)
    height, width = covered.shape
    for rect in rects:
        left, top = math.floor(rect['x'] * width), math.floor(rect['y'] * height)
        right = math.ceil((rect['x'] + rect['w']) * width)
        bottom = math.ceil((rect['y'] + rect['h']) * height)
        covered[top:bottom, left:right] = True
    b, g, r = cv2.split(frame.astype(np.int16))
    return int(((r > 75) & (r-g > 9) & (r-b > 12) & covered).sum()) >= 4


def runtime_masks():
    # Read the renderer itself: a copied geometry could silently drift again.
    script = """
import measured from './lib/measured-captions.json' with {type: 'json'};
import {presentationMaskRects} from './lib/presentation-captions.ts';
console.log(JSON.stringify(Object.fromEntries(Object.entries(measured).map(([id, box]) =>
  [id, presentationMaskRects(`/sign-media/${id}.mp4`, box.region) ?? []]))));
"""
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], text=True))


def measure(path, region, rects):
    video = cv2.VideoCapture(str(path))
    # These two layouts use fixed white lettering. Include the whole text row.
    top = 15 if region == "top" else 270
    rows = []
    mask_hits = []
    while True:
        ok, frame = video.read()
        if not ok:
            break
        assert frame.shape == (360, 640, 3)
        if skin_hit(frame, rects):
            mask_hits.append(len(rows))
        rows.append(frame[top:top + (40 if region == "top" else 70), 140:].copy())
    assert len(rows) == int(video.get(cv2.CAP_PROP_FRAME_COUNT)) > 0
    video.release()
    # A majority vote rejects transient highlights and tolerates fades.
    white = np.array([row.min(axis=2) > 175 for row in rows])
    letters = white.mean(axis=0) > .5
    x, y, w, h = cv2.boundingRect(letters.astype(np.uint8))
    assert w and h and x >= 3 and y >= 3 and x+w+3 <= 500 and y+h+3 <= letters.shape[0]
    x, y, w, h = x-3, y-3, w+6, h+6
    hits = []
    for index, row in enumerate(rows):
        # Conservative warm skin test including motion-blurred fingers near the glyphs.
        b, g, r = cv2.split(row[y:y+h, x:x+w].astype(np.int16))
        skin = (r > 75) & (r-g > 9) & (r-b > 12)
        if skin.sum() >= 4:
            hits.append(index)
    print(path.stem[:8], len(rows), (140+x, top+y, w, h), len(hits))
    if rects:
        print('  runtime mask hits:', len(mask_hits), 'frames:', mask_hits)
        assert not mask_hits, 'Rendered mask intersects warm pixels; inspect and lock the clip before enabling it'
    else:
        print('  runtime mask locked; no rendered rectangles')
    if path.stem.startswith("1a0b51ca"):
        assert {33, 36, 39, 68}.issubset(hits)
    if hits:
        return "unsafe"
    return dict(region=region, x=(140+x)/640, y=(top+y)/360, w=w/640, h=h/360)


def main():
    masks = runtime_masks()
    result = {}
    args = [arg for arg in sys.argv[1:] if arg != '--check']
    manifest = Path(args[0]) if args else Path('e2e/fixtures/presentation-captions.json')
    media = Path(args[1]) if len(args) > 1 else Path(os.environ.get('SIGNVOICE_CAPTION_MEDIA_DIR', '../../../SignVoice/.runtime/sign-library-media'))
    for item in json.loads(manifest.read_text(encoding="utf8")):
        notes = item["notes"]
        if "Dataset.tgz" in notes or "QIPEDC" in notes:
            region = "top"
        elif re.search(r"VieSign-10K.*clip T\d+", notes):
            region = "bottom"
        else:
            continue
        name = Path(item["videoUrl"]).name
        assert re.fullmatch(r"[a-f0-9]{64}\.mp4", name)
        result[name[:-4]] = measure(media / name, region, masks.get(name[:-4], []))

    # Keep lettering measurements separate: warm pixels need anatomical triage,
    # and resting forearms must not silently rewrite the runtime allowlist.
    output = Path("lib/measured-captions.json")
    assert result
    if "--check" in sys.argv:
        assert result == json.loads(output.read_text())
    else:
        output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")


if __name__ == '__main__':
    main()
