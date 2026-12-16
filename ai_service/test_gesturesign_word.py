import json
from pathlib import Path
import unittest
from unittest.mock import patch

import numpy as np

from ai_service.gesturesign_word import finish_features, normalize_label


class GestureSignTests(unittest.TestCase):
    def test_packaged_labels_match_app_vocabulary(self):
        root = Path(__file__).resolve().parents[1]
        model = root / 'ai_service/models/gesturesign_208/model200_labels.json'
        if not model.is_file():
            self.skipTest('GestureSign model not packaged on this checkout')
        labels = json.loads(model.read_text(encoding='utf-8'))['words']
        app = json.loads((root / 'backend/src/config/demo-vocab.json').read_text(encoding='utf-8'))
        self.assertEqual(len(labels), 208)
        self.assertEqual([normalize_label(word) for word in labels], app)

    def test_empty_sequence_is_clear_error(self):
        with self.assertRaisesRegex(ValueError, 'Quá ít khung'):
            finish_features([], [])

    def test_no_hands_is_clear_error(self):
        with self.assertRaisesRegex(ValueError, 'Không thấy tay'):
            finish_features(np.full((8, 543, 3), np.nan), np.arange(8) * 125)

    def test_invalid_timestamps(self):
        with self.assertRaisesRegex(ValueError, 'strictly increase'):
            finish_features(np.zeros((8, 543, 3)), [0] * 8)

    def test_resampled_too_short_is_clear_error(self):
        with self.assertRaisesRegex(ValueError, 'too short'):
            finish_features(np.zeros((8, 543, 3)), np.arange(8) * .01)

    def test_features_keep_v2_contract(self):
        frames = np.random.default_rng(42).uniform(.2, .8, (24, 543, 3)).astype(np.float32)
        output = finish_features(frames, np.arange(24) * 125)
        self.assertEqual(output.shape, (64, 460))
        self.assertEqual(output.dtype, np.float32)
        self.assertTrue(np.isfinite(output).all())

    def test_flag_off_keeps_original_sessions_for_every_mode(self):
        from ai_service.engine import Engine
        from ai_service.gesturesign_session import enabled
        with patch.dict('os.environ', {'AI_WORD_GESTURESIGN': '0'}):
            engine = Engine.__new__(Engine)
            engine.gesturesign = enabled()
            with patch('ai_service.engine.VideoSession') as legacy:
                for mode in ('words', 'letters', 'digits', 'all'):
                    engine.session(mode)
                    legacy.assert_called_with(engine, mode, False)

    def test_flag_defaults_to_new_word_path_only(self):
        from ai_service.engine import Engine
        from ai_service.gesturesign_session import enabled
        with patch.dict('os.environ', {}, clear=True):
            self.assertTrue(enabled())
        engine = Engine.__new__(Engine)
        engine.gesturesign = True
        from unittest.mock import Mock
        engine.word_sessions = Mock()
        with patch('ai_service.engine.VideoSession') as legacy:
            engine.session('words')
            engine.word_sessions.acquire.assert_called_once_with()
            for mode in ('letters', 'digits', 'all'):
                engine.session(mode)
                legacy.assert_called_with(engine, mode, False)

    def test_word_pool_reuses_worker_and_resets_every_client(self):
        from ai_service.gesturesign_session import WordSessionPool
        with patch('ai_service.gesturesign_session.WordSession') as worker:
            pool = WordSessionPool()
            first = pool.acquire()
            pool.release(first)
            second = pool.acquire()
            self.assertIs(first, second)
            self.assertEqual(first.reset.call_count, 2)
            worker.assert_called_once_with()
            pool.close()
            first.shutdown.assert_called_once_with()

    def test_invalid_flag_is_rejected(self):
        from ai_service.gesturesign_session import enabled
        with patch.dict('os.environ', {'AI_WORD_GESTURESIGN': 'maybe'}):
            with self.assertRaises(ValueError):
                enabled()

    def test_worker_close_does_not_block_on_a_queued_response(self):
        import queue
        from types import SimpleNamespace
        from ai_service.gesturesign_session import WordSession
        session = WordSession.__new__(WordSession)
        session.responses = queue.Queue(maxsize=1)
        session.responses.put({'ready': True})
        session.process_handle = SimpleNamespace(stdout=[])
        session._read()
        self.assertEqual(session.responses.get_nowait(), {'ready': True})

    def test_window_is_bounded_and_held_sign_emits_once(self):
        from ai_service.gesturesign_stream import WordStream
        frame = np.zeros((543, 3), np.float32)
        with patch('ai_service.gesturesign_stream.HolisticDetector') as detector, patch('ai_service.gesturesign_stream.WordRecognizer') as model:
            detector.return_value.detect.return_value = frame
            model.return_value.recognize.return_value = dict(candidates=[dict(label='phở', score=.9)], timing={})
            stream = WordStream('unused')
            for index in range(25):
                result = stream.process(dict(timestamp_ms=index * 125, sequence=index), frame)
                self.assertLessEqual(len(stream.frames), 25)
            self.assertEqual(result['confirmed'], 'phở')
            self.assertEqual(result['events'][0]['label'], 'phở')
            result = stream.process(dict(timestamp_ms=3125, sequence=25), frame)
            self.assertEqual(result['events'], [])
            model.return_value.recognize.assert_called_once()

    def test_sampling_does_not_queue_frames(self):
        from ai_service.gesturesign_stream import WordStream
        frame = np.full((543, 3), np.nan, np.float32)
        with patch('ai_service.gesturesign_stream.HolisticDetector') as detector, patch('ai_service.gesturesign_stream.WordRecognizer'):
            detector.return_value.detect.return_value = frame
            stream = WordStream('unused')
            first = stream.process(dict(timestamp_ms=0, sequence=0), frame)
            self.assertIn('Không thấy tay', first['message'])
            stream.process(dict(timestamp_ms=100, sequence=1), frame)
            detector.return_value.detect.assert_called_once()
            self.assertEqual(len(stream.frames), 0)

    def test_brief_hand_gesture_waits_for_eight_captured_frames(self):
        from ai_service.gesturesign_stream import WordStream
        visible = np.zeros((543, 3), np.float32)
        absent = visible.copy()
        absent[468:489] = np.nan
        absent[522:543] = np.nan
        def recognize(frames, timestamps):
            finish_features(frames, timestamps)
            return dict(candidates=[dict(label='phở', score=.9)], timing={})
        with patch('ai_service.gesturesign_stream.HolisticDetector') as detector, patch('ai_service.gesturesign_stream.WordRecognizer') as model:
            detector.return_value.detect.side_effect = [visible] * 3 + [absent] * 5
            model.return_value.recognize.side_effect = recognize
            stream = WordStream('unused')
            for index in range(8):
                result = stream.process(dict(timestamp_ms=index * 125, sequence=index), visible)
                if index < 7:
                    self.assertEqual(result['events'], [])
            self.assertEqual(result['confirmed'], 'phở')
            self.assertEqual(len(result['events']), 1)

    def test_eight_fps_video_jitter_does_not_get_sampled_twice(self):
        from ai_service.gesturesign_stream import WordStream
        absent = np.full((543, 3), np.nan, np.float32)
        with patch('ai_service.gesturesign_stream.HolisticDetector') as detector, patch('ai_service.gesturesign_stream.WordRecognizer'):
            detector.return_value.detect.return_value = absent
            stream = WordStream('unused')
            results = [stream.process(dict(timestamp_ms=stamp, sequence=index), None)
                       for index, stamp in enumerate([0, 160, 280, 400, 520, 640, 760, 880, 1000])]
            self.assertEqual([result['status'] for result in results], ['idle'] * 9)

    def test_ten_fps_source_keeps_eight_fps_sampling_grid(self):
        from ai_service.gesturesign_stream import WordStream
        absent = np.full((543, 3), np.nan, np.float32)
        with patch('ai_service.gesturesign_stream.HolisticDetector') as detector, patch('ai_service.gesturesign_stream.WordRecognizer'):
            detector.return_value.detect.return_value = absent
            stream = WordStream('unused')
            results = [stream.process(dict(timestamp_ms=stamp, sequence=index), None)
                       for index, stamp in enumerate(range(0, 1001, 100))]
            self.assertEqual([result['timestamp_ms'] for result in results if result['status'] != 'sampling'],
                             [0, 200, 300, 400, 500, 700, 800, 900, 1000])

    def test_empty_camera_tail_does_not_change_measured_sign_window(self):
        from ai_service.gesturesign_stream import WordStream
        visible = np.zeros((543, 3), np.float32)
        empty = np.full((543, 3), np.nan, np.float32)
        measured = []
        def recognize(frames, timestamps):
            measured.extend([list(frames), list(timestamps)])
            return dict(candidates=[dict(label='phở', score=.9)], timing={})
        with patch('ai_service.gesturesign_stream.HolisticDetector') as detector, patch('ai_service.gesturesign_stream.WordRecognizer') as model:
            detector.return_value.detect.side_effect = [visible] * 24 + [empty]
            model.return_value.recognize.side_effect = recognize
            stream = WordStream('unused')
            for index in range(25):
                result = stream.process(dict(timestamp_ms=index * 125, sequence=index), None)
            measured_frames, measured_times = measured
            self.assertEqual(len(measured_frames), 24)
            self.assertEqual(measured_times[-1], 2875)
            self.assertEqual(result['confirmed'], 'phở')

    def test_session_limit_refuses_second_client_before_starting_detector(self):
        from types import SimpleNamespace
        from fastapi.testclient import TestClient
        from starlette.websockets import WebSocketDisconnect
        from ai_service.server import app
        session = SimpleNamespace(worker=SimpleNamespace(on_update=None), close=lambda: None)
        with patch.dict('os.environ', {'AI_MAX_SESSIONS': '1', 'AI_SERVICE_TOKEN': ''}), patch('ai_service.engine.Engine') as engine, patch('ai_service.model_selection.resolve_selection', return_value={'model_dir': 'unused'}):
            engine.return_value.info.return_value = {'ready': True}
            engine.return_value.session.return_value = session
            with TestClient(app) as client:
                with client.websocket_connect('/v1/stream') as first:
                    first.send_json({'mode': 'words'})
                    self.assertEqual(first.receive_json()['type'], 'ready')
                    with client.websocket_connect('/v1/stream') as second:
                        second.send_json({'mode': 'words'})
                        with self.assertRaises(WebSocketDisconnect) as error:
                            second.receive_json()
                        self.assertEqual(error.exception.code, 1013)
                    engine.return_value.session.assert_called_once()


if __name__ == '__main__':
    unittest.main()
