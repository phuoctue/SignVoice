"""Word session adapter that leaves TensorFlow/Tasks in their existing venv."""
import json
import os
from pathlib import Path
import queue
import struct
import subprocess
import threading
import time

import cv2
import numpy as np


def enabled():
    value = os.getenv('AI_WORD_GESTURESIGN', '1')
    if value not in ('0', '1'):
        raise ValueError('AI_WORD_GESTURESIGN must be 0 or 1')
    return value == '1'


def bundle_info():
    return json.loads(Path(__file__).with_name('gesturesign_bundle.json').read_text(encoding='utf-8'))


class WordSession:
    def __init__(self):
        project = Path(__file__).resolve().parents[1]
        default_python = project / 'ai_service/.venv-gesturesign' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
        executable = Path(os.getenv('AI_GESTURESIGN_PYTHON') or default_python)
        if not executable.is_file():
            raise ValueError('Cài runtime GestureSign bằng scripts/setup-gesturesign.ps1 trước khi dùng word mode.')
        descriptor = bundle_info()
        self.folder = Path(os.getenv('AI_GESTURESIGN_MODEL_DIR') or project / 'ai_service/models' / descriptor['directory'])
        self.responses = queue.Queue(maxsize=1)
        self.process_handle = subprocess.Popen([str(executable), '-u', '-m', 'ai_service.gesturesign_runtime.worker', str(self.folder)],
            cwd=project, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            env={**os.environ, 'PYTHONIOENCODING': 'utf-8'},
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        self.reader = threading.Thread(target=self._read, daemon=True, name='gesturesign-response')
        self.reader.start()
        self.worker = self
        self.on_update = None
        self.last_stamp = -1.
        self.last_sequence = -1
        self.explicit = False
        self.return_to_pool = None
        try:
            if self._response(timeout=120).get('ready') is not True:
                raise ValueError('GestureSign worker could not initialize')
        except Exception:
            self.close()
            raise

    def _read(self):
        try:
            for line in self.process_handle.stdout:
                self.responses.put(json.loads(line))
        except (ValueError, OSError):
            pass
        finally:
            try:
                self.responses.put_nowait(None)
            except queue.Full:
                pass  # A response already queued during close must not strand this thread.

    def _response(self, timeout=30):
        try:
            result = self.responses.get(timeout=timeout)
        except queue.Empty as exc:
            raise ValueError('GestureSign worker timed out') from exc
        if result is None:
            raise ValueError('GestureSign worker stopped; check isolated dependencies/model checksums')
        return result

    def process(self, meta, frame):
        stamp, sequence = float(meta['timestamp_ms']), int(meta['sequence'])
        if stamp <= self.last_stamp or sequence <= self.last_sequence:
            raise ValueError('Frame timestamps and sequences must strictly increase')
        self.last_stamp, self.last_sequence = stamp, sequence
        factor = min(1., 640 / max(frame.shape[:2]))
        if factor < 1:
            frame = cv2.resize(frame, (round(frame.shape[1] * factor), round(frame.shape[0] * factor)))
        header = dict(timestamp_ms=stamp, sequence=sequence, width=frame.shape[1], height=frame.shape[0])
        started = time.perf_counter()
        result = self._request(header, frame.tobytes())
        result.setdefault('timing', {})['worker_rtt_ms'] = 1000 * (time.perf_counter() - started)
        return result

    def observe(self, meta):
        if not self.explicit:
            return None
        observation = meta['hand_observation']
        # Preserve missing pose/lips as NaN for the toolkit's masked features.
        hands = np.full((2, 21, 3), np.nan, np.float32)
        labels, landmarks = observation['handedness'], observation['landmarks']
        if len(labels) == 2 and labels[0] == labels[1]:
            # Match ensemble wrist-x order on collisions, keeping input order for ties.
            hands[:] = sorted(landmarks, key=lambda points: points[0][0])
        else:
            for side, points in zip(labels, landmarks):
                hands[int(side == 'Right')] = points
        return self._request(dict(action='hands', timestamp_ms=meta['timestamp_ms'],
                                  sequence=self.last_sequence), hands.tobytes())

    def _request(self, meta, payload=b''):
        header = json.dumps(meta).encode()
        self.process_handle.stdin.write(struct.pack('!I', len(header)) + header + payload)
        self.process_handle.stdin.flush()
        return self._response()

    def start_segment(self):
        self.reset(explicit=True)

    def end_segment(self):
        self.explicit = False
        return self._request(dict(action='segment_end'))

    def reset(self, explicit=False):
        if self._request(dict(action='reset', explicit=explicit)).get('ready') is not True:
            raise ValueError('GestureSign worker reset failed')
        self.explicit = explicit
        self.last_stamp = -1.
        self.last_sequence = -1

    def recognition_update(self):
        return None  # Completion is included in the same frame response.

    def enable_diagnostics(self):
        pass

    def drain_diagnostics(self):
        return dict(records=[], recorded_batches=0, truncated=False, reason='GestureSign uses frame timing, not TCN feature replay')

    def close(self):
        if self.return_to_pool is not None:
            self.return_to_pool(self)
            return
        self.shutdown()

    def shutdown(self):
        self.process_handle.stdin.close()
        if self.process_handle.poll() is None:
            try:
                self.process_handle.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process_handle.kill()
                self.process_handle.wait(timeout=5)
        self.process_handle.stdout.close()
        self.reader.join(timeout=1)


class WordSessionPool:
    """Warm once at startup; reset Holistic and buffers before each new client."""
    def __init__(self):
        self.lock = threading.Lock()
        session = WordSession()
        session.return_to_pool = self.release
        self.sessions = [session]
        self.idle = [session]

    def acquire(self):
        with self.lock:
            session = self.idle.pop() if self.idle else None
            if session is None:
                if len(self.sessions) >= 2:
                    raise ValueError('GestureSign service is busy')
                session = WordSession()
                session.return_to_pool = self.release
                self.sessions.append(session)
        try:
            session.reset()
        except Exception:
            with self.lock:
                self.sessions.remove(session)
            session.shutdown()
            raise
        return session

    def release(self, session):
        with self.lock:
            if session not in self.idle:
                self.idle.append(session)

    def close(self):
        for session in self.sessions:
            session.shutdown()
