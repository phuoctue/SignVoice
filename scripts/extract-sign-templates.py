"""Offline reference extraction. Use the installed AI venv with python -I.

No credentials, media mutations, network media downloads or database access.
See README-sign-templates.md for the versioned wire format and resume command.
"""
import argparse
import base64
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from contextlib import contextmanager
from datetime import datetime, timezone
import gzip
import hashlib
import json
import math
import multiprocessing
import os
from pathlib import Path
import re
import sys
import time
import urllib.parse
import urllib.request

# Apply before importing NumPy/OpenCV/MediaPipe, including in spawned workers.
for _key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS',
             'NUMEXPR_NUM_THREADS', 'TF_NUM_INTRAOP_THREADS', 'TF_NUM_INTEROP_THREADS'):
    os.environ[_key] = '1'
os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL', '2')
import numpy as np

VERSION = 1
FEATURE_SCHEMA = 'signvoice-hands-pose-134-v1'
EXTRACTOR_VERSION = 'signvoice-cpu-1.0.0'
FRAMES, DIMENSIONS, SCALE = 32, 134, 1000
BASE = Path(r'E:\WorkSpace\SignVoice')
MEDIA = BASE / 'SignVoice/.runtime/sign-library-media'
OUTPUT = BASE / 'SignVoice/.runtime/sign-templates'
HAND = Path(__file__).resolve().parents[1] / 'android/app/hand-model/assets/hand_landmarker.task'
POSE = BASE / 'camera-proto/pose_landmarker_lite.task'
MODEL_HASHES = ('fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
                '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a')


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf8')


def atomic_json(path, value):
    path = Path(path)
    temp = path.with_name(path.name + f'.{os.getpid()}.tmp')
    try:
        with temp.open('wb') as stream:
            stream.write(json_bytes(value))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def low_priority():
    if os.name == 'nt':
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.GetCurrentProcess.restype = ctypes.c_void_p
        kernel.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        if not kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x4000):  # BELOW_NORMAL
            raise OSError('CANNOT_LOWER_PROCESS_PRIORITY')
    else:
        os.nice(10)


@contextmanager
def output_lock(root):
    """OS lock releases on crash; the persistent lock file is harmless."""
    with (root / '.extract.lock').open('a+b') as stream:
        stream.seek(0)
        if not stream.read(1):
            stream.write(b'0')
            stream.flush()
        stream.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise RuntimeError('OUTPUT_ALREADY_LOCKED') from error
        try:
            yield
        finally:
            stream.seek(0)
            if os.name == 'nt':
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)


def canonical_rows(rows):
    if not isinstance(rows, list) or not rows:
        raise ValueError('INPUT_MUST_BE_NONEMPTY_ARRAY')
    output, ids = [], set()
    for row in rows:
        entry_id = row.get('entryId', row.get('id', row.get('_id')))
        word = row.get('word')
        media_id = row.get('mediaId')
        if media_id is None:
            name = row.get('video', row.get('videoUrl', ''))
            name = urllib.parse.urlsplit(name).path.rsplit('/', 1)[-1]
            media_id = name[:-4] if name.endswith('.mp4') else name
        if not isinstance(media_id, str) or not re.fullmatch('[0-9a-f]{64}', media_id):
            raise ValueError('INVALID_MEDIA_ID')
        if not isinstance(entry_id, str) or not entry_id or len(entry_id) > 128 or not isinstance(word, str) or not word.strip():
            raise ValueError('INVALID_ENTRY')
        if entry_id in ids:
            raise ValueError('DUPLICATE_ENTRY_ID')
        ids.add(entry_id)
        notes = row.get('sourceNotes', row.get('notes', '')) or ''
        source = row.get('source')
        if not source:
            # DICT_AUDIT.md identifies Dataset.tgz via 4362/4362 source hashes.
            source = ('VieSign' if 'viesign' in notes.casefold() else
                      'QIPEDC' if 'qipedc' in notes.casefold() or 'Dataset.tgz' in notes else 'OTHER_OR_UNKNOWN')
        category = row.get('categoryName', row.get('category', ''))
        if not category and isinstance(row.get('categoryId'), dict):
            category = row['categoryId'].get('name', '')
        output.append(dict(entryId=entry_id, word=word, categoryName=category,
            mediaId=media_id, source=source, sourceNotes=notes))
    return output


def select_media(rows, media_ids):
    if media_ids is None:
        return rows
    selected = set(media_ids)
    if not selected or any(not re.fullmatch('[0-9a-f]{64}', key) for key in selected):
        raise ValueError('INVALID_MEDIA_ID')
    if selected - {row['mediaId'] for row in rows}:
        raise ValueError('MEDIA_ID_NOT_IN_INPUT')
    return [row for row in rows if row['mediaId'] in selected]


def api_rows(url):
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ('http', 'https') or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError('INVALID_PUBLIC_API_URL')
    rows = []
    while True:
        query = urllib.parse.urlencode(dict(limit=100, skip=len(rows), sort='word_asc'))
        with urllib.request.urlopen(url.rstrip('/') + '?' + query, timeout=30) as response:
            payload = json.load(response)
        batch = payload['data']
        if isinstance(batch, dict):
            batch = batch.get('items', batch.get('entries', []))
        if not isinstance(batch, list):
            raise ValueError('INVALID_DICTIONARY_RESPONSE')
        rows.extend(batch)
        total = payload.get('pagination', {}).get('total')
        if len(rows) > 100000:
            raise ValueError('DICTIONARY_TOO_LARGE')
        if len(batch) < 100:
            if total is not None and len(rows) != total:
                raise ValueError('DICTIONARY_COUNT_CHANGED')
            return canonical_rows(rows)


def fill_short_gaps(values, valid):
    values = values.copy()
    for a, b in zip(np.flatnonzero(valid)[:-1], np.flatnonzero(valid)[1:]):
        if 1 < b - a <= 3:
            for t in range(a + 1, b):
                values[t] = values[a] + (values[b] - values[a]) * (t - a) / (b - a)
    return values


def normalize(hands, pose, aspect, timestamps):
    h, p = np.array(hands, np.float32, copy=True), np.array(pose, np.float32, copy=True)
    stamps = np.asarray(timestamps, dtype=np.float64)
    n = len(h)
    if h.shape != (n, 2, 21, 3) or p.shape != (n, 33, 4) or stamps.shape != (n,) or n < 2:
        raise ValueError('INVALID_LANDMARK_SHAPE')
    if not math.isfinite(aspect) or aspect <= 0 or not np.isfinite(stamps).all() or np.any(np.diff(stamps) <= 0):
        raise ValueError('INVALID_LANDMARK_TIMING')
    h[:, :, :, 0] *= aspect
    h[:, :, :, 2] *= aspect
    p[:, :, 0] *= aspect
    original_h = np.isfinite(h).all(axis=(2, 3))
    anchor = (p[:, 11, :2] + p[:, 12, :2]) / 2
    width = np.linalg.norm(p[:, 11, :2] - p[:, 12, :2], axis=1)
    good = np.isfinite(anchor).all(axis=1) & np.isfinite(width) & (width > .08) & (p[:, 11:13, 3] > .4).all(axis=1)
    if good.sum() < 3:
        raise ValueError('NO_USABLE_POSE')
    anchor[~good], width[~good] = np.nan, np.nan
    anchor = fill_short_gaps(anchor, good)
    width = fill_short_gaps(width, good)
    for slot in range(2):
        h[:, slot][~original_h[:, slot]] = np.nan
        h[:, slot] = fill_short_gaps(h[:, slot], original_h[:, slot])
    valid = np.isfinite(h).all(axis=(2, 3))
    active = np.flatnonzero(valid.any(axis=1))
    if len(active) < 6:
        raise ValueError('NO_USABLE_HANDS')
    shape = h - h[:, :, 0:1]
    palm = np.linalg.norm(shape[:, :, 9], axis=-1)
    shape /= np.maximum(palm[:, :, None, None], .015)
    wrist = (h[:, :, 0, :2] - anchor[:, None]) / width[:, None, None]
    nose = (p[:, 0, :2] - anchor) / width[:, None]
    nose[p[:, 0, 3] <= .4] = np.nan
    feat = np.concatenate([shape.reshape(n, -1) * .15, wrist.reshape(n, -1) * .65,
                           nose * .2, valid.astype(float) * .4], axis=1)
    observed = np.concatenate([np.repeat(original_h, 63, axis=1),
        np.repeat(original_h & good[:, None], 2, axis=1),
        np.repeat((good & (p[:, 0, 3] > .4))[:, None], 2, axis=1),
        np.ones((n, 2), dtype=bool)], axis=1) & np.isfinite(feat)
    first, last = int(active[0]), int(active[-1])
    grid = np.linspace(first, last, FRAMES)
    lo, hi = np.floor(grid).astype(int), np.ceil(grid).astype(int)
    fraction = (grid - lo)[:, None]
    mask = np.isfinite(feat[lo]) & np.isfinite(feat[hi])
    sampled = (feat[lo] * (1 - fraction) + feat[hi] * fraction).astype(np.float32)
    sampled[~mask] = np.nan
    return dict(features=sampled, mask=mask, observedMask=observed[lo] & observed[hi] & mask,
        timestampsMs=np.interp(grid, np.arange(n), stamps).round(3).tolist(),
        activeSpanMs=[float(stamps[first]), float(stamps[last])],
        activeIndices=[first, last])


def pack_mask(mask):
    bits = np.asarray(mask, dtype=bool).reshape(-1)
    return dict(encoding='base64-bitset-lsb0', count=int(bits.size),
                data=base64.b64encode(np.packbits(bits, bitorder='little')).decode('ascii'))


def pack_features(features, mask):
    values = np.asarray(features)[mask]
    if not np.isfinite(values).all():
        raise ValueError('NONFINITE_VALID_FEATURE')
    quantized = np.clip(np.rint(values * SCALE), -32768, 32767).astype('<i2')
    return dict(encoding='gzip-base64-int16-le', scale=SCALE, count=len(values),
                data=base64.b64encode(gzip.compress(quantized.tobytes(), mtime=0)).decode('ascii'))


def unpack_features(features, mask):
    bits = np.unpackbits(np.frombuffer(base64.b64decode(mask['data']), np.uint8), bitorder='little')[:mask['count']].astype(bool)
    values = np.frombuffer(gzip.decompress(base64.b64decode(features['data'])), '<i2') / features['scale']
    if len(bits) != FRAMES * DIMENSIONS or len(values) != bits.sum() or len(values) != features['count']:
        raise ValueError('INVALID_PACKED_SHAPE')
    result = np.full(FRAMES * DIMENSIONS, np.nan)
    result[bits] = values
    return result.reshape(FRAMES, DIMENSIONS)


def quality_report(h, p, normalized, decoded_complete, aspect):
    hands = np.isfinite(h).all(axis=(2, 3))
    width = np.linalg.norm((p[:, 11, :2] - p[:, 12, :2]) * [aspect, 1], axis=1)
    good = (p[:, 11:13, 3] > .4).all(axis=1) & np.isfinite(width) & (width > .08)
    first, last = normalized['activeIndices']
    flags = ['MANUAL_QC_REQUIRED', 'UNCALIBRATED_POLICY']
    hand_coverage, pose_coverage = float(hands.any(axis=1).mean()), float(good.mean())
    if hand_coverage < .6:
        flags.append('LOW_HAND_COVERAGE')
    if pose_coverage < .8:
        flags.append('LOW_POSE_COVERAGE')
    if np.any(~hands.any(axis=1)[first:last + 1]):
        flags.append('MISSING_ACTIVE_HAND_SAMPLES')
    if np.any(~good[first:last + 1]):
        flags.append('MISSING_ACTIVE_POSE_SAMPLES')
    xy = h[:, :, :, :2]
    if np.any(np.isfinite(xy) & ((xy <= .01) | (xy >= .99))):
        flags.append('HAND_NEAR_FRAME_EDGE')
    if not decoded_complete:
        flags.append('INCOMPLETE_VIDEO_DECODE')
    f, mask = normalized['features'], normalized['mask']
    rounded = np.rint(f[mask] * SCALE)
    clipped = int(np.sum((rounded < -32768) | (rounded > 32767)))
    if clipped:
        flags.append('FEATURE_INT16_SATURATION')
    return dict(handCoverage=hand_coverage, poseCoverage=pose_coverage,
        activeFrames=int(hands.any(axis=1).sum()), sampledFrames=len(h),
        validFeatureCoverage=float(mask.mean()), observedFeatureCoverage=float(normalized['observedMask'].mean()),
        quantizationClippedValues=clipped, qcFlags=flags)


def extract_job(job):
    """One fresh pair of trackers per clip; no state can leak between videos."""
    import cv2
    cv2.setNumThreads(1)
    media_id, root = job['mediaId'], Path(job['output'])
    path = Path(job['mediaRoot']) / (media_id + '.mp4')
    started = time.perf_counter()
    record = dict(mediaId=media_id, processed=True, status='FAILED', reasons=[],
        sourceVideoSha256=None, extractorFingerprint=job['extractor']['fingerprint'], updatedAt=now())
    cap = None
    try:
        if not path.is_file():
            raise ValueError('SOURCE_MISSING')
        if not path.resolve().is_relative_to(Path(job['mediaRoot']).resolve()):
            raise ValueError('SOURCE_OUTSIDE_MEDIA_ROOT')
        if not 0 < path.stat().st_size <= 512 * 1024 * 1024:
            raise ValueError('INVALID_VIDEO_SIZE')
        record['sourceVideoSha256'] = sha256(path)
        cap = cv2.VideoCapture(str(path))
        fps, count = cap.get(cv2.CAP_PROP_FPS), cap.get(cv2.CAP_PROP_FRAME_COUNT)
        if not math.isfinite(fps) or not math.isfinite(count) or not 1 <= fps <= 240 or count < 2 or not .1 <= count / fps <= 60:
            raise ValueError('INVALID_VIDEO')
        count = int(count)
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions
        from mediapipe.tasks.python.vision import (HandLandmarker, HandLandmarkerOptions,
            PoseLandmarker, PoseLandmarkerOptions, RunningMode)
        sample_ids = np.unique(np.linspace(0, count - 1, min(80, max(2, int(count / fps * 8)))).round().astype(int))
        desired = set(sample_ids.tolist())
        hands, poses, stamps, frame_ids = [], [], [], []
        aspect = None
        with HandLandmarker.create_from_options(HandLandmarkerOptions(
                base_options=BaseOptions(model_asset_path=job['handModel'], delegate=BaseOptions.Delegate.CPU),
                running_mode=RunningMode.VIDEO, num_hands=2,
                min_hand_detection_confidence=job['extractor']['handConfidence'],
                min_hand_presence_confidence=job['extractor']['handConfidence'],
                min_tracking_confidence=job['extractor']['handConfidence'])) as detector, PoseLandmarker.create_from_options(PoseLandmarkerOptions(
                base_options=BaseOptions(model_asset_path=job['poseModel'], delegate=BaseOptions.Delegate.CPU),
                running_mode=RunningMode.VIDEO, num_poses=1, output_segmentation_masks=False)) as body:
            for frame_id in range(count):
                if not cap.grab():
                    break
                if frame_id not in desired:
                    continue
                ok, frame = cap.retrieve()
                if not ok:
                    continue
                height, width = frame.shape[:2]
                current_aspect = width / height
                if aspect is not None and abs(current_aspect - aspect) > .001:
                    raise ValueError('VARIABLE_VIDEO_ASPECT')
                aspect = current_aspect
                if width > 640:
                    frame = cv2.resize(frame, (640, round(640 * height / width)))
                image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                stamp = round(frame_id / fps * 1000)
                pr, hr = body.detect_for_video(image, stamp), detector.detect_for_video(image, stamp)
                p, h = np.full((33, 4), np.nan, np.float32), np.full((2, 21, 3), np.nan, np.float32)
                if pr.pose_landmarks:
                    p[:] = [[q.x, q.y, q.z, q.visibility] for q in pr.pose_landmarks[0]]
                for index, points in enumerate(hr.hand_landmarks):
                    coords = np.array([[q.x, q.y, q.z] for q in points], np.float32)
                    if np.isfinite(p[15:17, :2]).all() and min(p[15:17, 3]) > .4:
                        slot = int(np.argmin(np.linalg.norm((p[15:17, :2] - coords[0, :2]) * [aspect, 1], axis=1)))
                    else:
                        slot = 0 if hr.handedness[index][0].category_name == 'Left' else 1
                    if not np.isfinite(h[slot]).any():
                        h[slot] = coords
                hands.append(h)
                poses.append(p)
                stamps.append(stamp)
                frame_ids.append(frame_id)
        if len(hands) < 2:
            raise ValueError('INSUFFICIENT_DECODED_FRAMES')
        if sha256(path) != record['sourceVideoSha256']:
            raise ValueError('SOURCE_CHANGED_DURING_EXTRACTION')
        h, p = np.array(hands), np.array(poses)
        normalized = normalize(h, p, aspect, stamps)
        quality = quality_report(h, p, normalized, len(h) == len(sample_ids), aspect)
        template = dict(version=VERSION, featureSchema=FEATURE_SCHEMA, mediaId=media_id,
            sourceVideoSha256=record['sourceVideoSha256'], frames=FRAMES, dimensions=DIMENSIONS,
            fps=(FRAMES - 1) * 1000 / (normalized['activeSpanMs'][1] - normalized['activeSpanMs'][0]),
            sourceFps=fps, sampling=dict(targetFps=8, maxFrames=80, sampledFrames=len(h)),
            timestampsMs=normalized['timestampsMs'], activeSpanMs=normalized['activeSpanMs'],
            features=pack_features(normalized['features'], normalized['mask']), mask=pack_mask(normalized['mask']),
            observedMask=pack_mask(normalized['observedMask']), quality=quality, extractor=job['extractor'],
            createdAt=now(), calibrated=False, allowMirror=False)
        root.mkdir(parents=True, exist_ok=True)
        raw_dir = root / 'raw'
        raw_dir.mkdir(exist_ok=True)
        raw_file = raw_dir / (media_id + '.npz')
        temp = raw_file.with_suffix('.tmp')
        with temp.open('wb') as stream:
            np.savez_compressed(stream, hands=h, pose=p, timestamps=np.array(stamps),
                frame_ids=np.array(frame_ids), aspect=aspect, hand_mask=np.isfinite(h).all(axis=-1),
                pose_mask=np.isfinite(p[:, :, :3]).all(axis=-1) & (p[:, :, 3] > .4))
        os.replace(temp, raw_file)
        target = root / (media_id + '.json')
        atomic_json(target, template)
        record.update(status='NEEDS_REVIEW', reasons=quality['qcFlags'], quality=quality,
            templateFile=target.name, templateSha256=sha256(target), rawFile=raw_file.relative_to(root).as_posix(),
            rawSha256=sha256(raw_file), activeSpanMs=template['activeSpanMs'])
    except Exception as error:
        # Do not print SDK exceptions, arbitrary source text, URLs or credential paths.
        reason = str(error) if isinstance(error, ValueError) and re.fullmatch('[A-Z_]+', str(error)) else 'EXTRACTOR_ERROR_' + type(error).__name__
        record.update(status='FAILED', reasons=[reason])
    finally:
        if cap is not None:
            cap.release()
    record.update(updatedAt=now(), wallSeconds=round(time.perf_counter() - started, 3))
    return record


def cache_valid(record, source_hash, fingerprint, root, retry_failed):
    if not record or not record.get('processed') or record.get('sourceVideoSha256') != source_hash or record.get('extractorFingerprint') != fingerprint:
        return False
    if record['status'] == 'FAILED':
        return not retry_failed
    try:
        for file_key, hash_key in [('templateFile', 'templateSha256'), ('rawFile', 'rawSha256')]:
            path = (root / record[file_key]).resolve()
            if not path.is_relative_to(root.resolve()) or sha256(path) != record[hash_key]:
                return False
        return True
    except (OSError, KeyError, ValueError):
        return False


def extractor_info(args):
    from importlib.metadata import version
    hashes = [sha256(args.hand_model), sha256(args.pose_model)]
    if tuple(hashes) != MODEL_HASHES:
        raise ValueError('MODEL_HASH_MISMATCH')
    if version('mediapipe') != '0.10.32':
        raise ValueError('MEDIAPIPE_VERSION_MISMATCH')
    info = dict(version=EXTRACTOR_VERSION, featureSchema=FEATURE_SCHEMA, scriptSha256=sha256(__file__),
        mediapipe=version('mediapipe'), numpy=np.__version__, opencv=version('opencv-contrib-python'),
        handModelSha256=hashes[0], poseModelSha256=hashes[1], delegate='CPU',
        handConfidence=args.hand_confidence,
        sampling=dict(targetFps=8, maxFrames=80, maxWidth=640),
        normalization=dict(frames=FRAMES, dimensions=DIMENSIONS, scale=SCALE, maxGapSamples=2))
    info['fingerprint'] = hashlib.sha256(json_bytes(info)).hexdigest()
    return info


def run(args):
    low_priority()
    root, media = args.output.resolve(), args.media_root.resolve()
    cwd = Path.cwd().resolve()
    if cwd.is_relative_to(media) or Path(__file__).resolve().is_relative_to(media) or root == media or root.is_relative_to(media):
        raise ValueError('DATA_DIRECTORY_EXECUTION_OR_OUTPUT_FORBIDDEN')
    root.mkdir(parents=True, exist_ok=True)
    with output_lock(root):
        if args.input:
            rows = canonical_rows(json.loads(args.input.read_text(encoding='utf-8-sig')))
        elif (root / 'input.json').exists() and not args.refresh_input:
            rows = canonical_rows(json.loads((root / 'input.json').read_text(encoding='utf8')))
        else:
            rows = api_rows(args.api_url)
        rows = select_media(rows, args.media_ids)
        if args.limit:
            rows = rows[:args.limit]
        info = extractor_info(args)
        snapshot_hash = hashlib.sha256(json_bytes(rows)).hexdigest()
        old = json.loads((root / 'manifest.json').read_text(encoding='utf8')) if (root / 'manifest.json').exists() else {}
        if old and old.get('inputSha256') != snapshot_hash and not args.refresh_input:
            raise ValueError('INPUT_CHANGED_USE_NEW_OUTPUT_OR_REFRESH_INPUT')
        atomic_json(root / 'input.json', rows)
        media_ids = list(dict.fromkeys(row['mediaId'] for row in rows))
        records = {key: old.get('media', {}).get(key, dict(mediaId=key, processed=False,
            status='NEEDS_REVIEW', reasons=['PENDING_EXTRACTION'])) for key in media_ids}
        manifest = dict(version=VERSION, featureSchema=FEATURE_SCHEMA, inputSha256=snapshot_hash,
            createdAt=old.get('createdAt', now()), updatedAt=now(), extractor=info,
            totalEntries=len(rows), totalMedia=len(media_ids), entries=[], media=records)
        start, completed, skipped, failed = time.perf_counter(), 0, 0, 0
        def checkpoint(state, active=0):
            manifest['updatedAt'] = now()
            manifest['entries'] = [dict(row, **{key: records[row['mediaId']].get(key) for key in
                ('status', 'reasons', 'processed', 'sourceVideoSha256', 'templateSha256', 'updatedAt')}) for row in rows]
            atomic_json(root / 'manifest.json', manifest)
            counts = {status: sum(r['status'] == status and r.get('processed', False) for r in records.values())
                for status in ('READY', 'NEEDS_REVIEW', 'FAILED')}
            progress = dict(version=VERSION, pid=os.getpid(), state=state, startedAt=run_started,
                updatedAt=now(), totalEntries=len(rows), totalMedia=len(media_ids),
                processedMedia=sum(r.get('processed', False) for r in records.values()),
                pendingMedia=sum(not r.get('processed', False) for r in records.values()), activeWorkers=active,
                completedThisRun=completed, skippedThisRun=skipped, failedThisRun=failed,
                statuses=counts, elapsedSeconds=round(time.perf_counter() - start, 2),
                extractorFingerprint=info['fingerprint'])
            atomic_json(root / 'progress.json', progress)
            print(json.dumps(progress, separators=(',', ':')), flush=True)
        run_started = now()
        checkpoint('RUNNING')
        iterator, pending = iter(media_ids), {}
        interrupted = False
        with ProcessPoolExecutor(max_workers=args.workers, mp_context=multiprocessing.get_context('spawn'), initializer=low_priority) as pool:
            try:
                exhausted = False
                while pending or not exhausted:
                    while not exhausted and len(pending) < args.workers:
                        media_id = next(iterator, None)
                        if media_id is None:
                            exhausted = True
                            break
                        path = media / (media_id + '.mp4')
                        try:
                            source_hash = sha256(path) if path.is_file() and path.resolve().is_relative_to(media) else None
                        except OSError:
                            source_hash = None
                        if cache_valid(records[media_id], source_hash, info['fingerprint'], root, args.retry_failed):
                            skipped += 1
                            continue
                        records[media_id] = dict(mediaId=media_id, processed=False, status='NEEDS_REVIEW', reasons=['PENDING_EXTRACTION'])
                        job = dict(mediaId=media_id, mediaRoot=str(media), output=str(root),
                            handModel=str(args.hand_model.resolve()), poseModel=str(args.pose_model.resolve()), extractor=info)
                        pending[pool.submit(extract_job, job)] = media_id
                    if not pending:
                        continue
                    done, _ = wait(pending, timeout=10, return_when=FIRST_COMPLETED)
                    for future in done:
                        media_id = pending.pop(future)
                        try:
                            records[media_id] = future.result()
                        except Exception as error:
                            records[media_id] = dict(mediaId=media_id, processed=True, status='FAILED',
                                reasons=['WORKER_ERROR_' + type(error).__name__], extractorFingerprint=info['fingerprint'], updatedAt=now())
                        completed += 1
                        failed += records[media_id]['status'] == 'FAILED'
                    checkpoint('RUNNING', len(pending))
            except KeyboardInterrupt:
                interrupted = True
                for future in pending:
                    future.cancel()
                checkpoint('STOPPING', len(pending))
        checkpoint('INTERRUPTED' if interrupted else 'COMPLETED')
        return 130 if interrupted else (2 if any(r['status'] == 'FAILED' for r in records.values()) else 0)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, help='JSON entry/media list; otherwise public API or cached input.json')
    parser.add_argument('--media-ids', nargs='+', help='Only these media IDs from the input; use a new --output')
    parser.add_argument('--hand-confidence', type=float, default=.5,
                        help='All three hand confidence thresholds (default: 0.5); experimental opt-in')
    parser.add_argument('--api-url', default='http://127.0.0.1:3002/api/v1/dictionary')
    parser.add_argument('--media-root', type=Path, default=MEDIA)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    parser.add_argument('--hand-model', type=Path, default=HAND)
    parser.add_argument('--pose-model', type=Path, default=POSE)
    parser.add_argument('--workers', type=int, choices=(1, 2), default=2,
                        help='1–2 extraction children; Windows venv launcher + coordinator + children <=4 processes')
    parser.add_argument('--limit', type=int, help='First N entries for a separate smoke output directory')
    parser.add_argument('--refresh-input', action='store_true', help='Explicitly replace the saved entry snapshot')
    parser.add_argument('--retry-failed', action='store_true')
    args = parser.parse_args(argv)
    if not sys.flags.isolated:
        parser.error('Use python -I')
    if args.limit is not None and args.limit < 1:
        parser.error('--limit must be positive')
    if not math.isfinite(args.hand_confidence) or not 0 <= args.hand_confidence <= 1:
        parser.error('--hand-confidence must be finite and between 0 and 1')
    return args


def main():
    args = parse_args()
    try:
        return run(args)
    except Exception as error:
        print(json.dumps(dict(state='FATAL', reason=str(error) if isinstance(error, ValueError) else type(error).__name__)), flush=True)
        return 1


if __name__ == '__main__':
    sys.exit(main())
