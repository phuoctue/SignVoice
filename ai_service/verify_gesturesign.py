"""Read-only public-clip gates; never imports toolkit server or its private store."""
import argparse
import importlib.util
import json
from pathlib import Path
import sys
import time

import cv2
import numpy as np
import onnxruntime as ort

from .gesturesign_word import HolisticDetector, WordRecognizer, normalize_label


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--toolkit', type=Path, required=True)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--fps', type=int, default=8, choices=[8, 10])
    args = parser.parse_args()
    toolkit = args.toolkit.resolve()
    # Only use the public sample list, never recordings/own_feats/server startup.
    clips = json.loads((toolkit / 'tools/bench_live_results.json').read_text(encoding='utf-8'))
    public = (toolkit / 'samples_small').resolve()
    assert len(clips) == 36
    import mediapipe as mp
    started = time.perf_counter()
    cpu_start = time.process_time()
    cv2.setNumThreads(1)
    recognizer = WordRecognizer(Path(__file__).parent / 'models/gesturesign_208')
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    reference_encoder = ort.InferenceSession(str(toolkit / 'models/encoder.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
    # Independent source_runtime.input uses upstream features, loaded by file.
    spec = importlib.util.spec_from_file_location('reference_runtime', args.source / 'source_runtime.py')
    reference = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(reference)
    upstream_features = args.source / 'GestureSign/pipeline/src/gesturesign'
    # Load originals in a separate package name so the local vendor cannot mask them.
    original_package = 'reference_gesturesign'
    spec = importlib.util.spec_from_file_location(original_package, upstream_features / '__init__.py', submodule_search_locations=[str(upstream_features)])
    original = importlib.util.module_from_spec(spec)
    sys.modules[original_package] = original
    spec.loader.exec_module(original)
    original_modules = {}
    for name in ['landmarks', 'types', 'resample']:
        spec = importlib.util.spec_from_file_location(original_package + '.' + name, upstream_features / (name + '.py'))
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        original_modules[name] = module
    # features.py has absolute upstream imports; temporarily bind those modules.
    saved = {name: sys.modules.get(name) for name in ['gesturesign', 'gesturesign.landmarks', 'gesturesign.types']}
    try:
        original.landmarks = original_modules['landmarks']
        sys.modules['gesturesign'] = original
        sys.modules['gesturesign.landmarks'] = original_modules['landmarks']
        sys.modules['gesturesign.types'] = original_modules['types']
        spec = importlib.util.spec_from_file_location(original_package + '.features', upstream_features / 'features.py')
        original_features = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = original_features
        spec.loader.exec_module(original_features)
    finally:
        for name, module in saved.items():
            if module is not None:
                sys.modules[name] = module
            else:
                sys.modules.pop(name, None)
    source_encoder = reference.SourceEncoder.__new__(reference.SourceEncoder)
    source_encoder.features = original_features
    source_encoder.resample = original_modules['resample']
    rows = []
    holistic_ms = []
    detector = HolisticDetector()
    for clip in clips:
        path = Path(clip['video']).resolve()
        assert path.is_relative_to(public), 'Refusing non-public video'
        detector.model.reset()
        capture = cv2.VideoCapture(str(path))
        rate = capture.get(cv2.CAP_PROP_FPS)
        assert rate > 0, 'Cannot read sample FPS'
        frames, stamps = [], []
        index, due = 0, 0.
        try:
            while True:
                ok, image = capture.read()
                if not ok:
                    break
                stamp = index * 1000 / rate
                index += 1
                if stamp + .001 < due:
                    continue
                due += 1000 / args.fps
                factor = min(1., 640 / max(image.shape[:2]))
                if factor < 1:
                    image = cv2.resize(image, (round(image.shape[1] * factor), round(image.shape[0] * factor)))
                ok, jpeg = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 92])
                assert ok
                image = cv2.imdecode(jpeg, cv2.IMREAD_COLOR)
                before = time.perf_counter()
                frames.append(detector.detect(image))
                holistic_ms.append(1000 * (time.perf_counter() - before))
                stamps.append(stamp)
        finally:
            capture.release()
        row = dict(word=normalize_label(clip['word']), frames=len(frames))
        try:
            result = recognizer.recognize(frames, stamps)
            fps = (len(stamps) - 1) / max(1e-3, (stamps[-1] - stamps[0]) / 1000.)
            expected = source_encoder.input(frames, fps)
            difference = float(np.max(np.abs(expected - result['features'])))
            embedding = reference_encoder.run(None, {'frames': expected[None]})[0][0]
            cosine = float(embedding @ result['embedding'] / (np.linalg.norm(embedding) * np.linalg.norm(result['embedding'])))
            row.update(top=result['candidates'], feature_max_abs=difference, embedding_cosine=cosine, timing=result['timing'])
        except ValueError as exc:
            row.update(top=[], error=str(exc))
        rows.append(row)
        print(json.dumps(row, ensure_ascii=False), flush=True)
        args.output.write_text(json.dumps(dict(rows=rows), ensure_ascii=False, indent=2), encoding='utf-8')
    detector.close()
    elapsed = time.perf_counter() - started
    top1 = sum(bool(r['top']) and r['top'][0]['label'] == r['word'] for r in rows)
    top3 = sum(any(c['label'] == r['word'] for c in r['top']) for r in rows)
    compared = [r for r in rows if 'embedding_cosine' in r]
    summary = dict(fps=args.fps, n=len(rows), top1=top1, top3=top3,
        features_exact=sum(r['feature_max_abs'] == 0 for r in compared),
        embedding_cosine_min=min(r['embedding_cosine'] for r in compared),
        gate_a=len(compared) >= 10 and all(r['feature_max_abs'] == 0 and r['embedding_cosine'] >= .99 for r in compared),
        gate_b=top1 >= 29 and top3 >= 33,
        holistic_mean_ms=float(np.mean(holistic_ms)), holistic_p95_ms=float(np.percentile(holistic_ms, 95)),
        features_mean_ms=float(np.mean([r['timing']['features_ms'] for r in compared])),
        onnx_mean_ms=float(np.mean([r['timing']['onnx_ms'] for r in compared])),
        elapsed_seconds=elapsed, cpu_seconds=time.process_time() - cpu_start,
        versions=dict(python=sys.version, mediapipe=mp.__version__, numpy=np.__version__, onnxruntime=ort.__version__, opencv=cv2.__version__))
    print(json.dumps(summary, ensure_ascii=False), flush=True)
    args.output.write_text(json.dumps(dict(summary=summary, rows=rows), ensure_ascii=False, indent=2), encoding='utf-8')
    return 0 if summary['gate_a'] and summary['gate_b'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
