"""Run from apps/website with Python, OpenCV and NumPy: python e2e/measure-captions.py manifest.json media-dir [--check]."""
import json
import re
import sys
from pathlib import Path

import cv2
import numpy as np


def measure(path, region):
    video = cv2.VideoCapture(str(path))
    # These two layouts use fixed white lettering. Include the whole text row.
    top = 15 if region == "top" else 270
    rows = []
    while True:
        ok, frame = video.read()
        if not ok:
            break
        assert frame.shape == (360, 640, 3)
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
    if path.stem.startswith("1a0b51ca"):
        assert {33, 36, 39, 68}.issubset(hits)
    if hits:
        return "unsafe"
    return dict(region=region, x=(140+x)/640, y=(top+y)/360, w=w/640, h=h/360)


result = {}
for item in json.loads(Path(sys.argv[1]).read_text(encoding="utf8")):
    notes = item["notes"]
    if "Dataset.tgz" in notes or "QIPEDC" in notes:
        region = "top"
    elif re.search(r"VieSign-10K.*clip T\d+", notes):
        region = "bottom"
    else:
        continue
    name = Path(item["videoUrl"]).name
    assert re.fullmatch(r"[a-f0-9]{64}\.mp4", name)
    result[name[:-4]] = measure(Path(sys.argv[2]) / name, region)

output = Path("lib/measured-captions.json")
assert result
if "--check" in sys.argv:
    assert result == json.loads(output.read_text())
else:
    output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
