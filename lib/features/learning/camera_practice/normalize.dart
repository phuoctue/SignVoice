import 'dart:math' as math;
import 'dart:typed_data';

import 'template.dart';

// Keep raw detections for the D1 presence channels and capture gap policy.
({bool bridged, double excess, int from, int to}) _bridgeHands(
  List<List<List<double>>?> hands,
  List<LandmarkSample> frames,
  int slot,
) {
  final n = frames.length;
  final step = (frames.last.timestampMs - frames.first.timestampMs) / (n - 1);
  final grace = math.max(350.0, 3 * step);
  final seen = hands.nonNulls.length;
  var from = n, to = -1;
  var excess = 0.0;
  final wrist = 15 + slot;
  bool visible(List<double> p) =>
      p.length >= 4 && p[3] > .4 && p[1] <= 1 && p[0].isFinite;
  final first = hands.indexWhere((h) => h != null),
      last = hands.lastIndexWhere((h) => h != null);
  // A flickering detector cannot establish a track by interpolation alone.
  if (first >= last || (last - first > 4 && seen * 2 < last - first + 1)) {
    return (bridged: false, excess: 0.0, from: n, to: -1);
  }
  var bridged = false;
  for (var i = 0; i < n;) {
    if (hands[i] != null) {
      i++;
      continue;
    }
    final start = i;
    while (i < n && hands[i] == null) {
      i++;
    }
    final left = start > 0 ? start - 1 : i;
    final right = i < n ? i : left;
    // One normal interval separates adjacent sightings even with no misses.
    final span = left == right
        ? frames[math.min(i, n - 1)].timestampMs -
              frames[math.max(start - 1, 0)].timestampMs
        : frames[right].timestampMs - frames[left].timestampMs - step;
    if (left != right && span > 1250) continue;
    // A hand entering the picture late with uninterrupted tracking is not a dropout.
    if (start == 0 &&
        span > grace &&
        (n - first - seen) * step <= grace &&
        !frames
            .take(i)
            .any(
              (f) =>
                  frames[i].timestampMs - f.timestampMs >= grace &&
                  visible(f.pose[wrist]),
            )) {
      continue;
    }
    final a = hands[left]!, b = hands[right]!;
    final l = frames[left].pose[wrist], r = frames[right].pose[wrist];
    for (var j = start; j < i; j++) {
      final elapsed = frames[j].timestampMs - frames[left].timestampMs;
      final weight = left == right
          ? 0.0
          : elapsed / (frames[right].timestampMs - frames[left].timestampMs);
      // Follow the pose wrist's deviation from the chord, never its depth or hand shape.
      final p = frames[j].pose[wrist];
      final tracked = visible(p) && visible(l) && visible(r);
      if (left == right &&
          elapsed.abs() > grace &&
          (!tracked || elapsed.abs() > 1250)) {
        continue;
      }
      final delta = [
        for (var d = 0; d < 2; d++)
          tracked ? p[d] - l[d] - (r[d] - l[d]) * weight : 0.0,
        0.0,
      ];
      hands[j] = [
        for (var k = 0; k < 21; k++)
          [
            for (var d = 0; d < 3; d++)
              a[k][d] + (b[k][d] - a[k][d]) * weight + delta[d],
          ],
      ];
      if (tracked) {
        from = math.min(from, j);
        to = math.max(to, j);
      }
      if (left != right) excess = math.max(excess, span - grace);
      bridged = true;
    }
  }
  return (bridged: bridged, excess: excess, from: from, to: to);
}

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
  final wrists = <List<double>>[], palms = <double>[];
  for (final f in clip.frames) {
    for (final h in f.hands) {
      if (h == null ||
          h.length != 21 ||
          !h.every((p) => p.take(3).every((v) => v.isFinite))) {
        continue;
      }
      wrists.add([h[0][0] * clip.aspect, h[0][1]]);
      palms.add(
        math.sqrt(
          math.pow((h[9][0] - h[0][0]) * clip.aspect, 2) +
              math.pow(h[9][1] - h[0][1], 2) +
              math.pow((h[9][2] - h[0][2]) * clip.aspect, 2),
        ),
      );
    }
  }
  palms.sort();
  final fallbackAnchor = [
    for (var d = 0; d < 2; d++)
      wrists.fold<double>(0, (sum, p) => sum + p[d]) /
          math.max(1, wrists.length),
  ];
  final fallbackWidth = math.max(
    .001,
    (palms.isEmpty ? .07 : palms[palms.length ~/ 2]) * 5,
  );
  final shoulders = <double>[];
  final poseValid = <bool>[];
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
  final anchors = <List<double>>[];
  final widths = <double>[];
  for (var t = 0; t < size; t++) {
    final frame = clip.frames[t];
    if (!frame.timestampMs.isFinite ||
        (t > 0 && frame.timestampMs <= clip.frames[t - 1].timestampMs)) {
      invalid = true;
    }
    if (frame.hands.length != 2 || frame.pose.length != 33) {
      throw const FormatException('Invalid landmark shape');
    }
    for (final p in frame.pose) {
      if (p.length < 4 || (p[3] > .4 && !point(p))) {
        invalid = true;
      }
    }
    final a = frame.pose[11], b = frame.pose[12];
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
    if (goodPose) shoulders.add(width);
    final anchor = goodPose
        ? [(ax[0] + bx[0]) / 2, (ax[1] + bx[1]) / 2]
        : [
            reflect ? clip.aspect - fallbackAnchor[0] : fallbackAnchor[0],
            fallbackAnchor[1],
          ];
    anchors.add(anchor);
    widths.add(goodPose ? width : fallbackWidth);
  }
  // Hold a shoulder frame across short detector gaps without counting it as observed.
  var shoulderAnchored = true;
  for (var i = 0; i < size;) {
    if (poseValid[i]) {
      i++;
      continue;
    }
    final start = i;
    while (i < size && !poseValid[i]) {
      i++;
    }
    final held = start > 0 ? start - 1 : i;
    if (i - start > 3 || held == size) {
      shoulderAnchored = false;
      continue;
    }
    for (var j = start; j < i; j++) {
      anchors[j] = anchors[held];
      widths[j] = widths[held];
    }
  }
  final hands = [
    for (var s = 0; s < 2; s++)
      [for (final frame in clip.frames) frame.hands[swap ? 1 - s : s]],
  ];
  var bridgedHands = false;
  var from = size, to = -1;
  var excess = 0.0;
  for (final (s, track) in hands.indexed) {
    for (var t = 0; t < size; t++) {
      final h = track[t];
      if (h != null && (h.length != 21 || !h.every(point))) {
        invalid = true;
        track[t] = null;
      }
    }
    final bridge = _bridgeHands(track, clip.frames, swap ? 1 - s : s);
    bridgedHands |= bridge.bridged;
    from = math.min(from, bridge.from);
    to = math.max(to, bridge.to);
    excess = math.max(excess, bridge.excess);
  }
  bool observed(int t, int s) => clip.frames[t].hands[swap ? 1 - s : s] != null;
  for (var t = 0; t < size; t++) {
    final frame = clip.frames[t], offset = t * 134;
    final nose = frame.pose[0], anchor = anchors[t], width = widths[t];
    void put(int d, double v) {
      values[offset + d] = v;
      mask[offset + d] = v.isFinite ? 1 : 0;
    }

    for (var s = 0; s < 2; s++) {
      final hand = hands[s][t];
      put(132 + s, observed(t, s) ? 0.4 : 0);
      if (hand == null) continue;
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
      for (var d = 0; d < 2; d++) {
        put(126 + s * 2 + d, (wrist[d] - anchor[d]) / width * 0.65);
      }
    }
    if (poseValid[t] && point(nose) && nose.length >= 4 && nose[3] > 0.4) {
      final n = xy(nose);
      for (var d = 0; d < 2; d++) {
        put(130 + d, (n[d] - anchor[d]) / width * 0.2);
      }
    }
  }
  final features = Float32List(frames * 134)
        ..fillRange(0, frames * 134, double.nan),
      sampledMask = List<int>.filled(frames * 134, 0),
      timestamps = <double>[];
  // Use the same visible interval as the web extractor, keeping interior gaps.
  bool visible(LandmarkSample sample) => sample.hands.any((h) => h != null);
  var start = clip.frames.indexWhere(visible);
  var end = clip.frames.lastIndexWhere(visible);
  if (start >= end) {
    invalid = true;
    start = 0;
    end = size - 1;
  }
  final first = clip.frames[start].timestampMs,
      duration = clip.frames[end].timestampMs - first,
      sourceFrames = end - start + 1;
  // Only pose-backed geometry can extend beyond the ordinary segmentation padding.
  final lo = start > 1 ? math.min(start, from) : start;
  final hi = size - end > 3 ? math.max(end, to) : end;
  for (var t = 0; t < frames; t++) {
    // Match the index grid of D1 extraction, including irregular source timestamps.
    final index = lo + t * (hi - lo) / (frames - 1);
    final left = index.floor(), right = index.ceil(), fraction = index - left;
    final ms =
        clip.frames[left].timestampMs +
        fraction *
            (clip.frames[right].timestampMs - clip.frames[left].timestampMs);
    timestamps.add((ms * 1000).roundToDouble() / 1000);
    for (var d = 0; d < 134; d++) {
      final a = left * 134 + d, b = right * 134 + d, target = t * 134 + d;
      if (mask[a] == 1 && mask[b] == 1) {
        features[target] = values[a] * (1 - fraction) + values[b] * fraction;
        sampledMask[target] = 1;
      }
    }
  }
  final gaps = <double>[0, 0];
  for (var s = 0; s < 2; s++) {
    var previous = first;
    for (var t = start; t <= end; t++) {
      if (observed(t, s)) {
        gaps[s] = math.max(gaps[s], clip.frames[t].timestampMs - previous);
        previous = clip.frames[t].timestampMs;
      }
    }
    gaps[s] = math.max(gaps[s], first + duration - previous);
  }
  final fps = (sourceFrames - 1) * 1000 / duration;
  shoulders.sort();
  return NormalizedClip(
    shoulderAnchored: shoulderAnchored,
    bridgedHands: bridgedHands,
    // A further 500 ms of missing motion costs about 9% of the score.
    bridgeCredit: 1 / (1 + excess / 5000),
    wristPalm:
        .13 *
        fallbackWidth /
        (shoulders.isEmpty ? fallbackWidth : shoulders[shoulders.length ~/ 2]),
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
      sourceFrames: sourceFrames,
      durationMs: duration,
      fps: fps,
      poseCoverage:
          poseValid.getRange(start, end + 1).where((v) => v).length /
          sourceFrames,
      maxHandGapMs: gaps,
    ),
  );
}
