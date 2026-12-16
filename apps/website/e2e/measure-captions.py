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
    if '--sweep' in sys.argv:
        sweep()
        return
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


def sweep():
    """Decode every local presentation fixture; warm pixels conservatively flag hand candidates."""
    manifest = json.loads(Path('e2e/fixtures/presentation-captions.json').read_text(encoding='utf8'))
    media = Path(os.environ.get('SIGNVOICE_CAPTION_MEDIA_DIR', '../../../SignVoice/.runtime/sign-library-media'))
    script = """
import {presentationMaskRects} from './lib/presentation-captions.ts';
import fs from 'node:fs';
const manifest = JSON.parse(fs.readFileSync('e2e/fixtures/presentation-captions.json', 'utf8'));
console.log(JSON.stringify({fallbacks: Object.fromEntries(['top', 'bottom', 'unknown'].map(region => [region, presentationMaskRects('/sign-media/unmeasured.mp4', region, undefined, true)])),
  masks: Object.fromEntries(manifest.map(item => [item.videoUrl, presentationMaskRects(item.videoUrl, 'unknown', undefined, true) ?? []]))}));
"""
    runtime = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], text=True))
    measured = json.loads(Path('lib/measured-captions.json').read_text())
    rows = []
    for item in manifest:
        name = Path(item['videoUrl']).name
        video = cv2.VideoCapture(str(media / name))
        frames = []
        while True:
            ok, frame = video.read()
            if not ok:
                break
            frames.append(frame)
        assert len(frames) == int(video.get(cv2.CAP_PROP_FRAME_COUNT)) > 0
        video.release()
        rects = runtime['masks'][item['videoUrl']]
        region = 'top' if 'QIPEDC' in item['notes'] or 'Dataset.tgz' in item['notes'] else 'bottom'
        fallback = runtime['fallbacks'][region]
        fallback_hits = [i for i, frame in enumerate(frames) if skin_hit(frame, fallback)]
        unknown_hits = [i for i, frame in enumerate(frames) if skin_hit(frame, runtime['fallbacks']['unknown'])]
        runtime_hits = [i for i, frame in enumerate(frames) if skin_hit(frame, rects)]
        # A0556 is independently annotated as uncaptioned (portrait layout).
        uncaptioned = name.startswith('0d106ef8')
        text = []
        if not uncaptioned:
            top, bottom = (15, 55) if region == 'top' else (270, 340)
            letters = np.mean([f[top:bottom, 140:].min(axis=2) > 175 for f in frames], axis=0) > .5
            x, y, w, h = cv2.boundingRect(letters.astype(np.uint8))
            assert w and h
            text = [140+x, top+y, 140+x+w, top+y+h]
        def covers(boxes):
            return not text or any(b['x']*640 <= text[0] and b['y']*360 <= text[1] and
                (b['x']+b['w'])*640 >= text[2] and (b['y']+b['h'])*360 >= text[3] for b in boxes)
        assert covers(rects), f'{name}: runtime exposes lettering'
        assert not (fallback_hits or unknown_hits) or name[:-4] in measured or uncaptioned, f'{name}: add a measurement'
        assert covers(fallback) or name[:-4] in measured, f'{name}: long captions require a measurement'
        rows.append(dict(word=item['word'], hash=name[:-4], frames=len(frames), layout=region if not uncaptioned else 'none', text=text,
            fallbackTextCovered=covers(fallback), fallbackHandCandidateFrames=len(fallback_hits), unknownLayoutHandCandidateFrames=len(unknown_hits),
            runtimeTextCovered=covers(rects), runtimeHandCandidateFrames=len(runtime_hits)))
    summary = dict(clips=len(rows), frames=sum(r['frames'] for r in rows),
        fallbackTextCovered=sum(r['fallbackTextCovered'] for r in rows),
        fallbackHandCandidateClips=sum(bool(r['fallbackHandCandidateFrames']) for r in rows),
        runtimeTextCovered=sum(r['runtimeTextCovered'] for r in rows),
        runtimeHandCandidateClips=sum(bool(r['runtimeHandCandidateFrames']) for r in rows))
    output = dict(method='Majority white lettering excluding logo; >=4 warm pixels/frame is a conservative hand candidate, not anatomical segmentation.', summary=summary, clips=rows)
    Path('e2e/fixtures/caption-sweep.json').write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(json.dumps(summary))


if __name__ == '__main__':
    main()
