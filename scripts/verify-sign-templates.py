"""Golden 30-clip detector/normalizer/quantization and Python↔JS verification.

prepare writes a 30-entry input snapshot outside Git; verify checks a real run.
The prototype is loaded explicitly, never added to sys.path (use python -I).
"""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import sys

import numpy as np


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('prepare', 'verify'))
    parser.add_argument('--prototype', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not sys.flags.isolated:
        parser.error('Use python -I')
    pipeline = load('templates', Path(__file__).with_name('extract-sign-templates.py'))
    rows = pipeline.canonical_rows(json.loads((args.prototype / 'selection.json').read_text(encoding='utf8'))[:30])
    args.output.mkdir(parents=True, exist_ok=True)
    if args.command == 'prepare':
        pipeline.atomic_json(args.output / 'input.json', rows)
        print(json.dumps(dict(prepared=len(rows), input=str(args.output / 'input.json'))))
        return
    prototype = load('probe', args.prototype / 'probe.py')
    manifest = json.loads((args.output / 'manifest.json').read_text(encoding='utf8'))
    assert len(manifest['entries']) == 30
    assert len(manifest['media']) == 30
    assert manifest['extractor']['scriptSha256'] == pipeline.sha256(Path(__file__).with_name('extract-sign-templates.py'))
    references, templates, max_feature, max_raw, max_quantization = [], [], 0., 0., 0.
    coverage = []
    for row in rows:
        record = manifest['media'][row['mediaId']]
        assert record['status'] == 'NEEDS_REVIEW', record
        assert record['processed'] and 'MANUAL_QC_REQUIRED' in record['reasons']
        template = json.loads((args.output / record['templateFile']).read_text(encoding='utf8'))
        assert pipeline.sha256(args.output / record['templateFile']) == record['templateSha256']
        assert pipeline.sha256(args.output / record['rawFile']) == record['rawSha256']
        assert template['version'] == 1 and template['frames'] == 32 and template['dimensions'] == 134
        assert template['extractor']['fingerprint'] == manifest['extractor']['fingerprint']
        with np.load(args.prototype / 'landmarks' / (row['entryId'] + '.npz'), allow_pickle=False) as old, \
             np.load(args.output / record['rawFile'], allow_pickle=False) as new:
            assert str(json.loads(str(old['stats']))['source_sha256']) == record['sourceVideoSha256']
            for key in ('hands', 'pose', 'timestamps', 'aspect'):
                assert old[key].shape == new[key].shape
                assert np.array_equal(np.isfinite(old[key]), np.isfinite(new[key]))
                valid = np.isfinite(old[key])
                delta = float(np.max(np.abs(old[key][valid] - new[key][valid]))) if valid.any() else 0.
                max_raw = max(max_raw, delta)
                assert delta <= 1e-5, (row['entryId'], key, delta)
            f = prototype.features(old['hands'], old['pose'], float(old['aspect']))
            result = pipeline.normalize(new['hands'], new['pose'], float(new['aspect']), new['timestamps'])
        mask = result['mask']
        max_feature = max(max_feature, float(np.max(np.abs(result['features'][mask] - f[mask]))))
        assert max_feature <= 1e-5, (row['entryId'], max_feature)
        decoded = pipeline.unpack_features(template['features'], template['mask'])
        assert np.array_equal(np.isfinite(decoded), mask)
        assert template['quality']['quantizationClippedValues'] == 0
        quantization = float(np.max(np.abs(decoded[mask] - result['features'][mask])))
        max_quantization = max(max_quantization, quantization)
        assert quantization <= .000501
        references.append(f)
        templates.append(dict(path=record['templateFile'], validCount=int(mask.sum()),
                              decoded=[None if not np.isfinite(x) else float(x) for x in decoded.reshape(-1)]))
        coverage.append(dict(entryId=row['entryId'], valid=float(mask.mean())))
    references = np.array(references)
    distances = prototype.dtw_many(references[0], references)
    fixture = dict(frames=32, dimensions=134, references=references.tolist(),
                   distances=distances.tolist(), templates=templates)
    fixture_path = args.output / 'golden-fixture.json'
    pipeline.atomic_json(fixture_path, fixture)
    checker = Path(__file__).with_name('verify-sign-template-parity.mjs')
    subprocess.run(['node', str(checker), str(fixture_path.resolve()), str((args.prototype / 'matcher.mjs').resolve())], check=True)
    result = dict(status='PASS', videos=30, extractorFingerprint=manifest['extractor']['fingerprint'],
        detectorMaxAbsoluteDifference=max_raw,
        normalizationMaxAbsoluteDifference=max_feature, quantizationMaxAbsoluteError=max_quantization,
        jsReport='golden-js-report.json', maskCoverage=coverage,
        limitation='Golden same-clip regression only; no independent signer or semantic QC validation')
    pipeline.atomic_json(args.output / 'golden-report.json', result)
    print(json.dumps({key: value for key, value in result.items() if key != 'maskCoverage'}))


if __name__ == '__main__':
    main()
