import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import cv2
import numpy as np
from fastapi.testclient import TestClient

from . import test_gpu_fast_path, test_service
from .gesturesign_session import WordSession
from .gesturesign_stream import WordStream
from .protocol import CaptureSegments
from .server import app


class SegmentTests(unittest.TestCase):
    def test_ids_are_integers_and_only_new_starts_replace_captures(self):
        state = CaptureSegments()
        for invalid in (None, True, 1.5, '1'):
            with self.assertRaises(ValueError):
                state.accept(dict(type='segment_start', segment_id=invalid))
        self.assertTrue(state.accept(dict(type='segment_start', segment_id=1)))
        self.assertTrue(state.accept(dict(type='segment_start', segment_id=2)))
        self.assertFalse(state.accept(dict(type='segment_start', segment_id=2)))
        self.assertFalse(state.accept(dict(type='segment_end', segment_id=1)))
        self.assertFalse(state.accept(dict(segment_id=3)))
        self.assertFalse(state.accept(dict(type='hand_observation', observation={'segment_id': 1})))
        self.assertFalse(state.accepts_sample(dict(segment_id=2, hand_observation={'segment_id': 1})))
        self.assertTrue(state.accepts_sample(dict(sequence=0)))
        self.assertTrue(state.accept(dict(type='segment_end', segment_id=2)))
        self.assertFalse(state.accept(dict(segment_id=2)))
        self.assertTrue(state.accept(dict(type='hand_observation')))

    def test_ensemble_scores_only_current_measured_window_and_respects_rejection(self):
        session = test_gpu_fast_path.GpuFastPathTests().session()
        session.recognizer.labels = ['a', 'b', 'c', 'd']
        session.allowed = set(session.recognizer.labels)
        predict = Mock(return_value=(np.array([.1, .5, .3, .1]), np.zeros(4, bool)))
        session.recognizer.word_head = SimpleNamespace(predict=predict)
        session.start_segment()
        session._submit(np.ones(126), np.zeros(8), 0, np.zeros(4))
        session.start_segment()
        for j in range(8):
            session._submit(np.ones(126), np.zeros(8), j / 8, np.zeros(4))
        result = session.end_segment()
        self.assertIsNone(result['confirmed'])
        self.assertEqual([r['label'] for r in result['candidates']], ['b', 'c', 'a'])
        np.testing.assert_array_equal(predict.call_args.args[0][0][3], np.arange(8) / 8)
        session.worker.submit.assert_not_called()
        session.start_segment()
        self.assertEqual(session.end_segment(), dict(confirmed=None, candidates=[]))
        predict.assert_called_once()

    @patch('ai_service.gesturesign_stream.HolisticDetector')
    @patch('ai_service.gesturesign_stream.WordRecognizer')
    def test_gesturesign_waits_for_end_even_after_idle_gap_and_three_seconds(self, model, detector):
        stream = WordStream('unused')
        visible = np.zeros((543, 3), np.float32)
        absent = visible.copy()
        absent[468:489] = absent[522:] = np.nan
        seen = []
        def predict(frames, stamps):
            seen.append(list(stamps))
            return dict(candidates=[dict(label='tôi', score=.9)])
        model.return_value.recognize.side_effect = predict
        for length in (48, 9):
            stream.reset(explicit=True)
            for j in range(length):
                detector.return_value.detect.return_value = absent if 4 <= j <= 9 else visible
                result = stream.process(dict(timestamp_ms=j * 125, sequence=j), None)
                self.assertIsNone(result['confirmed'])
            self.assertEqual(stream.end_segment()['confirmed'], 'tôi')
            self.assertEqual(seen[-1], list(range(0, length * 125, 125)))
        self.assertEqual(len(seen), 2)
        stream.reset(explicit=True)
        self.assertEqual(stream.end_segment(), dict(confirmed=None, candidates=[]))
        stream.reset(explicit=True)
        for j in range(8):
            stream.process(dict(timestamp_ms=j * 100000, sequence=j), None, visible)
        self.assertEqual(stream.end_segment(), dict(confirmed=None, candidates=[]))
        self.assertEqual(len(seen), 2)

    def test_gesturesign_hand_slots(self):
        session = WordSession.__new__(WordSession)
        session._request = Mock(return_value=dict(ready=True))
        session.start_segment()
        a, b = [[.2, .4, -.1]] * 21, [[.6, .5, -.2]] * 21
        missing = np.full((21, 3), np.nan)
        for labels, points, expected in (
            (['Right', 'Right'], [a, b], [a, b]),
            (['Left', 'Left'], [b, a], [a, b]),
            (['Left'], [b], [b, missing]),
            (['Right'], [a], [missing, a]),
            (['Right', 'Left'], [a, b], [b, a]),
        ):
            with self.subTest(labels=labels):
                session.observe(dict(timestamp_ms=123, hand_observation=dict(
                    handedness=labels, landmarks=points)))
                payload = session._request.call_args.args[1]
                np.testing.assert_allclose(np.frombuffer(payload, np.float32).reshape(2, 21, 3), expected)

    def test_gesturesign_transports_measured_xyz_only_inside_segment(self):
        session = WordSession.__new__(WordSession)
        session._request = Mock(return_value=dict(ready=True))
        session.reset()
        meta = dict(timestamp_ms=123, hand_observation=dict(
            handedness=['Right'], landmarks=[[[.5, .25, -.1]] * 21]))
        self.assertIsNone(session.observe(meta))
        session.start_segment()
        session.observe(meta)
        header, payload = session._request.call_args.args
        self.assertEqual(header['action'], 'hands')
        hands = np.frombuffer(payload, np.float32).reshape(2, 21, 3)
        self.assertTrue(np.isnan(hands[0]).all())
        np.testing.assert_allclose(hands[1, 0], [.5, .25, -.1])
        session.end_segment()
        self.assertIsNone(session.observe(meta))

    def test_socket_orders_frames_and_xyz_before_end_and_drops_late_packets(self):
        calls = []
        session = Mock()
        session.start_segment.side_effect = lambda: calls.append('start')
        def process(meta, frame):
            calls.append('frame')
            return dict(type='result', publication=len(calls), hands=1, confirmed=None)
        session.process.side_effect = process
        session.observe.side_effect = lambda meta: calls.append('xyz')
        def finish():
            calls.append('end')
            return dict(confirmed='tôi', candidates=[dict(label='tôi', score=.9)])
        session.end_segment.side_effect = finish
        engine = SimpleNamespace(info=lambda: dict(ready=True, hand_model_sha256='hash'),
                                 session=lambda *args: session)
        jpeg = cv2.imencode('.jpg', np.zeros((24, 32, 3), np.uint8))[1].tobytes()
        def packet(number):
            return test_service.packet(dict(width=32, height=24, format='jpeg', segment_id=number), jpeg)
        observation = dict(schema='mediapipe_hand_3d_v1', sdk='0.10.32', model_sha256='hash',
                           width=32, height=24, timestamp_ms=125, landmarks=[], handedness=[])
        with patch('ai_service.engine.Engine', return_value=engine), patch(
                'ai_service.model_selection.resolve_selection', return_value={'model_dir':'unused'}):
            with TestClient(app) as client, client.websocket_connect('/v1/stream') as socket:
                socket.send_json(dict(mode='words'))
                self.assertTrue(socket.receive_json()['segment_control'])
                for number in (1, 2):
                    socket.send_json(dict(type='segment_start', segment_id=number))
                    socket.send_bytes(packet(number))
                    socket.send_bytes(packet(number - 1))
                    socket.send_json(dict(type='hand_observation', segment_id=number - 1, observation=observation))
                    socket.send_json(dict(type='hand_observation', segment_id=number, observation=observation))
                    socket.send_json(dict(type='segment_end', segment_id=number - 1))
                    socket.send_json(dict(type='segment_end', segment_id=number))
                    self.assertEqual(socket.receive_json()['type'], 'frame_received')
                    tracked = socket.receive_json()
                    self.assertEqual((tracked['type'], tracked['segment_id']), ('result', number))
                    self.assertEqual(socket.receive_json()['type'], 'observation_received')
                    self.assertEqual(socket.receive_json(), dict(type='segment_result', segment_id=number,
                        confirmed='tôi', candidates=[dict(label='tôi', score=.9)]))
                    socket.send_bytes(packet(number))
        self.assertEqual(calls, ['start', 'frame', 'xyz', 'end'] * 2)
