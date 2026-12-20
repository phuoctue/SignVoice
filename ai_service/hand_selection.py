"""Primary signer geometry and two-observation tracks, shared by AI detectors."""
import numpy as np


def primary_face(detections, aspect):
    faces = []
    for detection in detections or []:
        box = detection.location_data.relative_bounding_box
        face = np.array([(box.xmin + box.width / 2) * aspect, box.ymin + box.height / 2, box.width * aspect])
        if np.isfinite(face).all() and face[2] > .02:
            faces.append(face)
    return max(faces, key=lambda f: f[2] / (1 + np.linalg.norm(f[:2] - [aspect / 2, .35]))) if faces else None


def primary_pose(poses, aspect):
    best, rank = None, 0.
    for pose in poses:
        p = np.asarray(pose, float)
        if p.ndim != 2 or len(p) < 13 or not np.isfinite(p[[11, 12], :2]).all():
            continue
        if p.shape[1] > 3 and (not np.isfinite(p[[11, 12], 3]).all() or np.any(p[[11, 12], 3] <= .4)):
            continue
        shoulders = p[[11, 12], :2] * [aspect, 1]
        width = float(np.linalg.norm(shoulders[0] - shoulders[1]))
        centrality = np.linalg.norm(shoulders.mean(axis=0) - [aspect / 2, .45])
        face = abs(p[7, 0] - p[8, 0]) * aspect if np.isfinite(p[[7, 8], 0]).all() else 0.
        score = (width + face * .5) / (1 + centrality)
        if width > .06 and score > rank:
            best, rank = pose, score
    return best


def hand_size(points, aspect):
    p = np.asarray(points, float)
    if p.shape not in ((21, 2), (21, 3)) or not np.isfinite(p).all():
        return 0.
    if p.shape[1] == 2:
        p = np.column_stack([p, np.zeros(21)])
    p = p * [aspect, 1, aspect]
    palm = np.linalg.norm(p[0] - p[9])
    width = np.linalg.norm(p[5] - p[17])
    if palm < .008 or width < .08 * palm or width > 3 * palm:
        return 0.
    if np.linalg.norm(np.cross(p[5] - p[0], p[17] - p[0])) < .015 * palm * palm:
        return 0.
    # Partly occluded fingertips can have short measured end bones.
    for path in ([1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]):
        bones = np.linalg.norm(np.diff(p[path], axis=0), axis=1)
        if bones.sum() < .15 * palm or bones.sum() > 5 * palm or bones.min() < .015 * palm or bones.max() > 30 * bones.min():
            return 0.
    if np.any(np.linalg.norm(p[[5, 17]] - p[0], axis=1) > 2.5 * palm):
        return 0.
    return float(np.linalg.norm(p - p[0], axis=1).max())


class HandSelection:
    def __init__(self):
        self.reset()

    def reset(self):
        self.tracks = []
        self.frame = 0
        self.stamp = -float('inf')
        self.confirmed_previous = []

    def select(self, hands, poses=(), aspect=1., stamp=0., scores=None, subject=None):
        if not np.isfinite(stamp) or not np.isfinite(aspect) or aspect <= 0:
            return [], None
        if stamp <= self.stamp or stamp - self.stamp > 500:
            self.reset()
        self.stamp = stamp
        self.frame += 1
        self.confirmed_previous = []
        pose = primary_pose(poses, aspect)
        candidates = []
        for i, hand in enumerate(hands):
            size = hand_size(hand, aspect)
            score = scores[i] if scores is not None and i < len(scores) else None
            if not size or (score is not None and (not np.isfinite(score) or score < .6)):
                continue
            wrist = np.asarray(hand[0], float)[:2] * [aspect, 1]
            candidates.append((i, size, wrist))
        if pose is not None:
            shoulders = np.asarray(pose, float)[[11, 12], :2] * [aspect, 1]
            width = np.linalg.norm(shoulders[0] - shoulders[1])
            def wrist_distance(body, wrist):
                p = np.asarray(body, float)
                if len(p) < 17:
                    return float('inf')
                wrists = p[[15, 16]]
                valid = np.isfinite(wrists[:, :2]).all(axis=1)
                if p.shape[1] > 3:
                    valid &= wrists[:, 3] > .1
                return float(np.linalg.norm(wrists[valid, :2] * [aspect, 1] - wrist, axis=1).min()) if valid.any() else float('inf')
            # A measured pose wrist can reach beyond the shoulder-only fallback.
            candidates = [c for c in candidates if c[1] >= .22 * width and (
                wrist_distance(pose, c[2]) <= .35 * width or
                np.min(np.linalg.norm(shoulders - c[2], axis=1)) <= 1.6 * width)]
            candidates = [c for c in candidates if wrist_distance(pose, c[2]) == float('inf') or wrist_distance(pose, c[2]) <= max(.8 * width, 1.5 * c[1])]
            candidates = [c for c in candidates if not any(other is not pose and wrist_distance(other, c[2]) < .65 * wrist_distance(pose, c[2]) and wrist_distance(other, c[2]) < .3 * width for other in poses)]
        else:
            candidates.sort(key=lambda c: -c[1])
            if candidates:
                _, size, wrist = candidates[0]
                candidates = [c for c in candidates if c[1] >= .55 * size and abs(c[2][0] - aspect / 2) <= .6 * aspect and np.linalg.norm(c[2] - wrist) <= max(.45 * aspect, 4 * size)]
        # Legacy Holistic exposes one pose; a multi-face pass prevents its ROI
        # from silently following a smaller person behind the nearest signer.
        if subject is not None:
            if pose is not None and np.isfinite(np.asarray(pose)[0, :2]).all():
                nose = np.asarray(pose)[0, :2] * [aspect, 1]
                if np.linalg.norm(nose - subject[:2]) > max(.12, 1.5 * subject[2]):
                    candidates = []
            candidates = [c for c in candidates if c[1] >= .3 * subject[2] and np.linalg.norm(c[2] - subject[:2]) <= 5 * subject[2]]
        candidates.sort(key=lambda c: -c[1])
        available = [t for t in self.tracks if stamp - t['seen'] <= 350]
        current, indices = [], []
        for i, size, wrist in candidates[:2]:
            matches = [t for t in available if .55 <= size / t['size'] <= 1.8 and
                       abs(wrist[0] - t['wrist'][0]) <= .45 * aspect and
                       np.linalg.norm(wrist - t['wrist']) <= min(.45, max(.3, 2.5 * max(size, t['size'])))]
            old = min(matches, key=lambda t: np.linalg.norm(wrist - t['wrist'])) if matches else None
            hits = 1
            if old is not None:
                available = [t for t in available if t is not old]
                if old['hits'] >= 2 or old['frame'] == self.frame - 1:
                    hits = old['hits'] + 1
                if hits == 2:
                    self.confirmed_previous.append(old['index'])
            current.append(dict(wrist=wrist, size=size, seen=stamp, hits=hits, frame=self.frame, index=i))
            if hits >= 2:
                indices.append(i)
        self.tracks = current + available
        return indices, pose

    def result(self, result, width, height, stamp, poses=()):
        """Filter aligned MediaPipe result arrays without modifying detector-owned data."""
        from copy import copy
        hands = [[[p.x, p.y, p.z] for p in hand] for hand in result.hand_landmarks]
        scores = [getattr(categories[0], 'score', None) if categories else None for categories in result.handedness]
        indices, _ = self.select(hands, poses, width / height, stamp, scores)
        filtered = copy(result)
        for field in ('hand_landmarks', 'hand_world_landmarks', 'handedness'):
            values = getattr(result, field)
            setattr(filtered, field, [values[i] for i in indices] if len(values) == len(hands) else [])
        return filtered
