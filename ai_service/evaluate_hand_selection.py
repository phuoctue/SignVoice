"""Read-only public clip/composite gate; prints metrics, never saves camera images."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from .gesturesign_word import HolisticDetector, WordRecognizer, normalize_label


def wrong_person_hands(frame, primary_wrists=(), secondary_wrists=(), aspect=1.):
    """Use the complete pasted tile and nearest source wrists over the whole frame."""
    def nearest(points, wrist):
        p = np.asarray(points).reshape(-1, 2)
        return float(np.linalg.norm((p - wrist) * [aspect, 1], axis=1).min()) if len(p) else float('inf')
    wrong = 0
    for start in (468, 522):
        wrist = frame[start, :2]
        if not np.isfinite(wrist).all():
            continue
        primary, secondary = nearest(primary_wrists, wrist), nearest(secondary_wrists, wrist)
        wrong += int((0 <= wrist[0] < 1 / 3 and 0 <= wrist[1] < .5) or
                     (secondary < .15 and secondary < primary))
    return wrong


def samples(path):
    capture = cv2.VideoCapture(str(path))
    rate = capture.get(cv2.CAP_PROP_FPS)
    index, due = 0, 0.
    try:
        while rate > 0:
            ok, image = capture.read()
            if not ok:
                break
            stamp = index * 1000 / rate
            index += 1
            if stamp + .001 < due:
                continue
            due += 125
            h, w = image.shape[:2]
            image = cv2.resize(image, (round(w * min(1., 640 / max(w, h))), round(h * min(1., 640 / max(w, h)))))
            yield stamp, image
    finally:
        capture.release()


def frame_metrics(frames, stamps):
    counts = np.isfinite(np.asarray(frames)[:, [468, 522], 0]).sum(axis=1)
    seen = np.flatnonzero(counts)
    return dict(onset_ms=float(stamps[seen[0]]) if len(seen) else None,
                hands=int(counts.sum()), two_hand_frames=int((counts == 2).sum()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--toolkit', required=True, type=Path)
    parser.add_argument('--model', required=True, type=Path)
    parser.add_argument('--raw', action='store_true', help='Bypass selection for the before measurement')
    parser.add_argument('--confidence', type=float, default=.5)
    parser.add_argument('--tasks', action='store_true', help='Measure the browser Tasks models through their Python API')
    parser.add_argument('--cache', type=Path, help='Cache public detector landmarks for deterministic calibration')
    parser.add_argument('--compare-cache', type=Path, help='Paired baseline cache from the same public clips and detector options')
    parser.add_argument('--hands', type=int, choices=(2, 4), default=4)
    parser.add_argument('--indices', type=int, nargs='+', help='Focused calibration using public sample indices')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    clips = json.loads((args.toolkit / 'tools/bench_live_results.json').read_text(encoding='utf-8'))
    public = (args.toolkit / 'samples_small').resolve()
    if any(not Path(clip['video']).resolve().is_relative_to(public) for clip in clips):
        raise ValueError('Refusing non-public video')
    recognizer = None if args.tasks else WordRecognizer(args.model)
    # Construct the baseline graph explicitly so the same script measures either revision.
    import mediapipe as mp
    clock = 0
    last_poses = []
    last_hands, last_scores = [], []
    if args.tasks:
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        from .hand_selection import HandSelection
        assets = Path(__file__).parents[1] / 'apps/website/public/sign-practice'
        hand = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(assets / 'hand_landmarker.task')),
            running_mode=vision.RunningMode.VIDEO, num_hands=args.hands,
            min_hand_detection_confidence=args.confidence, min_hand_presence_confidence=args.confidence,
            min_tracking_confidence=args.confidence))
        pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(assets / 'pose_landmarker_lite.task')),
            running_mode=vision.RunningMode.VIDEO, num_poses=3))
        selection = HandSelection()
    else:
        detector = HolisticDetector()
        detector.model.close()
        detector.model = mp.solutions.holistic.Holistic(static_image_mode=False, model_complexity=1,
            smooth_landmarks=True, enable_segmentation=False, refine_face_landmarks=False,
            min_detection_confidence=args.confidence, min_tracking_confidence=args.confidence)
    def reset():
        if args.tasks:
            selection.reset()
            return
        detector.reset()
    def detect(image, stamp):
        nonlocal clock, last_poses, last_hands, last_scores
        if args.tasks:
            clock += 125
            pixels = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
            result = hand.detect_for_video(pixels, clock)
            bodies = pose.detect_for_video(pixels, clock)
            poses = [[[p.x, p.y, p.z, p.visibility] for p in body] for body in bodies.pose_landmarks]
            last_poses = np.full((3, 33, 4), np.nan)
            last_hands = np.full((4, 21, 3), np.nan)
            last_scores = np.full(4, np.nan)
            for i, p in enumerate(poses):
                last_poses[i] = p
            for i, h in enumerate(result.hand_landmarks):
                last_hands[i] = [[p.x, p.y, p.z] for p in h]
                last_scores[i] = result.handedness[i][0].score
            indices = list(range(len(result.hand_landmarks))) if args.raw else selection.select(
                [[[p.x, p.y, p.z] for p in h] for h in result.hand_landmarks], poses,
                image.shape[1] / image.shape[0], clock, [c[0].score for c in result.handedness])[0]
            frame = np.full((543, 3), np.nan, np.float32)
            for start, index in zip((468, 522), indices[:2]):
                frame[start:start + 21] = [[p.x, p.y, p.z] for p in result.hand_landmarks[index]]
            if poses:
                frame[:11] = np.array(poses[0])[:11, :3]
            return frame
        if not args.raw:
            return detector.detect(image, stamp)
        result = detector.model.process(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
        last_poses = np.array([[p.x, p.y, p.z, p.visibility] for p in result.pose_landmarks.landmark]) if result.pose_landmarks else np.full((33, 4), np.nan)
        frame = np.full((543, 3), np.nan, np.float32)
        for part, start, count in [(result.face_landmarks, 0, 468), (result.left_hand_landmarks, 468, 21),
                                   (result.pose_landmarks, 489, 33), (result.right_hand_landmarks, 522, 21)]:
            if part is not None:
                frame[start:start + count] = [[p.x, p.y, p.z] for p in part.landmark[:count]]
        return frame
    totals = dict(clips=0, top1=0, top3=0, composite_top1=0, composite_top3=0,
                  clean_frames=0, clean_hands=0, clean_two_hand_frames=0, composite_frames=0, composite_two_hand_frames=0, wrong_person_hands=0,
                  clutter_frames=0, false_hands=0)
    references = {}
    reference_model = None
    def source_wrists(index, images):
        nonlocal reference_model
        if index not in references:
            if reference_model is None:
                if args.tasks:
                    reference_model = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
                        base_options=python.BaseOptions(model_asset_path=str(assets / 'pose_landmarker_lite.task')),
                        running_mode=vision.RunningMode.IMAGE))
                else:
                    reference_model = mp.solutions.holistic.Holistic(static_image_mode=False, model_complexity=1,
                        min_detection_confidence=.5, min_tracking_confidence=.5)
            if not args.tasks:
                reference_model.reset()
            wrists = []
            for _, image in images:
                row = []
                rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
                if args.tasks:
                    result = reference_model.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
                    body = result.pose_landmarks[0] if result.pose_landmarks else []
                else:
                    result = reference_model.process(rgb)
                    for hand in (result.left_hand_landmarks, result.right_hand_landmarks):
                        if hand:
                            row.append([hand.landmark[0].x, hand.landmark[0].y])
                    body = result.pose_landmarks.landmark if result.pose_landmarks else []
                if body:
                    row.extend([[body[j].x, body[j].y] for j in (15, 16) if body[j].visibility > .1])
                wrists.append(np.asarray(row).reshape(-1, 2))
            references[index] = wrists
        return references[index]
    # Face-only crops and flat/geometric objects have no true hands by construction.
    clutter = []
    empty = np.full((480, 640, 3), 150, np.uint8)
    cv2.rectangle(empty, (400, 160), (540, 479), (60, 90, 130), -1)
    cv2.rectangle(empty, (70, 80), (230, 240), (230, 180, 130), -1)
    cv2.line(empty, (0, 370), (640, 370), (80, 80, 80), 3)
    clutter.append(empty)
    objects = empty.copy()
    cv2.rectangle(objects, (90, 140), (240, 400), (50, 110, 190), -1)
    for i in range(5):
        cv2.ellipse(objects, (310 + i * 45, 220), (16, 90 - i * 9), 0, 0, 360, (90, 145, 210), -1)
    clutter.append(objects)
    for i, clip in enumerate(clips):
        if args.indices and i not in args.indices:
            continue
        path = Path(clip['video']).resolve()
        assert path.is_relative_to(public), 'Refusing non-public video'
        source = list(samples(path))
        other_index = (i + 7) % len(clips)
        other = list(samples(Path(clips[other_index]['video'])))
        primary_refs, secondary_refs = source_wrists(i, source), source_wrists(other_index, other)
        row = dict(word=normalize_label(clip['word']), frames=len(source))
        for composite in (False, True):
            reset()
            frames, stamps, cached_poses, cached_hands, cached_scores = [], [], [], [], []
            wrong = 0
            best_face, face_distance = None, float('inf')
            for at, (stamp, image) in enumerate(source):
                if composite:
                    # Full foreground clip in a central tile, second signer at half its scale.
                    # The corner tile also occludes the left quarter, exercising brief occlusion.
                    h, w = image.shape[:2]
                    canvas = np.full((h, w * 3 // 2, 3), 24, np.uint8)
                    canvas[:, w // 4:w // 4 + w] = image
                    secondary = cv2.resize(other[at % len(other)][1], (w // 2, h // 2))
                    canvas[:h // 2, :w // 2] = secondary
                    image = canvas
                frame = detect(image, stamp)
                if not args.tasks and not args.raw and detector.confirmed_frame is not None and frames:
                    previous, _ = detector.confirmed_frame
                    for start in (468, 522):
                        if np.isfinite(previous[start:start + 21]).all():
                            frames[-1][start:start + 21] = previous[start:start + 21]
                frames.append(frame)
                stamps.append(stamp)
                cached_poses.append(last_poses)
                cached_hands.append(last_hands)
                cached_scores.append(last_scores)
                hands = [frame[start:start + 21] for start in (468, 522) if np.isfinite(frame[start, 0])]
                prefix = 'composite' if composite else 'clean'
                totals[prefix + '_frames'] += 1
                if not composite:
                    raw_frame = detector.pending[0] if not args.tasks and not args.raw else frame
                    center_distance = abs(at - len(source) // 2)
                    if center_distance < face_distance and np.isfinite(raw_frame[:11 if args.tasks else 468]).all():
                        face = raw_frame[:11 if args.tasks else 468, :2]
                        lo = np.maximum(0, face.min(axis=0) * [image.shape[1], image.shape[0]] - 3).astype(int)
                        hi = np.minimum([image.shape[1], image.shape[0]], face.max(axis=0) * [image.shape[1], image.shape[0]] + 3).astype(int)
                        crop = image[lo[1]:hi[1], lo[0]:hi[0]]
                        raw_hands = [raw_frame[start:start + 21, :2] * [image.shape[1], image.shape[0]] for start in (468, 522) if np.isfinite(raw_frame[start, 0])]
                        overlaps = any(np.all(h.max(axis=0) >= lo) and np.all(h.min(axis=0) <= hi) for h in raw_hands)
                        if crop.size and not overlaps:
                            best_face, face_distance = cv2.resize(crop, (320, 320)), center_distance
            if composite:
                for at, frame in enumerate(frames):
                    foreground = primary_refs[at] * [2 / 3, 1] + [1 / 6, 0]
                    foreground = foreground[~((foreground[:, 0] < 1 / 3) & (foreground[:, 1] < .5))]
                    background = secondary_refs[at % len(other)] * [1 / 3, .5]
                    wrong += wrong_person_hands(frame, foreground, background, image.shape[1] / image.shape[0])
            else:
                counts = np.isfinite(np.asarray(frames)[:, [468, 522], 0]).sum(axis=1)
                totals['clean_hands'] += int(counts.sum())
                totals['clean_two_hand_frames'] += int((counts == 2).sum())
            if not composite and best_face is not None:
                clutter.append(best_face)
            try:
                top = recognizer.recognize(frames, stamps)['candidates'] if recognizer else []
            except ValueError:
                top = []
            key = 'composite_' if composite else ''
            totals[key + 'top1'] += int(bool(top) and top[0]['label'] == row['word'])
            totals[key + 'top3'] += int(any(c['label'] == row['word'] for c in top))
            row[key + 'top'] = [c['label'] for c in top]
            row[key + 'tracking'] = frame_metrics(frames, stamps)
            if composite:
                totals['composite_two_hand_frames'] += row[key + 'tracking']['two_hand_frames']
            if args.compare_cache:
                baseline = np.load(args.compare_cache / f'{i}-{int(composite)}.npz')
                if not np.array_equal(stamps, baseline['stamps']) or str(baseline['word']) != row['word']:
                    raise ValueError('Baseline cache does not match clip/timestamps')
                row[key + 'baseline_tracking'] = frame_metrics(baseline['frames'], baseline['stamps'])
            row[key + 'wrong_person_hands'] = int(wrong)
            if args.cache:
                args.cache.mkdir(parents=True, exist_ok=True)
                np.savez_compressed(args.cache / f'{i}-{int(composite)}.npz', frames=frames, stamps=stamps,
                    poses=cached_poses, hands=cached_hands, scores=cached_scores,
                    aspect=image.shape[1] / image.shape[0], word=row['word'])
            totals['wrong_person_hands'] += wrong
        totals['clips'] += 1
        print(json.dumps(row, ensure_ascii=False), flush=True)
    for image in clutter:
        reset()
        for index in range(4):
            frame = detect(image, index * 125)
            totals['clutter_frames'] += 1
            totals['false_hands'] += int(np.isfinite(frame[[468, 522], 0]).sum())
    if args.tasks:
        hand.close()
        pose.close()
    else:
        detector.close()
    if reference_model is not None:
        reference_model.close()
    totals['wrong_person_per_100'] = 100 * totals['wrong_person_hands'] / max(1, totals['composite_frames'])
    totals['false_per_100'] = 100 * totals['false_hands'] / max(1, totals['clutter_frames'])
    print(json.dumps(dict(summary=totals), default=int), flush=True)


if __name__ == '__main__':
    main()
