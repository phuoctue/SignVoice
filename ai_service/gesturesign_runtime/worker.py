"""One request at a time over private stdio pipes; no network or image persistence."""
import json
from pathlib import Path
import struct
import sys

import numpy as np

from ai_service.gesturesign_stream import WordStream


def read_exact(stream, size):
    data = bytearray()
    while len(data) < size:
        chunk = stream.read(size - len(data))
        if not chunk:
            raise EOFError('Word worker pipe closed')
        data.extend(chunk)
    return bytes(data)


def main():
    runtime = WordStream(Path(sys.argv[1]))
    try:
        print(json.dumps(dict(ready=True)), flush=True)
        while True:
            header = sys.stdin.buffer.read(4)
            if not header:
                return
            size = struct.unpack('!I', header)[0]
            if not 2 <= size <= 1024:
                raise ValueError('Invalid word worker header')
            meta = json.loads(read_exact(sys.stdin.buffer, size))
            if meta.get('action') == 'reset':
                runtime.reset(explicit=meta.get('explicit', False))
                print(json.dumps(dict(ready=True)), flush=True)
                continue
            if meta.get('action') == 'segment_end':
                print(json.dumps(runtime.end_segment(), allow_nan=False), flush=True)
                continue
            if meta.get('action') == 'hands':
                frame = np.full((543, 3), np.nan, np.float32)
                hands = np.frombuffer(read_exact(sys.stdin.buffer, 2 * 21 * 3 * 4), np.float32).reshape(2, 21, 3)
                frame[468:489], frame[522:543] = hands
                print(json.dumps(runtime.process(meta, None, frame), allow_nan=False), flush=True)
                continue
            width, height = meta['width'], meta['height']
            if not isinstance(width, int) or not isinstance(height, int) or not 1 <= width <= 640 or not 1 <= height <= 640:
                raise ValueError('Invalid word worker frame dimensions')
            pixels = read_exact(sys.stdin.buffer, width * height * 3)
            image = np.frombuffer(pixels, np.uint8).reshape(height, width, 3)
            result = runtime.process(meta, image)
            print(json.dumps(result, ensure_ascii=False, allow_nan=False), flush=True)
    finally:
        runtime.close()


if __name__ == '__main__':
    main()
