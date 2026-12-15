"""Offline repair regression: run with the existing AI venv and python -I."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import sys
from unittest.mock import patch

import cv2
import numpy as np

spec = importlib.util.spec_from_file_location('prepare', Path(__file__).with_name('prepare-sign-library.py'))
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class MissingFramesTest(unittest.TestCase):
    def test_recipe_preserves_existing_assets_and_reruns_without_writes(self):
        with tempfile.TemporaryDirectory(prefix='signvoice-posters-test-') as folder:
            root = Path(folder)
            video = root / ('a' * 64 + '.mp4')
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*'mp4v'), 10, (800, 400))
            self.assertTrue(writer.isOpened())
            for i in range(20):
                writer.write(np.full((400, 800, 3), i * 10, dtype=np.uint8))
            writer.release()
            original = video.read_bytes()
            _, frames = prepare.clarity(video)
            with patch.object(prepare.requests, 'get', side_effect=AssertionError('Network forbidden')):
                result = prepare.repair_missing_frames(root)
                self.assertEqual((result['frameless_before'], result['frameless_after'], result['frames_written']), (1, 0, 5))
                for i, frame in enumerate(frames, 1):
                    expected = cv2.resize(frame, None, fx=.8, fy=.8)
                    ok, payload = cv2.imencode('.jpg', expected, [cv2.IMWRITE_JPEG_QUALITY, 88])
                    self.assertTrue(ok)
                    self.assertEqual((root / f'{video.stem}-{i}.jpg').read_bytes(), payload.tobytes())
                preserved = root / f'{video.stem}-1.jpg'
                preserved.write_bytes(b'existing asset')
                (root / f'{video.stem}-5.jpg').unlink()
                self.assertEqual(prepare.repair_missing_frames(root)['frames_written'], 1)
                self.assertEqual(preserved.read_bytes(), b'existing asset')
                self.assertEqual(prepare.repair_missing_frames(root)['bytes_written'], 0)
                with patch.object(sys, 'argv', ['prepare', '--only-missing', '--media', str(root)]), patch('builtins.print'):
                    prepare.main()
            self.assertEqual(video.read_bytes(), original)

    def test_decode_failure_does_not_create_posters(self):
        with tempfile.TemporaryDirectory(prefix='signvoice-posters-test-') as folder:
            root = Path(folder)
            (root / ('b' * 64 + '.mp4')).write_bytes(b'invalid video')
            with self.assertRaises(ValueError):
                prepare.repair_missing_frames(root)
            self.assertEqual(list(root.glob('*.jpg')), [])

    def test_existing_low_resolution_clip_keeps_import_admission_limits(self):
        with tempfile.TemporaryDirectory(prefix='signvoice-posters-test-') as folder:
            root = Path(folder)
            video = root / ('c' * 64 + '.mp4')
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*'mp4v'), 10, (160, 90))
            self.assertTrue(writer.isOpened())
            for _ in range(10):
                writer.write(np.full((90, 160, 3), 100, dtype=np.uint8))
            writer.release()
            with self.assertRaisesRegex(ValueError, 'Unsupported'):
                prepare.clarity(video)
            self.assertEqual(prepare.repair_missing_frames(root)['frames_written'], 5)
            self.assertEqual(cv2.imread(str(root / f'{video.stem}-1.jpg')).shape[:2], (90, 160))

    def test_existing_long_clip_keeps_import_duration_limit(self):
        with tempfile.TemporaryDirectory(prefix='signvoice-posters-test-') as folder:
            root = Path(folder)
            video = root / ('d' * 64 + '.mp4')
            writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*'mp4v'), 10, (320, 180))
            self.assertTrue(writer.isOpened())
            for _ in range(210):
                writer.write(np.full((180, 320, 3), 100, dtype=np.uint8))
            writer.release()
            with self.assertRaisesRegex(ValueError, 'Unsupported'):
                prepare.clarity(video)
            self.assertEqual(prepare.repair_missing_frames(root)['frames_written'], 5)


if __name__ == '__main__':
    unittest.main()
