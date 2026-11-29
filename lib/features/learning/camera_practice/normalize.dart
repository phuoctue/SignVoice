import 'dart:math' as math;

import 'template.dart';

NormalizedClip normalizeClip(
  LandmarkClip clip, {
  int frames = 48,
  bool correctMirror = false,
  String? targetDominantHand,
  bool adaptDominantHand = false,
  bool allowMirror = false,
}) {
  if (frames < 2 ||
      frames > maxFrames ||
      clip.frames.length < 2 ||
      clip.frames.length > 1000) {
    throw const FormatException('Invalid frame count');
  }
  final swap =
      targetDominantHand != null && targetDominantHand != clip.dominantHand;
  if (swap && (!adaptDominantHand || !allowMirror)) {
    throw const FormatException(
      'Dominant-hand adaptation requires explicit permission',
    );
  }
  final reflect = (clip.mirrored && correctMirror) != swap,
      size = clip.frames.length;
  final values = List<double>.filled(size * 134, double.nan),
      mask = List<int>.filled(size * 134, 0);
  final handValid = <List<bool>>[], poseValid = <bool>[];
  var invalid =
      !clip.aspect.isFinite ||
      clip.aspect <= 0 ||
      !clip.fps.isFinite ||
      clip.fps <= 0 ||
      !['left', 'right'].contains(clip.dominantHand);
  bool point(List<double>? p) =>
      p != null && p.length >= 3 && p.take(3).every((v) => v.isFinite);
  List<double> xy(List<double> p) => [
    (reflect ? 1 - p[0] : p[0]) * clip.aspect,
    p[1],
  ];
  for (var t = 0; t < size; t++) {
    final frame = clip.frames[t], offset = t * 134;
    if (!frame.timestampMs.isFinite ||
        (t > 0 && frame.timestampMs <= clip.frames[t - 1].timestampMs)) {
      invalid = true;
    }
    if (frame.hands.length != 2 || frame.pose.length != 33) {
      throw const FormatException('Invalid landmark shape');
    }
    for (final p in frame.pose) {
      if (!point(p) || p.length < 4 || !p[3].isFinite) {
        invalid = true;
      }
    }
    final a = frame.pose[11], b = frame.pose[12], nose = frame.pose[0];
    final ax = point(a) ? xy(a) : [double.nan, double.nan],
        bx = point(b) ? xy(b) : [double.nan, double.nan];
    final width = math.sqrt(
      math.pow(ax[0] - bx[0], 2) + math.pow(ax[1] - bx[1], 2),
    );
    final goodPose =
        point(a) &&
        point(b) &&
        a.length >= 4 &&
        b.length >= 4 &&
        a[3] > 0.4 &&
        b[3] > 0.4 &&
        width > 0.08;
    poseValid.add(goodPose);
    final anchor = [(ax[0] + bx[0]) / 2, (ax[1] + bx[1]) / 2];
    void put(int d, double v) {
      values[offset + d] = v;
      mask[offset + d] = v.isFinite ? 1 : 0;
    }

    handValid.add([]);
    for (var s = 0; s < 2; s++) {
      final hand = frame.hands[swap ? 1 - s : s];
      final goodHand = hand != null && hand.length == 21 && hand.every(point);
      if (hand != null && !goodHand) {
        invalid = true;
      }
      handValid[t].add(goodHand);
      put(132 + s, goodHand ? 0.4 : 0);
      if (!goodHand) {
        continue;
      }
      final wrist = xy(hand[0]);
      final local = hand.map((p) {
        final q = xy(p);
        return [
          q[0] - wrist[0],
          q[1] - wrist[1],
          (p[2] - hand[0][2]) * clip.aspect,
        ];
      }).toList();
      final palm = math.max(
        math.sqrt(local[9].fold<double>(0, (a, v) => a + v * v)),
        0.015,
      );
      for (var j = 0; j < 21; j++) {
        for (var d = 0; d < 3; d++) {
          put(s * 63 + j * 3 + d, local[j][d] / palm * 0.15);
        }
      }
      if (goodPose) {
        for (var d = 0; d < 2; d++) {
          put(126 + s * 2 + d, (wrist[d] - anchor[d]) / width * 0.65);
        }
      }
    }
    if (goodPose && point(nose) && nose.length >= 4 && nose[3] > 0.4) {
      final n = xy(nose);
      for (var d = 0; d < 2; d++) {
        put(130 + d, (n[d] - anchor[d]) / width * 0.2);
      }
    }
  }
  final features = List<double>.filled(frames * 134, double.nan),
      sampledMask = List<int>.filled(frames * 134, 0),
      timestamps = <double>[];
  final first = clip.frames.first.timestampMs,
      duration = clip.frames.last.timestampMs - first;
  var left = 0;
  for (var t = 0; t < frames; t++) {
    final time = first + t * duration / (frames - 1);
    timestamps.add(time);
    while (left < size - 2 && clip.frames[left + 1].timestampMs < time) {
      left++;
    }
    final fraction =
        (time - clip.frames[left].timestampMs) /
        (clip.frames[left + 1].timestampMs - clip.frames[left].timestampMs);
    for (var d = 0; d < 134; d++) {
      final a = left * 134 + d, b = a + 134, target = t * 134 + d;
      if (fraction == 0 && mask[a] == 1) {
        features[target] = values[a];
        sampledMask[target] = 1;
      } else if (fraction == 1 && mask[b] == 1) {
        features[target] = values[b];
        sampledMask[target] = 1;
      } else if (mask[a] == 1 && mask[b] == 1) {
        features[target] = values[a] + (values[b] - values[a]) * fraction;
        sampledMask[target] = 1;
      }
    }
  }
  final gaps = <double>[0, 0];
  for (var s = 0; s < 2; s++) {
    var previous = first;
    for (var t = 0; t < size; t++) {
      if (handValid[t][s]) {
        gaps[s] = math.max(gaps[s], clip.frames[t].timestampMs - previous);
        previous = clip.frames[t].timestampMs;
      }
    }
    gaps[s] = math.max(gaps[s], first + duration - previous);
  }
  final fps = (size - 1) * 1000 / duration;
  return NormalizedClip(
    frames: frames,
    fps: fps,
    features: features,
    mask: sampledMask,
    timestampsMs: timestamps,
    mirrored: clip.mirrored && !correctMirror,
    dominantHand: targetDominantHand ?? clip.dominantHand,
    dominantHandAdapted: swap,
    capture: CaptureQuality(
      invalid: invalid,
      sourceFrames: size,
      durationMs: duration,
      fps: fps,
      poseCoverage: poseValid.where((v) => v).length / size,
      maxHandGapMs: gaps,
    ),
  );
}
