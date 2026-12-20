"""GestureSign v2 word inference; the upstream feature files are copied verbatim.

Copyright (c) 2026 Shashank Yadav (MIT), see vendor/gesturesign/LICENSE.
Source: https://github.com/shashank11yadav/GestureSign
Commit: 26e8fa4aabb238e4ae54483ed49a0b37b1388d34.
"""
import hashlib
import json
import platform
from pathlib import Path
import sys
import time
import unicodedata

import numpy as np
from .hand_selection import HandSelection, primary_face

# Upstream features.py uses absolute gesturesign imports; keep its bytes intact.
sys.path.insert(0, str(Path(__file__).parent / 'vendor'))
from gesturesign import features, resample


def normalize_label(value):
    return unicodedata.normalize('NFC', value).replace('_', ' ').lower().strip()


def finish_features(frames, timestamps):
    frames = np.asarray(frames, np.float32)
    timestamps = np.asarray(timestamps, np.float64)
    if frames.ndim != 3 or frames.shape[1:] != (543, 3) or len(frames) < 8:
        raise ValueError('Quá ít khung hình (cần >= 8). Ký lâu hơn hoặc kiểm tra camera.')
    if timestamps.shape != (len(frames),) or not np.isfinite(timestamps).all() or np.any(np.diff(timestamps) <= 0):
        raise ValueError('Frame timestamps must strictly increase')
    if np.isfinite(frames[:, [468, 522], 0]).any(axis=1).sum() < 3:
        raise ValueError('Không thấy tay đủ lâu (cần >= 3 khung hình có tay).')
    fps = (len(timestamps) - 1) / max(1e-3, (timestamps[-1] - timestamps[0]) / 1000.)
    sequence = resample.fit_length(resample.resample(frames, fps, 30.), 64)
    if len(sequence) < 8:
        raise ValueError('Gesture is too short')
    output = features.sequence_features(sequence, 'hands_pose_lips')
    if output.shape != (len(sequence), 460) or not np.isfinite(output).all():
        raise ValueError('Invalid GestureSign features')
    return output


class WordRecognizer:
    def __init__(self, folder):
        import onnxruntime as ort
        folder = Path(folder)
        descriptor = json.loads(Path(__file__).with_name('gesturesign_bundle.json').read_text(encoding='utf-8'))
        for name, expected in descriptor['files'].items():
            path = folder / name
            if path.stat().st_size != expected['bytes'] or hashlib.sha256(path.read_bytes()).hexdigest() != expected['sha256']:
                raise ValueError('GestureSign model checksum differs: ' + name)
        self.labels = [normalize_label(word) for word in json.loads((folder / 'model200_labels.json').read_text(encoding='utf-8'))['words']]
        if len(self.labels) != 208 or len(set(self.labels)) != 208:
            raise ValueError('Expected 208 unique GestureSign labels')
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.model = ort.InferenceSession(str(folder / 'model200.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
        if self.model.get_inputs()[0].shape != [1, 'T', 460]:
            raise ValueError('Expected frames[1,T,460]')

    def recognize(self, frames, timestamps):
        started = time.perf_counter()
        values = finish_features(frames, timestamps)
        prepared = time.perf_counter()
        logits, embedding = self.model.run(['logits', 'embedding'], {'frames': values[None]})
        logits, embedding = logits[0], embedding[0]
        if logits.shape != (208,) or embedding.shape != (128,) or not np.isfinite(logits).all() or not np.isfinite(embedding).all():
            raise ValueError('Invalid GestureSign model output')
        probabilities = np.exp(logits - np.max(logits))
        probabilities /= probabilities.sum()
        order = np.argsort(-probabilities, kind='stable')[:3]
        return dict(candidates=[dict(label=self.labels[i], score=float(probabilities[i])) for i in order],
                    embedding=embedding, features=values,
                    timing=dict(features_ms=1000 * (prepared - started), onnx_ms=1000 * (time.perf_counter() - prepared)))


def holistic_version():
    return '0.10.18' if platform.system()=='Linux' and platform.machine()=='aarch64' else '0.10.21'


class HolisticDetector:
    def __init__(self):
        import mediapipe as mp
        expected=holistic_version()
        if mp.__version__ != expected or not hasattr(mp, 'solutions'):
            raise RuntimeError('GestureSign requires MediaPipe '+expected+' legacy Holistic')
        self.model = mp.solutions.holistic.Holistic(static_image_mode=False, model_complexity=1,
            smooth_landmarks=True, enable_segmentation=False, refine_face_landmarks=False,
            min_detection_confidence=.5, min_tracking_confidence=.5)
        self.selection = HandSelection()
        self.stamp = 0
        self.face_model = None
        self.pending = None
        self.confirmed_frame = None
        self.subject = None

    def reset(self):
        self.model.reset()
        self.selection.reset()
        self.stamp = 0
        self.pending = None
        self.confirmed_frame = None
        self.subject = None

    def detect(self, bgr, timestamp_ms=None):
        import cv2
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        if self.face_model is None:
            import mediapipe as mp
            self.face_model = mp.solutions.face_detection.FaceDetection(model_selection=0, min_detection_confidence=.5)
        subject = primary_face(self.face_model.process(rgb).detections, bgr.shape[1] / bgr.shape[0])
        result = self.model.process(rgb)
        frame = np.full((543, 3), np.nan, np.float32)
        for part, start, count in [(result.face_landmarks, 0, 468), (result.left_hand_landmarks, 468, 21),
                                   (result.pose_landmarks, 489, 33), (result.right_hand_landmarks, 522, 21)]:
            if part is not None:
                frame[start:start + count] = [[point.x, point.y, point.z] for point in part.landmark[:count]]
        poses = []
        if result.pose_landmarks is not None:
            poses = [[[p.x, p.y, p.z, p.visibility] for p in result.pose_landmarks.landmark]]
        self.subject = subject
        stamp = time.monotonic() * 1000 if timestamp_ms is None else timestamp_ms
        return self.select_frame(frame, bgr.shape[1] / bgr.shape[0], stamp, poses, subject)

    def select_frame(self, frame, aspect, stamp, poses=(), subject=None):
        """JPEG and client XYZ share tracks and the buffered first observation."""
        frame = frame.copy()
        hands, slots = [], []
        for start in (468, 522):
            if np.isfinite(frame[start:start + 21]).all():
                hands.append(frame[start:start + 21])
                slots.append(start)
        self.stamp = stamp
        indices, _ = self.selection.select(hands, poses, aspect, stamp, subject=subject,
            sides=['left' if start == 468 else 'right' for start in slots])
        self.confirmed_frame = None
        if self.pending is not None and self.selection.confirmed_previous:
            previous, previous_slots, previous_stamp = self.pending
            confirmed = previous.copy()
            confirmed[468:489] = confirmed[522:543] = np.nan
            released = False
            for i in self.selection.confirmed_previous:
                if not 0 <= i < len(previous_slots) or previous_slots[i] not in [slots[j] for j in indices]:
                    continue
                start = previous_slots[i]
                confirmed[start:start + 21] = previous[start:start + 21]
                released = True
            if released:
                self.confirmed_frame = (confirmed, previous_stamp)
        self.pending = (frame.copy(), slots, self.stamp)
        for i, start in enumerate(slots):
            if i not in indices:
                frame[start:start + 21] = np.nan
        return frame

    def close(self):
        self.model.close()
        if self.face_model is not None:
            self.face_model.close()
