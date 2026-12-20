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


def wrist_distance(body, wrist, aspect):
    p = np.asarray(body, float)
    if len(p) < 17:
        return float('inf')
    wrists = p[[15, 16]]
    valid = np.isfinite(wrists[:, :2]).all(axis=1)
    if p.shape[1] > 3:
        valid &= wrists[:, 3] > .1
    return float(np.linalg.norm(wrists[valid, :2] * [aspect, 1] - wrist, axis=1).min()) if valid.any() else float('inf')


def forearm_distance(body, wrist, aspect):
    p = np.asarray(body, float)
    distances = [wrist_distance(body, wrist, aspect)]
    if len(p) < 17:
        return distances[0]
    for elbow, hand in ((13, 15), (14, 16)):
        arm = p[[elbow, hand]]
        if not np.isfinite(arm[:, :2]).all() or (p.shape[1] > 3 and not np.all(arm[:, 3] > .4)):
            continue
        a, b = arm[:, :2] * [aspect, 1]
        length = np.dot(b - a, b - a)
        if length > 0:
            nearest = a + np.clip(np.dot(wrist - a, b - a) / length, 0, 1) * (b - a)
            distances.append(float(np.linalg.norm(wrist - nearest)))
    return min(distances)


def pose_score(pose, aspect):
    p = np.asarray(pose, float)
    if p.ndim != 2 or len(p) < 13 or not np.isfinite(p[[11, 12], :2]).all():
        return 0.
    if p.shape[1] > 3 and (not np.isfinite(p[[11, 12], 3]).all() or np.any(p[[11, 12], 3] <= .4)):
        return 0.
    shoulders = p[[11, 12], :2] * [aspect, 1]
    width = float(np.linalg.norm(shoulders[0] - shoulders[1]))
    if width <= .06:
        return 0.
    centrality = np.linalg.norm(shoulders.mean(axis=0) - [aspect / 2, .45])
    face = abs(p[7, 0] - p[8, 0]) * aspect if np.isfinite(p[[7, 8], 0]).all() else 0.
    return (width + face * .5) / (1 + centrality)


def primary_pose(poses, aspect):
    return max((p for p in poses if pose_score(p, aspect) > 0), key=lambda p: pose_score(p, aspect), default=None)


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
        self.primary = None
        self.challenger = None

    def select_pose(self, poses, aspect, stamp):
        ranked = [(p, pose_score(p, aspect)) for p in poses if pose_score(p, aspect) > 0]
        if not ranked:
            self.challenger = None
            return None
        best, _ = max(ranked, key=lambda item: item[1])
        def identity(p):
            shoulders = np.asarray(p)[[11, 12], :2] * [aspect, 1]
            return dict(center=shoulders.mean(axis=0), width=np.linalg.norm(shoulders[0] - shoulders[1]), seen=stamp)
        def same(a, b):
            return np.linalg.norm(a['center'] - b['center']) <= .6 * min(a['width'], b['width']) and .55 <= a['width'] / b['width'] <= 1.8
        if self.primary is not None and stamp - self.primary['seen'] <= 350:
            incumbent = next((p for p, _ in ranked if same(identity(p), self.primary)), None)
            if incumbent is not None and pose_score(best, aspect) <= 1.15 * pose_score(incumbent, aspect):
                best = incumbent
            if not same(identity(best), self.primary):
                wins = self.challenger['wins'] + 1 if self.challenger is not None and same(identity(best), self.challenger) else 1
                self.challenger = dict(**identity(best), wins=wins)
                if wins < 3:
                    if incumbent is not None:
                        self.primary = identity(incumbent)
                    return incumbent
                self.tracks = []
        self.primary = identity(best)
        self.challenger = None
        return best

    def select(self, hands, poses=(), aspect=1., stamp=0., scores=None, subject=None, sides=None):
        if not np.isfinite(stamp) or not np.isfinite(aspect) or aspect <= 0:
            return [], None
        if stamp <= self.stamp or stamp - self.stamp > 500:
            self.reset()
        self.stamp = stamp
        self.frame += 1
        self.confirmed_previous = []
        def continues(candidate, track):
            i, size, wrist = candidate
            side = sides[i] if sides is not None and i < len(sides) else None
            return (side and side == track['side'] and track['hits'] >= 2 and
                    track['frame'] == self.frame - 1 and stamp - track['seen'] <= 350 and
                    np.linalg.norm(wrist - track['wrist']) <= max(.1, .75 * min(size, track['size'])))
        candidates = []
        for i, hand in enumerate(hands):
            size = hand_size(hand, aspect)
            score = scores[i] if scores is not None and i < len(scores) else None
            if not size or (score is not None and (not np.isfinite(score) or score < .6)):
                continue
            wrist = np.asarray(hand[0], float)[:2] * [aspect, 1]
            candidates.append((i, size, wrist))
        pose = self.select_pose(poses, aspect, stamp)
        if pose is None and self.challenger is not None:
            candidates = []
        if pose is not None:
            shoulders = np.asarray(pose, float)[[11, 12], :2] * [aspect, 1]
            width = np.linalg.norm(shoulders[0] - shoulders[1])
            def distance(body, wrist):
                return forearm_distance(body, wrist, aspect)
            # A measured pose wrist can reach beyond the shoulder-only fallback.
            candidates = [c for c in candidates if (c[1] >= .22 * width or
                distance(pose, c[2]) <= .35 * width) and (
                distance(pose, c[2]) <= .35 * width or
                np.min(np.linalg.norm(shoulders - c[2], axis=1)) <= 1.6 * width)]
            candidates = [c for c in candidates if distance(pose, c[2]) == float('inf') or distance(pose, c[2]) <= max(.8 * width, 1.5 * c[1])]
            def belongs_elsewhere(other, wrist):
                if other is pose or pose_score(other, aspect) <= 0:
                    return False
                other_shoulders = np.asarray(other)[[11, 12], :2] * [aspect, 1]
                other_width = np.linalg.norm(other_shoulders[0] - other_shoulders[1])
                other_wrist = wrist_distance(other, wrist, aspect) / other_width
                primary_distance = distance(pose, wrist) / width
                return ((other_wrist <= .35 and other_wrist < primary_distance) or
                    (distance(other, wrist) / other_width < .65 * primary_distance and distance(other, wrist) < .3 * width))
            candidates = [c for c in candidates if not any(belongs_elsewhere(other, c[2]) for other in poses)]
        else:
            candidates.sort(key=lambda c: -c[1])
            if candidates:
                _, size, wrist = candidates[0]
                candidates = [c for c in candidates if (c[1] >= .55 * size or any(continues(c, t) for t in self.tracks)) and abs(c[2][0] - aspect / 2) <= .6 * aspect and np.linalg.norm(c[2] - wrist) <= max(.45 * aspect, 4 * size)]
        # Legacy Holistic exposes one pose; a multi-face pass prevents its ROI
        # from silently following a smaller person behind the nearest signer.
        # Compare foreground geometry before hand evidence. A corner or low false
        # face cannot displace a more central body; face width is half the shoulders.
        if subject is not None and pose is not None:
            if np.isfinite(np.asarray(pose)[0, :2]).all():
                nose = np.asarray(pose)[0, :2] * [aspect, 1]
                centrality = np.linalg.norm(subject[:2] - [aspect / 2, .35])
                face_score = 2 * subject[2] / (1 + centrality)
                if (face_score > pose_score(pose, aspect) and centrality < np.linalg.norm(nose - [aspect / 2, .35]) and
                        np.linalg.norm(nose - subject[:2]) > max(.12, 1.5 * subject[2])):
                    candidates = []
        candidates.sort(key=lambda c: -c[1])
        available = [t for t in self.tracks if stamp - t['seen'] <= 350]
        current, indices = [], []
        for i, size, wrist in candidates[:2]:
            side = sides[i] if sides is not None and i < len(sides) else None
            matches = [t for t in available if (not side or not t['side'] or side == t['side']) and (
                       .55 <= size / t['size'] <= 1.8 or
                       continues((i, size, wrist), t)) and
                       abs(wrist[0] - t['wrist'][0]) <= .45 * aspect and
                       np.linalg.norm(wrist - t['wrist']) <= min(.45, max(.3, 2.5 * max(size, t['size'])))]
            old = min(matches, key=lambda t: np.linalg.norm(wrist - t['wrist'])) if matches else None
            on_pose = pose is not None and forearm_distance(pose, wrist, aspect) <= .35 * width
            # Clear primary evidence should not wait for a second detector observation.
            dominant = size >= .55 * candidates[0][1] and size >= (.4 * width if pose is not None else .08 * min(aspect, 1.))
            immediate = on_pose or (dominant and ((old is not None and old['hits'] >= 2) or not self.tracks))
            hits = 2 if immediate else 1
            if old is not None:
                available = [t for t in available if t is not old]
                if old['hits'] >= 2 or old['frame'] == self.frame - 1:
                    hits = old['hits'] + 1
                if hits >= 2 and old['hits'] == 1 and old['frame'] == self.frame - 1 and old['side'] == side:
                    self.confirmed_previous.append(old['index'])
            if immediate:
                hits = max(2, hits)
            current.append(dict(wrist=wrist, size=size, seen=stamp, hits=hits, frame=self.frame, index=i, side=side))
            if hits >= 2:
                indices.append(i)
        self.tracks = current + available
        return indices, pose

    def result(self, result, width, height, stamp, poses=()):
        """Filter aligned MediaPipe result arrays without modifying detector-owned data."""
        from copy import copy
        hands = [[[p.x, p.y, p.z] for p in hand] for hand in result.hand_landmarks]
        scores = [getattr(categories[0], 'score', None) if categories else None for categories in result.handedness]
        sides = [getattr(categories[0], 'category_name', None) if categories else None for categories in result.handedness]
        indices, _ = self.select(hands, poses, width / height, stamp, scores, sides=sides)
        filtered = copy(result)
        for field in ('hand_landmarks', 'hand_world_landmarks', 'handedness'):
            values = getattr(result, field)
            setattr(filtered, field, [values[i] for i in indices] if len(values) == len(hands) else [])
        return filtered
