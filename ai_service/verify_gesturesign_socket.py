"""Replay public benchmark clips through the actual WebSocket word session."""
import argparse
import asyncio
import json
import os
from pathlib import Path
import struct
import time

import cv2
import numpy as np
from websockets.asyncio.client import connect


async def run(args):
    clips = json.loads((args.toolkit / 'tools/bench_live_results.json').read_text(encoding='utf-8'))[:args.limit]
    public = (args.toolkit / 'samples_small').resolve()
    rows = []
    for clip in clips:
        path = Path(clip['video']).resolve()
        if not path.is_relative_to(public):
            raise ValueError('Refusing non-public video')
        capture = cv2.VideoCapture(str(path))
        rate = capture.get(cv2.CAP_PROP_FPS)
        frames, index, due = [], 0, 0.
        while True:
            ok, image = capture.read()
            if not ok:
                break
            stamp = index * 1000 / rate
            index += 1
            if stamp + .001 < due:
                continue
            due += 125
            factor = min(1., 640 / max(image.shape[:2]))
            if factor < 1:
                image = cv2.resize(image, (round(image.shape[1] * factor), round(image.shape[0] * factor)))
            frames.append((stamp, image))
        capture.release()
        if not frames:
            raise ValueError('Empty public clip')
        # Keep capture running after the sign so the real segmenter can finish.
        last_stamp, last_image = frames[-1]
        frames.extend((last_stamp + 125 * i, np.zeros_like(last_image)) for i in range(1, 6))
        row = dict(word=clip['word'], top=[], events=[], frame_ack_ms=[], frame_rtt_ms=[], stages=[])
        token=os.getenv('AI_UPSTREAM_TOKEN','')
        headers={'Authorization':'Bearer '+token} if token else None
        async with connect(args.url, additional_headers=headers, open_timeout=60, max_size=4 * 1024**2) as socket:
            await socket.send(json.dumps(dict(mode='words')))
            ready = json.loads(await asyncio.wait_for(socket.recv(), 90))
            if ready.get('type') != 'ready':
                raise ValueError(str(ready))
            row['word_engine'] = ready.get('word_engine')
            for sequence, (stamp, image) in enumerate(frames):
                ok, jpeg = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 92])
                if not ok:
                    raise ValueError('JPEG encoding failed')
                header = json.dumps(dict(sequence=sequence, timestamp_ms=stamp, format='jpeg',
                    width=image.shape[1], height=image.shape[0], rotation=0, mirrored=False)).encode()
                started = time.perf_counter()
                await socket.send(struct.pack('!I', len(header)) + header + jpeg.tobytes())
                while True:
                    result = json.loads(await asyncio.wait_for(socket.recv(), 60))
                    if result.get('type') == 'error':
                        raise ValueError(str(result))
                    if result.get('type') == 'frame_received':
                        row['frame_ack_ms'].append(1000 * (time.perf_counter() - started))
                    if result.get('type') != 'result' or result.get('sequence') != sequence:
                        continue
                    row['frame_rtt_ms'].append(1000 * (time.perf_counter() - started))
                    row['stages'].append(result.get('timing', {}))
                    if result.get('events'):
                        row['events'].extend(result['events'])
                        if not row['top']:
                            row['top'] = result['candidates']
                    break
        rows.append(row)
        print(json.dumps({k: v for k, v in row.items() if k not in ('stages','frame_ack_ms','frame_rtt_ms')}, ensure_ascii=False), flush=True)
        args.output.write_text(json.dumps(dict(rows=rows), ensure_ascii=False, indent=2), encoding='utf-8')
        await asyncio.sleep(.25)  # Allow the previous isolated worker to close before the next session.
    summary = dict(n=len(rows), top1=sum(bool(r['top']) and r['top'][0]['label'] == r['word'] for r in rows),
        top3=sum(any(c['label'] == r['word'] for c in r['top']) for r in rows),
        ack_mean_ms=float(np.mean([x for r in rows for x in r['frame_ack_ms']])),
        rtt_mean_ms=float(np.mean([x for r in rows for x in r['frame_rtt_ms']])))
    print(json.dumps(summary), flush=True)
    args.output.write_text(json.dumps(dict(summary=summary, rows=rows), ensure_ascii=False, indent=2), encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='ws://127.0.0.1:8011/v1/stream')
    parser.add_argument('--toolkit', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--limit', type=int, default=36)
    asyncio.run(run(parser.parse_args()))


if __name__ == '__main__':
    main()
