"""Run with the existing AI venv: python -I scripts/test_extract_sign_templates.py."""
import base64
import gzip
import importlib.util
from pathlib import Path
import tempfile
from unittest.mock import patch
import unittest

import numpy as np

SCRIPT = Path(__file__).with_name('extract-sign-templates.py')


def load():
    spec = importlib.util.spec_from_file_location('templates', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def landmarks(n=12):
    rng = np.random.default_rng(20261130)
    hands = rng.uniform(.25, .65, (n, 2, 21, 3)).astype(np.float32)
    pose = np.full((n, 33, 4), .5, np.float32)
    pose[:, 11, :2] = [.3, .3]
    pose[:, 12, :2] = [.7, .3]
    pose[:, :, 3] = 1
    return hands, pose


class TemplateTests(unittest.TestCase):
    def test_hand_confidence_cli_and_fingerprint_isolation(self):
        m = load()
        default = m.parse_args([])
        retry = m.parse_args(['--hand-confidence', '0.2'])
        self.assertEqual(default.hand_confidence, .5)
        self.assertEqual(retry.hand_confidence, .2)
        for value in ['-0.1', '1.1', 'nan', 'inf']:
            with self.subTest(value=value), patch('sys.stderr'), self.assertRaises(SystemExit):
                m.parse_args(['--hand-confidence', value])
        with patch.object(m, 'sha256', side_effect=lambda p: m.MODEL_HASHES[0] if p == m.HAND else m.MODEL_HASHES[1]), patch('importlib.metadata.version', return_value='0.10.32'):
            baseline, lowered = m.extractor_info(default), m.extractor_info(retry)
        self.assertEqual(baseline['handConfidence'], .5)
        self.assertEqual(lowered['handConfidence'], .2)
        self.assertNotEqual(baseline['fingerprint'], lowered['fingerprint'])
        record = dict(status='FAILED', processed=True, sourceVideoSha256='s', extractorFingerprint=baseline['fingerprint'])
        self.assertFalse(m.cache_valid(record, 's', lowered['fingerprint'], Path('.'), False))

    def test_media_id_subset_keeps_aliases_and_rejects_unknown_ids(self):
        m = load()
        rows = m.canonical_rows([dict(entryId=str(i), word='word', mediaId=key * 64)
                                 for i, key in enumerate(['a', 'b', 'a'])])
        self.assertEqual(m.select_media(rows, ['a' * 64]), [rows[0], rows[2]])
        self.assertEqual(m.select_media(rows, None), rows)
        for ids in [['../outside'], ['c' * 64], []]:
            with self.assertRaises(ValueError):
                m.select_media(rows, ids)

    def test_script_exists(self):
        self.assertTrue(SCRIPT.is_file(), 'The requested extraction pipeline is missing')

    def test_missing_coordinates_are_absent_from_payload(self):
        m = load()
        h, p = landmarks()
        h[:, 1] = np.nan
        result = m.normalize(h, p, 1., np.arange(12) * 125)
        self.assertFalse(result['mask'][:, 63:126].any())
        packed = m.pack_features(result['features'], result['mask'])
        values = np.frombuffer(gzip.decompress(base64.b64decode(packed['data'])), '<i2')
        self.assertEqual(len(values), result['mask'].sum())
        decoded = m.unpack_features(packed, m.pack_mask(result['mask']))
        self.assertTrue(np.isnan(decoded[:, 63:126]).all())
        self.assertLessEqual(np.max(np.abs(decoded[result['mask']] - result['features'][result['mask']])), .000501)

    def test_short_gaps_are_explicit_and_long_gaps_remain_missing(self):
        m = load()
        h, p = landmarks(20)
        h[3, 0] = np.nan
        h[9:15, 0] = np.nan
        result = m.normalize(h, p, 1., np.arange(20) * 125)
        self.assertTrue((result['mask'] & ~result['observedMask']).any())
        self.assertFalse(result['mask'][17:22, :63].any())
        self.assertTrue(result['mask'][:, 63:126].all())

    def test_bad_pose_and_no_hands_are_rejected(self):
        m = load()
        h, p = landmarks()
        with self.assertRaisesRegex(ValueError, 'NO_USABLE_HANDS'):
            m.normalize(np.full_like(h, np.nan), p, 1., np.arange(12))
        p[:, 11:13, 3] = 0
        with self.assertRaisesRegex(ValueError, 'NO_USABLE_POSE'):
            m.normalize(h, p, 1., np.arange(12))

    def test_aspect_translation_scale_and_complete_spike_parity(self):
        m = load()
        h, p = landmarks()
        f = m.normalize(h, p, 1.5, np.arange(12))
        self.assertTrue(f['mask'].all())
        hh, pp = h * .7, p.copy()
        hh[:, :, :, :2] += [.1, .2]
        pp[:, :, :3] *= .7
        pp[:, :, :2] += [.1, .2]
        transformed = m.normalize(hh, pp, 1.5, np.arange(12))
        np.testing.assert_allclose(f['features'], transformed['features'], atol=1e-5)
        # Independent formula for the spike's fully observed 134 dimensions.
        h[:, :, :, [0, 2]] *= 1.5
        p[:, :, 0] *= 1.5
        anchor = (p[:, 11, :2] + p[:, 12, :2]) / 2
        width = np.linalg.norm(p[:, 11, :2] - p[:, 12, :2], axis=1)
        shape = h - h[:, :, 0:1]
        shape /= np.maximum(np.linalg.norm(shape[:, :, 9], axis=-1)[:, :, None, None], .015)
        original = np.concatenate([shape.reshape(12, -1) * .15,
            ((h[:, :, 0, :2] - anchor[:, None]) / width[:, None, None]).reshape(12, -1) * .65,
            (p[:, 0, :2] - anchor) / width[:, None] * .2, np.full((12, 2), .4)], axis=1)
        grid = np.linspace(0, 11, 32)
        expected = np.array([np.interp(grid, np.arange(12), original[:, d]) for d in range(134)]).T
        np.testing.assert_allclose(f['features'], expected, atol=1e-6)

    def test_resume_checks_source_config_and_artifact_hashes(self):
        m = load()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = root / ('a' * 64 + '.json')
            raw = root / 'raw.npz'
            template.write_text('{}', encoding='utf8')
            raw.write_bytes(b'raw')
            record = dict(status='NEEDS_REVIEW', processed=True, sourceVideoSha256='s',
                extractorFingerprint='e', templateFile=template.name, templateSha256=m.sha256(template),
                rawFile=raw.name, rawSha256=m.sha256(raw))
            self.assertTrue(m.cache_valid(record, 's', 'e', root, False))
            self.assertFalse(m.cache_valid(record, 'changed', 'e', root, False))
            self.assertFalse(m.cache_valid(record, 's', 'new-extractor', root, False))
            template.write_text('{"changed":true}', encoding='utf8')
            self.assertFalse(m.cache_valid(record, 's', 'e', root, False))

    def test_invalid_media_paths_and_duplicate_ids_are_rejected(self):
        m = load()
        for value in ['../a.mp4', 'A' * 64, '/outside.mp4', 'a' * 63]:
            with self.assertRaises(ValueError):
                m.canonical_rows([dict(entryId='id', word='word', mediaId=value)])
        valid = dict(entryId='id', word='word', mediaId='a' * 64, categoryName='topic', source='QIPEDC')
        self.assertEqual(m.canonical_rows([valid])[0]['source'], 'QIPEDC')
        with self.assertRaisesRegex(ValueError, 'DUPLICATE_ENTRY_ID'):
            m.canonical_rows([valid, valid])

    def test_source_provenance_and_shared_media_remain_separate_entries(self):
        m = load()
        rows = m.canonical_rows([dict(id=str(i), word=word, video='a' * 64 + '.mp4', notes=notes)
            for i, (word, notes) in enumerate([('chào', 'Dataset.tgz'), ('xin chào', 'VieSign-10K'),
                                              ('từ khác', 'Unknown source')])])
        self.assertEqual(len(rows), 3)
        self.assertEqual(len({r['mediaId'] for r in rows}), 1)
        self.assertEqual([r['source'] for r in rows], ['QIPEDC', 'VieSign', 'OTHER_OR_UNKNOWN'])

    def test_unchanged_failures_retry_only_when_requested(self):
        m = load()
        record = dict(status='FAILED', processed=True, sourceVideoSha256='s', extractorFingerprint='e')
        self.assertTrue(m.cache_valid(record, 's', 'e', Path('.'), False))
        self.assertFalse(m.cache_valid(record, 's', 'e', Path('.'), True))
        self.assertFalse(m.cache_valid(record, 'new', 'e', Path('.'), False))

    def test_corrupt_video_is_recorded_as_failure(self):
        m = load()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / ('a' * 64 + '.mp4')).write_bytes(b'not a video')
            record = m.extract_job(dict(mediaId='a' * 64, mediaRoot=str(root), output=str(root / 'out'),
                extractor=dict(fingerprint='test'), handModel='unused', poseModel='unused'))
            self.assertEqual(record['status'], 'FAILED')
            self.assertIn('INVALID_VIDEO', record['reasons'])


if __name__ == '__main__':
    unittest.main()
