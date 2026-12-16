"""Bounded 8 fps / three-second word windows, run in the Holistic venv only."""
from collections import deque
import time

import numpy as np

from .gesturesign_word import HolisticDetector, WordRecognizer


class WordStream:
    def __init__(self, folder):
        self.recognizer = WordRecognizer(folder)
        self.detector = HolisticDetector()
        self.reset()

    def reset(self):
        self.detector.model.reset()
        self.frames = deque(maxlen=25)
        self.timestamps = deque(maxlen=25)
        self.next_sample = None
        self.last_hand = None
        self.event_index = 0
        self.publication = 0
        self.cooldown = False
        self.last_tracking = dict(hands=0, landmarks=[])

    def process(self, meta, image):
        started = time.perf_counter()
        stamp = float(meta['timestamp_ms'])
        self.publication += 1
        result = dict(type='result', sequence=meta['sequence'], timestamp_ms=stamp, mode='words',
                      publication=self.publication, confirmed=None, candidates=[], events=[],
                      hands=0, landmarks=[], opencv={}, status='tracking', score=None)
        result.update(self.last_tracking)
        if self.next_sample is not None and stamp + .001 < self.next_sample:
            result['status'] = 'sampling'
            return result
        self.next_sample = stamp + 125 if self.next_sample is None else self.next_sample + 125
        if self.next_sample <= stamp:
            self.next_sample = stamp + 125  # Skip missed slots instead of catching up in a burst.
        frame = self.detector.detect(image)
        holistic_ms = 1000 * (time.perf_counter() - started)
        hands = int(np.isfinite(frame[[468, 522], 0]).sum())
        result.update(hands=hands, landmarks=[frame[start:start + 21, :2].tolist()
                      for start in (468, 522) if np.isfinite(frame[start:start + 21, :2]).all()])
        self.last_tracking = {key: result[key] for key in ('hands', 'landmarks')}
        result['timing'] = dict(holistic_ms=holistic_ms)
        if hands:
            self.last_hand = stamp
        if self.cooldown:
            if not hands:
                self.cooldown = False
            return result
        if not self.frames and not hands:
            result.update(status='idle', message='Không thấy tay. Đưa tay vào khung hình để ký.')
            return result
        self.frames.append(frame)
        self.timestamps.append(stamp)
        # A brief hand appearance still needs the toolkit's eight captured frames.
        complete = len(self.frames) >= 8 and (stamp - self.timestamps[0] >= 3000 or (not hands and stamp - self.last_hand >= 375))
        if not complete:
            return result
        try:
            # A completely unobserved camera tail is outside the measured sign.
            while self.frames and not np.isfinite(self.frames[-1]).any():
                self.frames.pop()
                self.timestamps.pop()
            prediction = self.recognizer.recognize(self.frames, self.timestamps)
            top = prediction['candidates']
            self.event_index += 1
            result.update(confirmed=top[0]['label'], score=top[0]['score'], candidates=top, status='confirmed',
                          events=[dict(id=self.event_index, label=top[0]['label'], timestamp_ms=stamp, verification='gesturesign')])
            result['timing'].update(prediction['timing'])
        except ValueError as exc:
            result.update(status='uncertain', message=str(exc))
        finally:
            self.frames.clear()
            self.timestamps.clear()
        # A long held sign produces one event; lower the hands before repeating.
        self.cooldown = bool(hands)
        result['processing_ms'] = 1000 * (time.perf_counter() - started)
        return result

    def close(self):
        self.detector.close()
