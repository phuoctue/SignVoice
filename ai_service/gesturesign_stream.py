"""Bounded 8 fps automatic and explicit word windows in the Holistic venv."""
from collections import deque
import time

import numpy as np

from .gesturesign_word import HolisticDetector, WordRecognizer
from .hand_selection import HandSelection


class WordStream:
    def __init__(self, folder):
        self.recognizer = WordRecognizer(folder)
        self.detector = HolisticDetector()
        self.reset()

    def reset(self, explicit=False):
        self.detector.reset()
        self.observation_selection = HandSelection()
        self.primary_pose = None
        self.pose_stamp = -float('inf')
        self.aspect = 1.
        self.explicit = explicit
        self.frames = deque(maxlen=49 if explicit else 25)
        self.timestamps = deque(maxlen=self.frames.maxlen)
        self.next_sample = None
        self.last_hand = None
        if not explicit:
            self.event_index = 0
            self.publication = 0
        self.cooldown = False
        self.last_tracking = dict(hands=0, landmarks=[])

    def _predict(self):
        # A completely unobserved camera tail is outside the measured sign.
        while self.frames and not np.isfinite(self.frames[-1]).any():
            self.frames.pop()
            self.timestamps.pop()
        return self.recognizer.recognize(self.frames, self.timestamps)

    def end_segment(self):
        try:
            # Mixed client clocks must not drive an unbounded 30 fps resample.
            if self.timestamps and self.timestamps[-1] - self.timestamps[0] > 35000:
                raise ValueError('Capture exceeds the stream timeout')
            top = self._predict()['candidates'] if self.frames else []
        except ValueError:
            top = []
        finally:
            self.explicit = False
            self.frames.clear()
            self.timestamps.clear()
            self.next_sample = self.last_hand = None
        return dict(confirmed=top[0]['label'] if top else None, candidates=top)

    def process(self, meta, image, frame=None):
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
        if frame is None:
            if image is not None:
                self.aspect = image.shape[1] / image.shape[0]
            frame = self.detector.detect(image, stamp)
            self.primary_pose = frame[489:522].copy()
            self.pose_stamp = stamp
            confirmed = self.detector.confirmed_frame
            # Release a buffered first observation only once its track is confirmed.
            if isinstance(confirmed, tuple) and not self.cooldown:
                previous, previous_stamp = confirmed
                if self.timestamps and self.timestamps[-1] == previous_stamp:
                    for start in (468, 522):
                        if np.isfinite(previous[start:start + 21]).all():
                            self.frames[-1][start:start + 21] = previous[start:start + 21]
                elif not self.frames:
                    self.frames.append(previous)
                    self.timestamps.append(previous_stamp)
        else:
            frame = frame.copy()
            slots = [start for start in (468, 522) if np.isfinite(frame[start:start + 21]).all()]
            poses = [self.primary_pose] if self.primary_pose is not None and 0 <= stamp - self.pose_stamp <= 350 else []
            indices, _ = self.observation_selection.select([frame[start:start + 21] for start in slots], poses,
                self.aspect, stamp)
            for i, start in enumerate(slots):
                if i not in indices:
                    frame[start:start + 21] = np.nan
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
        if self.explicit:
            return result
        # A brief hand appearance still needs the toolkit's eight captured frames.
        complete = len(self.frames) >= 8 and (stamp - self.timestamps[0] >= 3000 or (not hands and stamp - self.last_hand >= 375))
        if not complete:
            return result
        try:
            prediction = self._predict()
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
