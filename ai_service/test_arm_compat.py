"""Limit ARM compatibility exceptions to the certified versions and model."""
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock,patch

from ai_service.gesturesign_word import HolisticDetector
from ai_service.model_runtime import validate_runtime


class ArmCompatibilityTests(unittest.TestCase):
    def test_engine_reports_the_arm_detector_version(self):
        from ai_service.engine import Engine
        engine=Engine.__new__(Engine)
        engine.base=SimpleNamespace(word_head=SimpleNamespace(names=['legacy'],config={},policy={}),
            config={'sha256':{'hand_landmarker.task':'hand','word_temporal.keras':'word'}})
        engine.gesturesign=True
        engine.ensemble=None
        engine.compute_threads=1
        engine.manifest_sha256=engine.runtime_sha256=engine.adapter_sha256='fixture'
        with patch('platform.system',return_value='Linux'),patch('platform.machine',return_value='aarch64'):
            self.assertEqual(engine.info()['word_detector'],'mediapipe_legacy_holistic_0.10.18')
        with patch('platform.system',return_value='Linux'),patch('platform.machine',return_value='x86_64'):
            self.assertEqual(engine.info()['word_detector'],'mediapipe_legacy_holistic_0.10.21')

    def test_holistic_version_and_config_are_platform_specific(self):
        factory=Mock()
        module=SimpleNamespace(__version__='0.10.18',solutions=SimpleNamespace(
            holistic=SimpleNamespace(Holistic=factory)))
        with patch.dict(sys.modules,{'mediapipe':module}),patch('platform.system',return_value='Linux'),patch('platform.machine',return_value='aarch64'):
            HolisticDetector()
            factory.assert_called_once_with(static_image_mode=False,model_complexity=1,
                smooth_landmarks=True,enable_segmentation=False,refine_face_landmarks=False,
                min_detection_confidence=.5,min_tracking_confidence=.5)
            module.__version__='1.0.0'
            with self.assertRaises(RuntimeError):HolisticDetector()
            module.__version__='0.10.18'
            with patch('platform.machine',return_value='x86_64'):
                with self.assertRaises(RuntimeError):HolisticDetector()

    def test_tasks_exception_rejects_an_unrecognized_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory,'recognizer_config.json').write_text('{}')
            with patch('platform.system',return_value='Linux'),patch('platform.machine',return_value='aarch64'),patch('importlib.metadata.version',return_value='1.0.0'):
                with self.assertRaises(RuntimeError):
                    validate_runtime({'versions':{'mediapipe':'0.10.32'}},directory)

    @unittest.skipUnless((Path(__file__).parent/'models/runtime_181_camera640/recognizer_config.json').is_file(),'Requires verified model installed in image')
    def test_tasks_exception_is_limited_to_the_pinned_bundle_on_arm(self):
        folder=Path(__file__).parent/'models/runtime_181_camera640'
        config=json.loads((folder/'recognizer_config.json').read_text())
        def version(package):
            return '1.0.0' if package=='mediapipe' else config['versions'][package]
        with patch('platform.system',return_value='Linux'),patch('platform.machine',return_value='aarch64'),patch('importlib.metadata.version',side_effect=version):
            validate_runtime(config,folder)
            with patch('platform.machine',return_value='x86_64'):
                with self.assertRaises(RuntimeError):validate_runtime(config,folder)
