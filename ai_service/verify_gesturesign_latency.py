"""Paired Windows latency probe; isolates toolkit data and manages only its own reference server."""
import argparse
import asyncio
import ctypes
from ctypes import wintypes
import http.client
import json
import os
from pathlib import Path
import socket
import statistics
import struct
import subprocess
import tempfile
import time
from urllib.parse import urlparse
import uuid

import cv2
import numpy as np
from websockets.asyncio.client import connect

ROOT = OUT = None
REFERENCE_PORT = 5341
SERVICE_URL = 'ws://127.0.0.1:8011/v1/stream'


def host_times():
    idle, kernel, user = wintypes.FILETIME(), wintypes.FILETIME(), wintypes.FILETIME()
    assert ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user))
    value = lambda t: (t.dwHighDateTime << 32) + t.dwLowDateTime
    return value(idle), value(kernel) + value(user)


async def idle_cpu():
    first = host_times()
    await asyncio.sleep(1)
    last = host_times()
    return 100 * (1 - (last[0] - first[0]) / (last[1] - first[1]))


def images():
    rows = json.loads((ROOT / 'tools/bench_live_results.json').read_text(encoding='utf-8'))
    path = Path(next(row['video'] for row in rows if row['word'] == 'giây')).resolve()
    assert path.is_relative_to((ROOT / 'samples_small').resolve())
    cap = cv2.VideoCapture(str(path))
    rate = cap.get(cv2.CAP_PROP_FPS)
    assert rate > 0
    output, index, due = [], 0, 0.
    while len(output) < 24:
        ok, image = cap.read()
        assert ok, 'Need three seconds of public video'
        stamp = index * 1000 / rate
        index += 1
        if stamp + .001 < due:
            continue
        due += 125
        factor = min(1., 640 / max(image.shape[:2]))
        if factor < 1:
            image = cv2.resize(image, (round(image.shape[1] * factor), round(image.shape[0] * factor)))
        ok, encoded = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 92])
        assert ok
        output.append((encoded.tobytes(), image.shape[1], image.shape[0]))
    cap.release()
    ok, encoded = cv2.imencode('.jpg', np.zeros_like(image), [cv2.IMWRITE_JPEG_QUALITY, 92])
    assert ok
    blank = (encoded.tobytes(), image.shape[1], image.shape[0])
    return output, blank


def reference_trial(frames):
    connection = http.client.HTTPConnection('127.0.0.1', REFERENCE_PORT, timeout=30)
    def request(path, payload=None, headers=None):
        if isinstance(payload, dict):
            payload = json.dumps(payload).encode()
        connection.request('GET' if payload is None else 'POST', path, payload,
                           headers or {'Content-Type': 'application/json'})
        response = connection.getresponse()
        data = json.loads(response.read())
        assert response.status == 200, data
        return data
    assert request('/api/profile')['store_count'] == 0
    sid = request('/api/start', dict(mode='recognize', person='p1'))['sid']
    started = time.perf_counter()
    rtts = []
    for index, (jpeg, _, _) in enumerate(frames):
        due = started + (index + 1) / 8
        time.sleep(max(0., due - time.perf_counter()))
        before = time.perf_counter()
        request('/api/frame/' + sid, jpeg, {'Content-Type': 'image/jpeg', 'X-T': str((index + 1) * 125)})
        rtts.append(1000 * (time.perf_counter() - before))
    finish = time.perf_counter()
    result = request('/api/finish/' + sid, {})
    ended = time.perf_counter()
    metrics = request('/api/profile')
    connection.close()
    assert metrics['store_count'] == 0
    return dict(post_sign_ms=max(0., 1000 * (ended - started - 3)),
                finish_rtt_ms=1000 * (ended - finish), frame_rtt_ms=rtts,
                metrics=metrics['metrics'], top=result['top'])


async def word_trial(frames, blank):
    sent = {}
    ack = {}
    stage_rows = []
    events = []
    done = asyncio.get_running_loop().create_future()
    async with connect(SERVICE_URL, open_timeout=30) as stream:
        await stream.send(json.dumps(dict(mode='words')))
        ready = json.loads(await asyncio.wait_for(stream.recv(), 30))
        assert ready.get('word_engine') == 'gesturesign_208', ready
        started = time.perf_counter()
        async def receive():
            async for message in stream:
                data = json.loads(message)
                if data.get('type') == 'error':
                    raise RuntimeError(str(data))
                sequence = data.get('sequence')
                if data.get('type') == 'frame_received':
                    ack[sequence] = 1000 * (time.perf_counter() - sent[sequence])
                if data.get('type') == 'result':
                    stage_rows.append(dict(sequence=sequence, timing=data.get('timing', {}),
                                           dropped_frames=data.get('dropped_frames', 0)))
                    if data.get('events'):
                        events.extend(data['events'])
                        if not done.done():
                            done.set_result((time.perf_counter(), data))
        reader = asyncio.create_task(receive())
        try:
            for index, (jpeg, width, height) in enumerate(frames + [blank] * 8):
                await asyncio.sleep(max(0., started + (index + 1) / 8 - time.perf_counter()))
                meta = json.dumps(dict(sequence=index, timestamp_ms=(index + 1) * 125, format='jpeg',
                                      width=width, height=height, rotation=0, mirrored=False)).encode()
                sent[index] = time.perf_counter()
                await stream.send(struct.pack('!I', len(meta)) + meta + jpeg)
            completed, result = await asyncio.wait_for(asyncio.shield(done), 10)
            return dict(post_sign_ms=max(0., 1000 * (completed - started - 3)),
                        ack_ms=list(ack.values()), stages=stage_rows, top=result['candidates'],
                        events=events, frames_sent=len(sent))
        finally:
            reader.cancel()
            await asyncio.gather(reader, return_exceptions=True)


async def measure(pairs):
    frames, blank = images()
    rows = []
    for pair in range(pairs):
        for kind in (['reference', 'new'] if pair % 2 == 0 else ['new', 'reference']):
            cpu = await idle_cpu()
            row = dict(pair=pair, route=kind, idle_host_cpu_percent=cpu)
            row.update(reference_trial(frames) if kind == 'reference' else await word_trial(frames, blank))
            rows.append(row)
            OUT.write_text(json.dumps(dict(rows=rows), ensure_ascii=False, indent=2), encoding='utf-8')
            print(json.dumps({k: row[k] for k in ['pair', 'route', 'idle_host_cpu_percent', 'post_sign_ms']}), flush=True)
            await asyncio.sleep(.5)
    summary = {kind: dict(post_sign_median_ms=statistics.median(r['post_sign_ms'] for r in rows if r['route'] == kind),
                         idle_host_cpu_mean_percent=statistics.mean(r['idle_host_cpu_percent'] for r in rows if r['route'] == kind))
               for kind in ['reference', 'new']}
    reference = [row for row in rows if row['route'] == 'reference']
    current = [row for row in rows if row['route'] == 'new']
    keys = ['decode','detect','features','encoder','model200','rank_total','json_and_send']
    summary['reference']['stages_mean_ms'] = {key: statistics.mean(values) for key in keys
        if (values := [value for row in reference for value in row['metrics'].get(key, [])])}
    stages = [sample['timing'] for row in current for sample in row['stages']]
    keys = ['holistic_ms','features_ms','onnx_ms','worker_rtt_ms']
    summary['new']['stages_mean_ms'] = {key: statistics.mean(values) for key in keys
        if (values := [sample[key] for sample in stages if key in sample])}
    summary['new']['ack_mean_ms'] = statistics.mean(value for row in current for value in row['ack_ms'])
    summary['cpu_probe'] = 'Windows GetSystemTimes, one second before each trial'
    summary['idle_host_confirmed'] = all(row['idle_host_cpu_percent'] < 15 for row in rows)
    print(json.dumps(summary), flush=True)
    OUT.write_text(json.dumps(dict(summary=summary, rows=rows), ensure_ascii=False, indent=2), encoding='utf-8')


def reference_copy(toolkit, port, stop_path):
    source = (toolkit / 'tools/profile_http.py').read_text(encoding='utf-8')
    root_line = 'ROOT=Path(__file__).resolve().parents[1]'
    private_read = "(ROOT/'data/recordings').glob('*/*/*.npz')"
    handler = '  def do_POST(self):\n'
    if root_line not in source or private_read not in source or source.count(handler) != 1:
        raise ValueError('Reference profiler changed; inspect it before running, private data must remain isolated')
    source = source.replace(root_line, 'ROOT=Path(' + repr(str(toolkit)) + ')')
    source = source.replace(private_read, "s.REC.glob('*/*/*.npz')")
    source = source.replace("('127.0.0.1',5341)", "('127.0.0.1'," + str(port) + ')')
    shutdown = handler + '   if self.path==' + repr(stop_path) + ':\n'
    shutdown += "    self.send(200,dict(stopped=True));threading.Thread(target=self.server.shutdown,daemon=True).start();return\n"
    return source.replace(handler, shutdown, 1)


def reference_request(port, path, stop=False):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=2)
    try:
        connection.request('POST' if stop else 'GET', path, b'{}' if stop else None)
        response = connection.getresponse()
        data = json.loads(response.read())
        if response.status != 200:
            raise ValueError('Reference returned HTTP ' + str(response.status))
        return data
    finally:
        connection.close()


def main():
    global ROOT, OUT, REFERENCE_PORT, SERVICE_URL
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--toolkit', type=Path, required=True)
    parser.add_argument('--word-python', type=Path, required=True)
    parser.add_argument('--service-url', default='http://127.0.0.1:8011')
    parser.add_argument('--reference-port', type=int, default=5341)
    parser.add_argument('--pairs', type=int, default=5)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if os.name != 'nt':
        parser.error('This host CPU probe is for Windows; Linux/Render measurement is separate')
    service = urlparse(args.service_url)
    if service.hostname not in ('127.0.0.1','localhost') or service.port in (8001,5340):
        parser.error('Use a separate local test AI service, never owner ports 8001/5340')
    if not 1024 <= args.reference_port <= 65535 or args.reference_port in (8001,5340,service.port):
        parser.error('Reference port must be a separate test port')
    if not 1 <= args.pairs <= 20 or args.output.suffix.lower() != '.json':
        parser.error('Use 1..20 pairs and a JSON output path')
    ROOT, OUT = args.toolkit.resolve(), args.output.resolve()
    REFERENCE_PORT = args.reference_port
    SERVICE_URL = args.service_url.rstrip('/').replace('http://','ws://').replace('https://','wss://') + '/v1/stream'
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', REFERENCE_PORT))
    stop_path = '/api/profile-stop/' + uuid.uuid4().hex
    source = reference_copy(ROOT, REFERENCE_PORT, stop_path)
    project = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix='signvoice-gsign-latency-') as scratch:
        scratch = Path(scratch)
        script = scratch / 'reference.py'
        script.write_text(source, encoding='utf-8')
        env = {**os.environ, 'PYTHONIOENCODING':'utf-8', 'PYTHONDONTWRITEBYTECODE':'1',
               'VSL200_DATA':str(scratch / 'empty-data')}
        env.setdefault('MPLCONFIGDIR', str(project / 'ai_service/.cache/latency-mpl'))
        with (scratch / 'reference.log').open('w', encoding='utf-8') as log:
            process = subprocess.Popen([str(args.word_python.resolve()), str(script), '--serve','--threads','2'],
                cwd=project, env=env, stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW)
            ready = False
            try:
                deadline = time.monotonic() + 180
                while time.monotonic() < deadline:
                    if process.poll() is not None:
                        raise RuntimeError('Isolated reference exited; check toolkit/models/dependencies')
                    try:
                        assert reference_request(REFERENCE_PORT, '/api/profile')['store_count'] == 0
                        ready = True
                        break
                    except (OSError, http.client.HTTPException):
                        time.sleep(.5)
                if not ready:
                    raise TimeoutError('Isolated reference did not initialize')
                asyncio.run(measure(args.pairs))
            finally:
                if ready:
                    try:
                        reference_request(REFERENCE_PORT, stop_path, True)
                    except (OSError, ValueError, http.client.HTTPException):
                        pass
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    subprocess.run(['taskkill','/PID',str(process.pid),'/T','/F'],
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
                    process.wait(timeout=10)


if __name__ == '__main__':
    main()
