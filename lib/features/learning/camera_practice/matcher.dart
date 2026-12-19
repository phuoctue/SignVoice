import 'dart:math' as math;

import 'template.dart';
import 'quality.dart';

const defaultScoreScale = .24;
const restWristY = .75;
const _minRestGap = 4;
const _minJointEvidence = .33;
// Same calibrated confidence knee as web; this is a penalty, not a pass cutoff.
const _practiceJointConfidence = .69;
// Dropping rest frames also drops their protection against wrong signs, so a
// cropped comparison needs stronger evidence (mirrors apps/website matcher.ts).
const _minCroppedJointEvidence = .45;
const _stillWindowMotion = .15;
const _passiveWristMotion = .06;
const _stillWindowMinShape = .6;

/// The matcher this build ships. Submissions carry THIS value, never the server
/// policy's: the server answers 409 CAMERA_SCORER_MISMATCH ("reload") to a client
/// whose scorer is out of date. Bump with the matcher and CAMERA_SCORER_VERSION.
const cameraScorerVersion = 'landmark-dtw-v6';

// One-handed signs (mirrors apps/website matcher.ts): the signing hand carries
// all the evidence, so it must match well and be where the template makes it.
const signingSpaceY = .65;
const _hangingWristY = .6;
const _maxIncidentalFrames = 1;
const _minTrimmedFrames = 8;
const _minTrim = 2;
const _maxFilledGap = 8;
const _oneHandMinShape = .7;
const _oneHandMaxHeightOffset = .3;
// A resting hand moves like detector jitter (~.04); a signing hand clearly more.
const _oneHandActiveMotion = .08;
const _oneHandStillShape = .9;
const _oneHandStillRef = .05;
// A static sign (the whole template barely moves; a still phase of a moving
// sign does not count) has no raise to prove intent: with a
// proven height and a held pose a fair shape is enough (real learners .8-.85).
const _oneHandStaticShape = .8;
const _oneHandMinMotionRatio = .5;
// Height needs frames in which the pose model saw the person; with too few,
// only a near-perfect shape may stand in for it.
const _oneHandMinPoseFrames = 3;
const _oneHandEdgeTarget = .9;

/// Observed wrists below seated signing space; detector dropouts are not rest.
bool hasRestPose(NormalizedClip clip, [double restY = restWristY]) {
  var rest = 0;
  for (var t = 0; t < clip.frames; t++) {
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2 + 1;
      if (clip.mask[i] == 1 && clip.features[i] >= restY) {
        rest++;
        break;
      }
    }
  }
  return rest >= clip.frames * .1;
}

/// Inclusive windows, matching CAMSCORE's whole span and signing repetitions.
List<(int, int)>? signingWindows(
  NormalizedClip reference, [
  double restY = restWristY,
]) {
  final n = reference.frames;
  final state = List.generate(n, (t) {
    var seen = false;
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2 + 1;
      if (reference.mask[i] == 1) {
        if (reference.features[i] < restY) return 'view';
        seen = true;
      }
    }
    return seen ? 'rest' : 'unknown';
  });
  final view = state.indexOf('view'), viewLast = state.lastIndexOf('view');
  if (view < 0) return null;
  int restIn(int a, int b) =>
      state.sublist(a, b).where((value) => value == 'rest').length;
  final first = restIn(0, view) >= 2 ? view : 0;
  final last = restIn(viewLast + 1, n) >= 2 ? viewLast : n - 1;
  final excursions = <(int, int)>[];
  var start = first, gap = 0, rest = 0;
  for (var t = first + 1; t <= last; t++) {
    if (state[t] == 'view') {
      if (gap >= _minRestGap && rest >= 2) {
        excursions.add((start, t - gap - 1));
        start = t;
      }
      gap = rest = 0;
    } else {
      gap++;
      if (state[t] == 'rest') rest++;
    }
  }
  excursions.add((start, last));
  (int, int) pad((int, int) w) =>
      (math.max(0, w.$1 - 1), math.min(n - 1, w.$2 + 1));
  final longest = excursions.map((w) => w.$2 - w.$1 + 1).reduce(math.max);
  final windows = [
    pad((first, last)),
    if (excursions.length > 1)
      ...excursions
          .where((w) => w.$2 - w.$1 + 1 >= math.max(5, .4 * longest))
          .map(pad),
  ].where((w) => w.$2 - w.$1 >= 4).toSet().toList();
  // Trimming less than a tenth is jitter, not a rest pose.
  return windows.length == 1 && windows[0].$2 - windows[0].$1 + 1 > .9 * n
      ? null
      : windows;
}

/// RMS spread of the observed wrist coordinates in frames a..b (inclusive).
double windowMotion(NormalizedClip clip, int a, int b) {
  var sum = 0.0, count = 0;
  for (var h = 0; h < 2; h++) {
    for (var d = 0; d < 2; d++) {
      final values = <double>[
        for (var t = a; t <= b; t++)
          if (clip.mask[t * 134 + 126 + h * 2 + d] == 1)
            clip.features[t * 134 + 126 + h * 2 + d],
      ];
      if (values.length < 3) continue;
      final mean = values.reduce((x, y) => x + y) / values.length;
      sum +=
          values.fold<double>(0, (acc, v) => acc + (v - mean) * (v - mean)) /
          values.length;
      count++;
    }
  }
  return count == 0 ? 0 : math.sqrt(sum / count);
}

/// Resample a window without inventing observations across masked coordinates.
NormalizedClip cropReference(NormalizedClip reference, (int, int) window) {
  final n = reference.frames, dims = reference.dimensions;
  final features = List<double>.filled(n * dims, double.nan);
  final mask = List<int>.filled(n * dims, 0);
  final timestamps = List<double>.filled(n, 0);
  for (var t = 0; t < n; t++) {
    final index = window.$1 + t * (window.$2 - window.$1) / (n - 1);
    final lo = math.min(n - 2, index.floor()), fraction = index - lo;
    timestamps[t] =
        reference.timestampsMs[lo] +
        fraction *
            (reference.timestampsMs[lo + 1] - reference.timestampsMs[lo]);
    for (var d = 0; d < dims; d++) {
      final x = lo * dims + d, y = x + dims, target = t * dims + d;
      if (d >= 132) {
        final near = fraction < .5 ? x : y;
        features[target] = reference.features[near];
        mask[target] = reference.mask[near];
      } else if (reference.mask[x] == 1 && reference.mask[y] == 1) {
        features[target] =
            reference.features[x] +
            (reference.features[y] - reference.features[x]) * fraction;
        mask[target] = 1;
      }
    }
  }
  final duration = timestamps.last - timestamps.first;
  final fps = (n - 1) * 1000 / duration;
  return NormalizedClip(
    frames: n,
    wristPalm: reference.wristPalm,
    shoulderAnchored: reference.shoulderAnchored,
    bridgedHands: reference.bridgedHands,
    bridgeCredit: reference.bridgeCredit,
    fps: fps,
    features: features,
    mask: mask,
    timestampsMs: timestamps,
    mirrored: reference.mirrored,
    dominantHand: reference.dominantHand,
    dominantHandAdapted: reference.dominantHandAdapted,
    capture: CaptureQuality(
      invalid: reference.capture.invalid,
      sourceFrames: reference.capture.sourceFrames,
      durationMs: duration,
      fps: fps,
      poseCoverage: reference.capture.poseCoverage,
      maxHandGapMs: reference.capture.maxHandGapMs,
    ),
  );
}

double dtwDistance(
  List<double> query,
  List<double> reference, {
  bool visibleHandsOnly = false,
  int frames = 32,
  int dimensions = 134,
  int band = 8,
  int? maxRun,
  double missingPenalty = .5,
  List<int>? queryMask,
  List<int>? referenceMask,
  List<bool>? referenceFaceOptional,
}) {
  if (frames < 2 ||
      frames > 128 ||
      dimensions != 134 ||
      query.length != frames * dimensions ||
      reference.length != query.length ||
      band < 0 ||
      band > 128 ||
      !missingPenalty.isFinite ||
      missingPenalty <= 0 ||
      (maxRun != null && (maxRun < 1 || maxRun > 128)) ||
      (referenceFaceOptional != null &&
          referenceFaceOptional.length != frames)) {
    return double.infinity;
  }
  for (final pair in [(query, queryMask), (reference, referenceMask)]) {
    final data = pair.$1, mask = pair.$2;
    if (mask != null && mask.length != data.length) {
      return double.infinity;
    }
    for (var k = 0; k < data.length; k++) {
      if ((mask != null && mask[k] != 0 && mask[k] != 1) ||
          ((mask == null || mask[k] == 1) && !data[k].isFinite)) {
        return double.infinity;
      }
    }
  }
  final states = maxRun == null ? 1 : 1 + 2 * maxRun,
      width = (frames + 1) * states;
  var previous = List<double>.filled(width, double.infinity);
  previous[0] = 0;
  double minimum(List<double> row, int col, [int from = 0, int? to]) {
    var value = double.infinity;
    for (var s = from; s < (to ?? states); s++) {
      value = math.min(value, row[col * states + s]);
    }
    return value;
  }

  for (var i = 0; i < frames; i++) {
    final current = List<double>.filled(width, double.infinity);
    for (
      var j = math.max(0, i - band);
      j <= math.min(frames - 1, i + band);
      j++
    ) {
      var sum = 0.0, count = 0;
      for (var d = 0; d < dimensions; d++) {
        final a = i * dimensions + d, b = j * dimensions + d;
        if (referenceMask != null && referenceMask[b] == 0) {
          continue;
        }
        if ((d == 130 || d == 131) &&
            referenceFaceOptional?[j] == true &&
            queryMask != null &&
            queryMask[a] == 0) {
          continue;
        }
        if (visibleHandsOnly &&
            d < 130 &&
            queryMask != null &&
            queryMask[a] == 0) {
          continue;
        }
        final delta = queryMask != null && queryMask[a] == 0
            ? missingPenalty
            : math.min((query[a] - reference[b]).abs(), 2.0);
        sum += delta * delta;
        count++;
      }
      final cost = count > 0 ? math.sqrt(sum / count) : double.infinity,
          cell = (j + 1) * states;
      if (maxRun == null) {
        current[cell] =
            cost + math.min(previous[j + 1], math.min(current[j], previous[j]));
      } else {
        current[cell] = cost + minimum(previous, j);
        current[cell + 1] =
            cost +
            math.min(previous[cell], minimum(previous, j + 1, 1 + maxRun));
        current[cell + 1 + maxRun] =
            cost +
            math.min(current[j * states], minimum(current, j, 1, 1 + maxRun));
        for (var k = 2; k <= maxRun; k++) {
          current[cell + k] = cost + previous[cell + k - 1];
          current[cell + maxRun + k] =
              cost + current[j * states + maxRun + k - 1];
        }
      }
    }
    previous = current;
  }
  return minimum(previous, frames) / frames;
}

NormalizedClip _clipWith(
  NormalizedClip c, {
  List<double>? features,
  List<int>? mask,
  List<double>? timestampsMs,
  double? fps,
  CaptureQuality? capture,
}) => NormalizedClip(
  frames: c.frames,
  wristPalm: c.wristPalm,
  shoulderAnchored: c.shoulderAnchored,
  bridgedHands: c.bridgedHands,
  bridgeCredit: c.bridgeCredit,
  fps: fps ?? c.fps,
  features: features ?? c.features,
  mask: mask ?? c.mask,
  timestampsMs: timestampsMs ?? c.timestampsMs,
  mirrored: c.mirrored,
  dominantHand: c.dominantHand,
  dominantHandAdapted: c.dominantHandAdapted,
  capture: capture ?? c.capture,
);

CaptureQuality _captureWith(
  CaptureQuality c, {
  int? sourceFrames,
  double? durationMs,
  List<double>? maxHandGapMs,
}) => CaptureQuality(
  invalid: c.invalid,
  sourceFrames: sourceFrames ?? c.sourceFrames,
  durationMs: durationMs ?? c.durationMs,
  fps: c.fps,
  poseCoverage: c.poseCoverage,
  maxHandGapMs: maxHandGapMs ?? c.maxHandGapMs,
);

/// Slot (0 left, 1 right) of the only hand that signs; null when both hands are
/// needed. The other hand never enters signing space in the template (it rests,
/// hangs, is undetected or passes by). Mirrors apps/website matcher.ts.
int? activeHandSlot(NormalizedClip reference) {
  final n = reference.frames;
  final raised = [for (var h = 0; h < 2; h++) _signingFrames(reference, h)];
  final most = math.max(raised[0], raised[1]),
      least = math.min(raised[0], raised[1]);
  if (most < math.max(3, n / 10) ||
      least > _maxIncidentalFrames * math.max(1, n ~/ 32)) {
    return null;
  }
  return raised[1] > raised[0] ? 1 : 0;
}

/// Copy with every coordinate of the other hand (shape, wrist) unobserved.
NormalizedClip keepHand(NormalizedClip clip, int hand) {
  final mask = List<int>.from(clip.mask), other = 1 - hand;
  for (var t = 0; t < clip.frames; t++) {
    final o = t * 134;
    for (var d = 0; d < 63; d++) {
      mask[o + other * 63 + d] = 0;
    }
    mask[o + 126 + other * 2] = mask[o + 127 + other * 2] = 0;
  }
  final gaps = List<double>.from(clip.capture.maxHandGapMs);
  gaps[other] = 0;
  return _clipWith(
    clip,
    mask: mask,
    capture: _captureWith(clip.capture, maxHandGapMs: gaps),
  );
}

/// The same performance seen in a mirror: hands swap, horizontal coordinates flip.
NormalizedClip mirrorClip(NormalizedClip clip) {
  final features = List<double>.filled(clip.features.length, 0);
  final mask = List<int>.filled(clip.mask.length, 0);
  for (var t = 0; t < clip.frames; t++) {
    final o = t * 134;
    for (var d = 0; d < 134; d++) {
      var source = d;
      var flip = false;
      if (d < 126) {
        source = (d < 63 ? 63 : 0) + d % 63;
        flip = d % 3 == 0;
      } else if (d < 130) {
        source = 126 + (d < 128 ? 2 : 0) + (d - 126) % 2;
        flip = d % 2 == 0;
      } else if (d == 130) {
        flip = true;
      } else if (d > 131) {
        source = d == 132 ? 133 : 132;
      }
      features[o + d] = flip
          ? -clip.features[o + source]
          : clip.features[o + source];
      mask[o + d] = clip.mask[o + source];
    }
  }
  final gaps = [clip.capture.maxHandGapMs[1], clip.capture.maxHandGapMs[0]];
  return _clipWith(
    clip,
    features: features,
    mask: mask,
    capture: _captureWith(clip.capture, maxHandGapMs: gaps),
  );
}

/// Interpolates short interior dropouts of one hand (detector misses, not part
/// of the sign).
NormalizedClip fillHandGaps(NormalizedClip clip, int hand) {
  final n = clip.frames;
  final features = List<double>.from(clip.features),
      mask = List<int>.from(clip.mask);
  bool seen(int t) =>
      mask[t * 134 + 126 + hand * 2] == 1 &&
      mask[t * 134 + 127 + hand * 2] == 1 &&
      mask[t * 134 + hand * 63 + 27] == 1;
  var previous = -1;
  for (var t = 0; t < n; t++) {
    if (!seen(t)) continue;
    if (previous >= 0 &&
        t - previous > 1 &&
        t - previous - 1 <= _maxFilledGap) {
      for (var k = previous + 1; k < t; k++) {
        final weight = (k - previous) / (t - previous);
        for (final d in [
          for (var j = 0; j < 63; j++) hand * 63 + j,
          126 + hand * 2,
          127 + hand * 2,
        ]) {
          final a = previous * 134 + d, b = t * 134 + d;
          if (clip.mask[a] == 0 || clip.mask[b] == 0) continue;
          features[k * 134 + d] =
              features[a] + (features[b] - features[a]) * weight;
          mask[k * 134 + d] = 1;
        }
      }
    }
    previous = t;
  }
  return _clipWith(clip, features: features, mask: mask);
}

/// Drops the leading and trailing frames in which the kept hand is not seen.
NormalizedClip trimToHand(NormalizedClip clip, int hand) {
  final n = clip.frames;
  bool seen(int t) =>
      clip.mask[t * 134 + 126 + hand * 2] == 1 &&
      clip.mask[t * 134 + 127 + hand * 2] == 1;
  var first = 0, last = n - 1;
  while (first < n && !seen(first)) {
    first++;
  }
  while (last > first && !seen(last)) {
    last--;
  }
  if (last - first + 1 < _minTrimmedFrames ||
      (first < _minTrim && n - 1 - last < _minTrim)) {
    return clip;
  }
  final cropped = cropReference(clip, (first, last));
  var run = 0, longest = 0;
  for (var t = first; t <= last; t++) {
    run = seen(t) ? 0 : run + 1;
    longest = math.max(longest, run);
  }
  final spacing =
      (clip.timestampsMs[last] - clip.timestampsMs[first]) /
      math.max(1, last - first);
  final gaps = List<double>.from(clip.capture.maxHandGapMs);
  gaps[hand] = math.min(gaps[hand], longest * spacing);
  return _clipWith(
    cropped,
    fps: clip.fps,
    capture: _captureWith(
      clip.capture,
      maxHandGapMs: gaps,
      durationMs: cropped.capture.durationMs,
      sourceFrames: math.max(
        0,
        (clip.capture.sourceFrames * (last - first) / (n - 1)).round(),
      ),
    ),
  );
}

/// Signing windows of a one-handed reference: frames before the hand is first
/// seen and after it is last seen carry no evidence; with [trimRest] a hand
/// hanging at the start or end is trimmed up to halfway between its apex and
/// the signing-space line.
List<(int, int)>? handWindows(NormalizedClip reference, bool trimRest) {
  final n = reference.frames;
  final ys = <double>[], index = <int>[];
  for (var t = 0; t < n; t++) {
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2 + 1;
      if (reference.mask[i] == 1) {
        ys.add(reference.features[i]);
        index.add(t);
        break;
      }
    }
  }
  if (ys.isEmpty) return null;
  final lo = index.first, hi = index.last;
  final apex = ys.reduce(math.min);
  final rest = trimRest && apex < signingSpaceY
      ? signingWindows(reference, apex + (signingSpaceY - apex) / 2)
      : null;
  final windows = rest != null && rest.isNotEmpty ? [...rest] : [(0, n - 1)];
  final (a, b) = windows.first;
  windows[0] = (
    rest == null || ys.first < _hangingWristY ? lo : math.max(a, lo),
    rest == null || ys.last < _hangingWristY ? hi : math.min(b, hi),
  );
  final whole =
      windows.length == 1 && windows[0].$2 - windows[0].$1 + 1 > .9 * n;
  return whole || windows[0].$2 - windows[0].$1 < 4 ? null : windows;
}

class MatchResult {
  const MatchResult({
    required this.distance,
    required this.score,
    required this.quality,
    required this.reasons,
    this.components = const {},
  });
  final Map<String, dynamic> components;
  final double distance, score;
  final MatchQuality quality;
  final List<String> reasons;
  bool passed(double threshold) =>
      quality.usable &&
      reasons.isEmpty &&
      distance.isFinite &&
      score.isFinite &&
      threshold.isFinite &&
      threshold >= 0 &&
      threshold <= 1 &&
      score >= threshold;
}

/// Wider distance tolerance; capture and identity caps are applied separately.
double componentScore(
  Map<String, dynamic> components, {
  double scale = defaultScoreScale,
}) {
  final hand = (components['handShape'] as num).toDouble(),
      path = (components['pathShape'] as num).toDouble(),
      tempo = (components['tempo'] as num).toDouble(),
      visibility =
          ((components['scoringVisibility'] ?? components['visibility']) as num)
              .toDouble();
  final values = [hand, path, tempo, visibility];
  if (![...values, scale].every((v) => v.isFinite) ||
      scale <= 0 ||
      values.any((v) => v < 0 || v > 1)) {
    return 0;
  }
  final exponent = .5 * defaultScoreScale / scale;
  return (.4 * math.pow(hand, exponent) +
          .4 * math.pow(path, exponent) +
          .2 * tempo) *
      (.9 + .1 * visibility);
}

double _motionAgreement(
  NormalizedClip q,
  NormalizedClip r, [
  double minAmplitude = 0,
  bool reverse = false,
  int? lag,
]) {
  var dot = 0.0, qnorm = 0.0, rnorm = 0.0;
  final offset = lag ?? 0;
  final start = math.max(0, -offset),
      end = math.min(q.frames, q.frames - offset);
  for (var d = 0; d < 130; d++) {
    var qa = 0.0, ra = 0.0, count = 0;
    for (var t = start; t < end; t++) {
      final i = t * 134 + d;
      final j = reverse ? (r.frames - 1 - t) * 134 + d : i + offset * 134;
      if (q.mask[i] == 1 && r.mask[j] == 1) {
        qa += q.features[i];
        ra += r.features[j];
        count++;
      }
    }
    // Chance correlations grow as shared observations disappear.
    if (lag != null && count < 3) continue;
    qa /= math.max(1, count);
    ra /= math.max(1, count);
    final weight = lag == null ? 1.0 : math.min(1.0, math.sqrt(count / 20));
    for (var t = start; t < end; t++) {
      final i = t * 134 + d;
      final j = reverse ? (r.frames - 1 - t) * 134 + d : i + offset * 134;
      if (q.mask[i] == 1 && r.mask[j] == 1) {
        final a = q.features[i] - qa, b = r.features[j] - ra;
        dot += a * b * weight;
        qnorm += a * a;
        rnorm += b * b;
      }
    }
  }
  return qnorm > 1e-20 &&
          rnorm > 1e-20 &&
          qnorm / rnorm >= minAmplitude * minAmplitude
      ? dot / math.sqrt(qnorm * rnorm)
      : 0;
}

NormalizedClip repairHandGaps(NormalizedClip q) {
  final features = List<double>.from(q.features), mask = List<int>.from(q.mask);
  final limit = math.max(600, q.capture.durationMs * .3);
  for (var d = 0; d < 130; d++) {
    var left = -1;
    for (var t = 0; t <= q.frames; t++) {
      if (t < q.frames && q.mask[t * 134 + d] == 0) continue;
      final right = t < q.frames ? t : -1;
      final start = left + 1, end = t - 1;
      final a = left >= 0 ? left : right, b = right >= 0 ? right : left;
      if (a >= 0 &&
          end >= start &&
          q.timestampsMs[end] -
                  q.timestampsMs[start] +
                  q.capture.durationMs / (q.frames - 1) <=
              limit) {
        for (var k = start; k <= end; k++) {
          final weight = a == b ? 0.0 : (k - a) / (b - a);
          features[k * 134 + d] =
              features[a * 134 + d] * (1 - weight) +
              features[b * 134 + d] * weight;
          mask[k * 134 + d] = 1;
        }
      }
      left = t;
    }
  }
  return NormalizedClip(
    frames: q.frames,
    fps: q.fps,
    features: features,
    mask: mask,
    timestampsMs: q.timestampsMs,
    mirrored: q.mirrored,
    dominantHand: q.dominantHand,
    dominantHandAdapted: q.dominantHandAdapted,
    capture: q.capture,
  );
}

// Apply the same comparison frame to live landmarks and legacy D1 templates.
({NormalizedClip query, NormalizedClip reference}) comparisonFrame(
  NormalizedClip query,
  NormalizedClip reference,
) {
  NormalizedClip canonical(NormalizedClip clip) {
    final features = List<double>.from(clip.features),
        mask = List<int>.from(clip.mask),
        center = [0.0, 0.0],
        counts = [0, 0];
    for (var t = 0; t < clip.frames; t++) {
      for (var h = 0; h < 2; h++) {
        for (var d = 0; d < 2; d++) {
          final i = t * 134 + 126 + h * 2 + d;
          if (mask[i] == 1) {
            center[d] += features[i];
            counts[d]++;
          }
        }
      }
    }
    for (var d = 0; d < 2; d++) {
      center[d] /= math.max(1, counts[d]);
    }
    var energy = 0.0, count = 0;
    for (var t = 0; t < clip.frames; t++) {
      for (var d = 126; d < 130; d++) {
        final i = t * 134 + d;
        if (mask[i] == 1) {
          features[i] -= center[d % 2];
          energy += features[i] * features[i];
          count++;
        }
      }
    }
    final extent = math.max(.02, math.sqrt(energy / math.max(1, count)));
    for (var t = 0; t < clip.frames; t++) {
      for (var h = 0; h < 2; h++) {
        features[t * 134 + 132 + h] = mask[t * 134 + h * 63 + 27] == 1
            ? (clip.bridgedHands ? clip.features[t * 134 + 132 + h] : .4)
            : 0;
      }
      for (var d = 126; d < 130; d++) {
        features[t * 134 + d] = features[t * 134 + d] / extent * .15;
      }
      mask[t * 134 + 130] = mask[t * 134 + 131] = 0;
    }
    return NormalizedClip(
      frames: clip.frames,
      fps: clip.fps,
      features: features,
      mask: mask,
      timestampsMs: clip.timestampsMs,
      mirrored: clip.mirrored,
      dominantHand: clip.dominantHand,
      dominantHandAdapted: clip.dominantHandAdapted,
      capture: clip.capture,
    );
  }

  final q = canonical(query), r = canonical(reference);
  var dot = 0.0, cross = 0.0;
  for (var t = 0; t < q.frames; t++) {
    for (var h = 0; h < 2; h++) {
      for (var j = 1; j < 21; j++) {
        final i = t * 134 + h * 63 + j * 3;
        if (q.mask[i] == 1 &&
            q.mask[i + 1] == 1 &&
            r.mask[i] == 1 &&
            r.mask[i + 1] == 1) {
          dot +=
              q.features[i] * r.features[i] +
              q.features[i + 1] * r.features[i + 1];
          cross +=
              q.features[i] * r.features[i + 1] -
              q.features[i + 1] * r.features[i];
        }
      }
    }
  }
  final angle = math.atan2(cross, dot).clamp(-math.pi / 12, math.pi / 12),
      c = math.cos(angle),
      sn = math.sin(angle);
  for (var t = 0; t < q.frames; t++) {
    for (final i in [
      for (var h = 0; h < 2; h++)
        for (var j = 0; j < 21; j++) t * 134 + h * 63 + j * 3,
      t * 134 + 126,
      t * 134 + 128,
    ]) {
      final x = q.features[i], y = q.features[i + 1];
      q.features[i] = x * c - y * sn;
      q.features[i + 1] = x * sn + y * c;
    }
  }
  return (query: q, reference: r);
}

Map<String, dynamic> measureComponents(
  NormalizedClip query,
  NormalizedClip reference, {
  bool oneHand = false,
  bool observedOnly = false,
}) {
  final pair = comparisonFrame(query, reference),
      q = pair.query,
      r = pair.reference;
  double distance(int start, int end) {
    final mask = [
      for (var i = 0; i < r.mask.length; i++)
        i % 134 >= start && i % 134 < end
            ? r.mask[i]
            : (i % 134 >= 132 ? 1 : 0),
    ];
    return dtwDistance(
      q.features,
      r.features,
      visibleHandsOnly: observedOnly,
      frames: q.frames,
      maxRun: 2,
      queryMask: q.mask,
      referenceMask: mask,
    );
  }

  final handShape = math.exp(-distance(0, 126) / .2),
      pathShape = math.exp(-distance(126, 130) / .3),
      speedRatio = query.capture.durationMs / reference.capture.durationMs,
      tempo = math.exp(
        -math.max(0, math.log(speedRatio).abs() - math.log(2.5)) * .35,
      );
  final visibility = <double>[];
  var totalPresent = 0, totalRequired = 0;
  for (var h = 0; h < 2; h++) {
    var present = 0, required = 0;
    for (var t = 0; t < q.frames; t++) {
      if (r.mask[t * 134 + h * 63 + 27] == 1) {
        required++;
        if (q.mask[t * 134 + h * 63 + 27] == 1) present++;
      }
    }
    totalPresent += present;
    totalRequired += required;
    visibility.add(required > 0 ? present / required : 1);
  }
  double edge(int t) {
    var sum = 0.0, n = 0;
    for (var d = 0; d < 130; d++) {
      final i = t * 134 + d;
      if (q.mask[i] == 1 && r.mask[i] == 1) {
        sum += math.pow(q.features[i] - r.features[i], 2);
        n++;
      }
    }
    return n > 0 ? math.exp(-math.sqrt(sum / n) / defaultScoreScale) : 0;
  }

  // One-handed: height is read from the frames whose nose was seen (pose
  // visible), or from all frames when only the face is occluded and the
  // shoulders are seen.
  var height = 0.0, size = 0.0, n = 0, posed = 0;
  for (var t = 0; t < query.frames; t++) {
    posed += query.mask[t * 134 + 130];
  }
  final poseOnly =
      oneHand &&
      query.capture.poseCoverage < .8 &&
      posed >= _oneHandMinPoseFrames;
  final minPose = poseOnly ? 0.0 : .8,
      minN = oneHand ? _oneHandMinPoseFrames : 1;
  for (var t = 0; t < query.frames; t++) {
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2;
      if (query.mask[i] == 1 &&
          reference.mask[i] == 1 &&
          (!poseOnly || query.mask[t * 134 + 130] == 1)) {
        height += query.features[i + 1] - reference.features[i + 1];
        size +=
            math.sqrt(
              math.pow(query.features[i], 2) +
                  math.pow(query.features[i + 1], 2),
            ) -
            math.sqrt(
              math.pow(reference.features[i], 2) +
                  math.pow(reference.features[i + 1], 2),
            );
        n++;
      }
    }
  }
  return {
    'handShape': handShape.isFinite ? handShape : 0.0,
    'pathShape': pathShape.isFinite ? pathShape : 0.0,
    'tempo': tempo,
    'speedRatio': speedRatio,
    'visibility': visibility.reduce(math.min),
    'scoringVisibility': totalRequired > 0 ? totalPresent / totalRequired : 0.0,
    if (visibility[0] < .5) 'missingHand': 'left',
    if (visibility[0] >= .5 && visibility[1] < .5) 'missingHand': 'right',
    'start': edge(0),
    'end': edge(q.frames - 1),
    if (n >= minN && query.capture.poseCoverage >= minPose)
      'heightOffset': height / n / .65,
    if (n >= minN && query.capture.poseCoverage >= minPose)
      'sizeOffset': size / n / .65,
  };
}

MatchResult matchSign(
  NormalizedClip query,
  SignTemplate template, {
  int band = 8,
  int maxRun = 2,
  double scoreScale = defaultScoreScale,
  double missingPenalty = .5,
  QualityPolicy qualityPolicy = const QualityPolicy(),
}) {
  MatchResult bad(
    String reason, [
    Map<String, dynamic> components = const {},
  ]) => MatchResult(
    components: components,
    distance: double.infinity,
    score: 0,
    quality: const MatchQuality(usable: false),
    reasons: [reason],
  );
  late NormalizedClip reference;
  try {
    reference = decodeTemplate(template);
  } catch (_) {
    return bad('INVALID_TEMPLATE');
  }
  if (!scoreScale.isFinite || scoreScale <= 0 || maxRun < 1 || maxRun > 128) {
    return bad('INVALID_POLICY');
  }
  final c = query.capture;
  if (query.frames != reference.frames ||
      !query.fps.isFinite ||
      query.fps <= 0 ||
      query.timestampsMs.length != query.frames ||
      query.features.length != query.frames * 134 ||
      query.mask.length != query.features.length ||
      ![
        c.durationMs,
        c.fps,
        c.poseCoverage,
        ...c.maxHandGapMs,
      ].every((v) => v.isFinite)) {
    return bad('INVALID_INPUT');
  }
  for (var i = 0; i < query.mask.length; i++) {
    if ((query.mask[i] != 0 && query.mask[i] != 1) ||
        (query.mask[i] == 1 && !query.features[i].isFinite)) {
      return bad('INVALID_INPUT');
    }
  }
  for (var i = 0; i < query.frames; i++) {
    if (!query.timestampsMs[i].isFinite ||
        (i > 0 && query.timestampsMs[i] <= query.timestampsMs[i - 1])) {
      return bad('INVALID_INPUT');
    }
  }
  MatchResult oriented(
    NormalizedClip q,
    NormalizedClip r, {
    int? hand,
    NormalizedClip? observed,
    NormalizedClip? bridged,
    QualityPolicy? policy,
    bool staticSign = false,
  }) {
    final oneHand = hand != null;
    // Use trajectory agreement to recognize a complete one-hand demonstration.
    final full =
        hasRestPose(q, oneHand ? signingSpaceY : restWristY) ||
        (oneHand
            ? _motionAgreement(q, r) >= .9
            : q.capture.durationMs >= .8 * r.capture.durationMs);
    final windows = oneHand ? handWindows(r, !full) : signingWindows(r);
    // Moving through a static target keeps its held-shape identity floor.
    final floor = oneHand
        ? (staticSign ? _oneHandStaticShape : _oneHandMinShape)
        : 0.0;
    MatchResult score(
      NormalizedClip target,
      NormalizedClip evidence, {
      NormalizedClip? single,
      double minJoint = _minJointEvidence,
      double minShape = 0,
    }) => _scoreAgainst(
      single ?? q,
      target,
      template,
      observed: evidence,
      bridged: single ?? bridged ?? q,
      slot: hand,
      staticSign: staticSign,
      minJoint: minJoint,
      minShape: minShape,
      band: band,
      maxRun: maxRun,
      scoreScale: scoreScale,
      missingPenalty: missingPenalty,
      qualityPolicy: policy ?? qualityPolicy,
    );
    // A full capture may still contain just one repetition of a repeated sign.
    final repeated = !oneHand && full && windows != null && windows.length > 1;
    final spans = repeated ? signingWindows(q) : null;
    if (repeated && (spans?.length ?? 0) <= 1) {
      final span = spans?.firstOrNull;
      NormalizedClip fill(NormalizedClip clip) =>
          fillHandGaps(fillHandGaps(clip, 0), 1);
      final filled = fill(r);
      final trimmed = span != null ? cropReference(fill(q), span) : fill(q);
      final single = _clipWith(
        trimmed,
        fps: q.fps,
        capture: _captureWith(
          q.capture,
          durationMs: trimmed.capture.durationMs,
        ),
      );
      var best = score(r, r);
      for (final window in windows.skip(1)) {
        final target = cropReference(filled, window);
        final current = score(
          target,
          target,
          single: single,
          minJoint: _minCroppedJointEvidence,
          minShape: .65,
        );
        if (current.score > best.score) best = current;
      }
      return best;
    }
    if ((!oneHand && full) || windows == null || windows.isEmpty) {
      return score(r, observed ?? r, minShape: floor);
    }
    // One repetition or the whole span: the attempt follows the best match.
    MatchResult? best;
    for (final window in windows) {
      final still = windowMotion(r, window.$1, window.$2) < _stillWindowMotion;
      final cropped = cropReference(r, window);
      final current = score(
        cropped,
        observed == null ? cropped : cropReference(observed, window),
        minJoint: _minCroppedJointEvidence,
        minShape: math.max(floor, still ? _stillWindowMinShape : 0),
      );
      if (best == null || current.score > best.score) best = current;
    }
    return best!;
  }

  if (query.capture.durationMs < 250 ||
      query.capture.durationMs < qualityPolicy.minDurationMs) {
    return bad('TOO_SHORT');
  }
  final energy = _hasPartialPose(query)
      ? posedMotionEnergy(query)
      : motionEnergy(query);
  if (energy <= 1e-10) return bad('FROZEN_INPUT');

  // Reject a full reversal before either cropping or the other orientation can hide it.
  final mirrored = mirrorClip(query);
  final reverse = math.max(
    _motionAgreement(query, reference, 0, true),
    _motionAgreement(mirrored, reference, 0, true),
  );
  if (reverse > .98) {
    // A nearly reversed path must not override a better forward match.
    final forward = math.max(
      _motionAgreement(query, reference),
      _motionAgreement(mirrored, reference),
    );
    if ((reverse > 1 - 1e-10 && forward < 1 - 1e-10) ||
        reverse - forward > .03) {
      return bad('REVERSED_PHASE');
    }
  }
  final span = _visibleSpan(reference);
  if (span != null && _reversedSpan(query, mirrored, span)) {
    return bad('REVERSED_PHASE');
  }
  final trimmed = _trimIdle(query);
  if (trimmed.capture.durationMs < 250) return bad('TOO_SHORT');
  final failure = template.motion == 'dynamic'
      ? _motionFailure(query, mirrored, reference, span)
      : null;
  if (failure == 'FROZEN_INPUT') {
    // Keep actionable feedback when a required hand is entirely out of frame.
    if ((_handFrames(query, 0) == 0 || _handFrames(query, 1) == 0) &&
        activeHandSlot(reference) == null &&
        _supportHand(reference) == null) {
      return bad(
        'FROZEN_INPUT',
        measureComponents(query, reference, observedOnly: true),
      );
    }
    return bad('FROZEN_INPUT');
  }
  reference = _trimIdle(reference);
  final active = activeHandSlot(reference);
  final support = active == null ? _supportHand(reference) : null;
  final observed = active == null ? reference : keepHand(reference, active);
  final kept = active == null ? reference : fillHandGaps(observed, active);
  MatchResult? best;
  for (final attempt in [
    trimmed,
    trimmed == query ? mirrored : mirrorClip(trimmed),
  ]) {
    final own = active == null ? attempt : keepHand(attempt, active);
    var current = active == null
        ? oriented(attempt, reference)
        : oriented(
            trimToHand(own, active),
            kept,
            hand: active,
            observed: observed,
            bridged: trimToHand(fillHandGaps(own, active), active),
            policy: qualityPolicy.withoutPhaseChecks(),
            staticSign: motionEnergy(observed) < _oneHandActiveMotion,
          );
    if (active == null && support != null) {
      final primary = 1 - support;
      final seen =
          _handFrames(attempt, support) /
          math.max(1, _handFrames(reference, support));
      if (seen < .8) {
        final main = oriented(
          keepHand(attempt, primary),
          keepHand(reference, primary),
          policy: qualityPolicy.withoutPhaseChecks(),
          hand: primary,
        );
        final partial = _discounted(main, .9 + .1 * seen, 'SUPPORT_HAND');
        if (partial.score > current.score) current = partial;
      }
    }
    final direction =
        _motionAgreement(own, observed) -
        _motionAgreement(own, observed, 0, true);
    final scored = _discounted(
      current,
      math.max(.1, 1 + 2 * (direction + .3)),
      'FULL_DIRECTION',
    );
    if (scored.components.containsKey('missingHand')) {
      final missing = scored.components['missingHand'] == 'left' ? 0 : 1;
      if (active != null ||
          missing == support ||
          _handFrames(reference, missing) <= reference.frames / 2 ||
          _handFrames(attempt, missing) >=
              _handFrames(reference, missing) / 2) {
        scored.components.remove('missingHand');
      } else if (attempt != trimmed) {
        scored.components['missingHand'] =
            scored.components['missingHand'] == 'left' ? 'right' : 'left';
      }
    }
    if (best == null ||
        scored.score > best.score ||
        (scored.score == best.score &&
            scored.quality.usable &&
            !best.quality.usable)) {
      best = scored;
    }
  }
  // A wrong trajectory still deserves shape and path feedback.
  return failure == 'DIRECTION'
      ? _discounted(best!, 0, failure!)
      : _discounted(best!, query.bridgeCredit, 'HAND_GAP');
}

MatchResult _discounted(MatchResult r, double factor, String reason) =>
    factor >= 1
    ? r
    : MatchResult(
        score: r.score * factor,
        distance: r.distance,
        components: r.components,
        reasons: r.reasons,
        quality: MatchQuality(
          usable: r.quality.usable,
          scoreCap: r.quality.scoreCap,
          penaltyFactor: r.quality.penaltyFactor * factor,
          penalties: {...r.quality.penalties, reason}.toList(),
          coverage: r.quality.coverage,
          poseCoverage: r.quality.poseCoverage,
          fps: r.quality.fps,
          durationMs: r.quality.durationMs,
          motion: r.quality.motion,
          referenceMotion: r.quality.referenceMotion,
        ),
      );

int _signingFrames(NormalizedClip reference, int h) {
  var count = 0;
  for (var t = 0; t < reference.frames; t++) {
    final i = t * 134 + 126 + h * 2;
    if (reference.mask[i] == 1 &&
        reference.mask[i + 1] == 1 &&
        reference.features[i + 1] < signingSpaceY) {
      count++;
    }
  }
  return count;
}

// Dropouts can hide half a moving hand's path. Count brief appearances in signing space.
int? _supportHand(NormalizedClip reference) {
  final counts = [for (var h = 0; h < 2; h++) _handFrames(reference, h)];
  final motion = [
    for (var h = 0; h < 2; h++)
      windowMotion(keepHand(reference, h), 0, reference.frames - 1),
  ];
  for (var h = 0; h < 2; h++) {
    final other = 1 - h;
    if (counts[other] <= reference.frames / 2) continue;
    if (_signingFrames(reference, h) <= reference.frames / 8 ||
        (motion[h] < _passiveWristMotion && motion[h] < .6 * motion[other])) {
      return h;
    }
  }
  return null;
}

int _handFrames(NormalizedClip clip, int h) {
  var count = 0;
  for (var t = 0; t < clip.frames; t++) {
    count += clip.mask[t * 134 + h * 63 + 27];
  }
  return count;
}

// Only partial pose loss switches wrists between shoulder and hand coordinates.
bool _hasPartialPose(NormalizedClip clip) =>
    !clip.shoulderAnchored &&
    clip.capture.poseCoverage > 0 &&
    clip.capture.poseCoverage < 1;

({double wrist, double finger, bool measured}) _motionPeaks(
  NormalizedClip clip,
) {
  final mixedPose = _hasPartialPose(clip);
  var wrist = 0.0, finger = 0.0, measured = false;
  // D1 stores wrists in shoulder units (five palms) and each fingertip in its own palm units.
  for (var d = 0; d < 130; d++) {
    // Fingertips are landmarks 4, 8, 12, 16 and 20 in each 63-value hand.
    if (d < 126 && (d % 63 < 12 || d % 63 % 12 > 2)) continue;
    var start = 0, count = 0;
    var smooth = -1.0, sparse = 0.0;
    for (var t = 0; t <= clip.frames; t++) {
      final i = t * 134 + d;
      if (t < clip.frames &&
          clip.mask[i] != 0 &&
          !(d >= 126 && mixedPose && clip.mask[t * 134 + 130] == 0)) {
        count++;
        continue;
      }
      // Split only at unfilled gaps. Short strokes use up to half the run per average.
      final width = math.min(4, (t - start) ~/ 2);
      var sum = 0.0, low = double.infinity, high = double.negativeInfinity;
      for (var k = start; width > 0 && k < t; k++) {
        sum += clip.features[k * 134 + d];
        if (k - start >= width) sum -= clip.features[(k - width) * 134 + d];
        if (k - start + 1 < width) continue;
        low = math.min(low, sum);
        high = math.max(high, sum);
      }
      if (width > 0) {
        final peak = (high - low) / width;
        if (width > 1) {
          smooth = math.max(smooth, peak);
        } else {
          sparse = math.max(sparse, peak);
        }
      }
      start = t + 1;
    }
    // Use unsmoothed pairs only when no run supports averaging.
    final peak = smooth >= 0 ? smooth : sparse;
    if (d >= 126) {
      wrist = math.max(wrist, peak / (clip.wristPalm ?? .13));
    } else {
      finger = math.max(finger, peak / .15);
    }
    if (count >= 3) measured = true;
  }
  return (wrist: wrist, finger: finger, measured: measured);
}

// A noisy finger cannot substitute for a wrist stroke, or vice versa. A quarter
// of the dominant excursion still allows a smaller, single seated repetition.
String? _motionFailure(
  NormalizedClip query,
  NormalizedClip mirrored,
  NormalizedClip reference,
  NormalizedClip? span,
) {
  final expected = _motionPeaks(reference);
  // With mostly missing shoulder anchors, only local finger motion is reliable.
  final useWrist =
      expected.wrist >= expected.finger &&
      !(_hasPartialPose(query) && query.capture.poseCoverage < .5);
  final peak = useWrist ? expected.wrist : expected.finger;
  if (peak < .25) return null;
  final actual = _motionPeaks(query);
  final movement = useWrist ? actual.wrist : actual.finger;
  if (!actual.measured) return null;
  if (movement >= .25 * peak) {
    // Correlate signed displacements about each landmark's mean. Allow a
    // small phase offset for segmented captures.
    final lag = (query.frames / 8).round();
    bool follows(NormalizedClip target, List<int> shifts, double minimum) =>
        [query, mirrored].any(
          (q) => shifts.any(
            (shift) => _motionAgreement(q, target, 0, false, shift) >= minimum,
          ),
        );
    final near = [0, lag, -lag];
    // A slow capture can stop mid-phase. Require stronger agreement at a quarter-cycle shift.
    if (follows(reference, near, .25) ||
        follows(reference, [2 * lag, -2 * lag], .4)) {
      return null;
    }
    if (span != null && follows(span, near, .4)) return null;
    // A seated signer may show only the stroke, or one repetition.
    final hand = activeHandSlot(reference);
    final kept = hand == null
        ? reference
        : fillHandGaps(keepHand(reference, hand), hand);
    final windows = hand == null
        ? signingWindows(kept)
        : handWindows(kept, true);
    return windows != null &&
            windows.any(
              (window) => follows(cropReference(kept, window), near, .25),
            )
        ? null
        : 'DIRECTION';
  }
  // Gaps can hide the peak. Require a real stroke and a quarter of the template
  // amplitude on shared observations, with strong forward agreement.
  return movement < .12 ||
          math.max(
                _motionAgreement(query, reference, .25),
                _motionAgreement(mirrored, reference, .25),
              ) <
              .9
      ? 'FROZEN_INPUT'
      : null;
}

// Segmentation drops isolated edge detections in both playback directions.
NormalizedClip? _visibleSpan(NormalizedClip reference) {
  bool seen(int t) =>
      reference.mask[t * 134 + 126] != 0 || reference.mask[t * 134 + 128] != 0;
  var a = 0, b = reference.frames - 1;
  while (a < b && !(seen(a) && seen(a + 1))) {
    a++;
  }
  while (b > a && !(seen(b) && seen(b - 1))) {
    b--;
  }
  if (b - a + 1 < _minTrimmedFrames || (a == 0 && b == reference.frames - 1)) {
    return null;
  }
  return cropReference(reference, (a, b));
}

bool _reversedSpan(
  NormalizedClip query,
  NormalizedClip mirrored,
  NormalizedClip span,
) {
  final reverse = math.max(
    _motionAgreement(query, span, 0, true),
    _motionAgreement(mirrored, span, 0, true),
  );
  return reverse > .95 &&
      reverse -
              math.max(
                _motionAgreement(query, span),
                _motionAgreement(mirrored, span),
              ) >
          .03;
}

// Only remove quiet edges, never the hold between movements. Retain the camera cadence.
NormalizedClip _trimIdle(NormalizedClip clip) {
  final mixedPose = _hasPartialPose(clip);
  var first = clip.frames, last = 0;
  for (var t = 1; t < clip.frames; t++) {
    var sum = 0.0, count = 0;
    final skipWrists =
        mixedPose &&
        (clip.mask[t * 134 + 130] == 0 || clip.mask[(t - 1) * 134 + 130] == 0);
    for (var d = 0; d < (skipWrists ? 126 : 130); d++) {
      final i = t * 134 + d;
      if (clip.mask[i] == 1 && clip.mask[i - 134] == 1) {
        final delta = clip.features[i] - clip.features[i - 134];
        sum += delta * delta;
        count++;
      }
    }
    if (count == 0 || sum > count * .0002 * .0002) {
      first = math.min(first, t - 1);
      last = t;
    }
  }
  if (first >= last || (first < 2 && clip.frames - 1 - last < 2)) return clip;
  final cropped = cropReference(clip, (first, last));
  return _clipWith(
    cropped,
    fps: clip.fps,
    capture: _captureWith(clip.capture, durationMs: cropped.capture.durationMs),
  );
}

MatchResult _scoreAgainst(
  NormalizedClip query,
  NormalizedClip reference,
  SignTemplate template, {
  required NormalizedClip observed,
  required NormalizedClip bridged,
  required int? slot,
  required bool staticSign,
  required double minJoint,
  required double minShape,
  required int band,
  required int maxRun,
  required double scoreScale,
  required double missingPenalty,
  required QualityPolicy qualityPolicy,
}) {
  final pair = comparisonFrame(query, reference);
  final scoringQuery = pair.query, scoringReference = pair.reference;
  final repaired = repairHandGaps(scoringQuery);
  final distance = dtwDistance(
    repaired.features,
    scoringReference.features,
    visibleHandsOnly: true,
    frames: query.frames,
    band: band,
    maxRun: maxRun,
    missingPenalty: missingPenalty,
    queryMask: repaired.mask,
    referenceMask: scoringReference.mask,
    referenceFaceOptional: [
      for (var t = 0; t < reference.frames; t++)
        referenceHandNearFace(reference, t),
    ],
  );
  final oneHand = slot != null;
  final components = measureComponents(
    bridged,
    reference,
    oneHand: oneHand,
    observedOnly: true,
  );
  final forwardMotion = _motionAgreement(repaired, scoringReference, .45);
  final reverseMotion = _motionAgreement(repaired, scoringReference, 0, true);
  // A bounded dropout needs both observed geometry and matching motion.
  final gapLimit = math.max(600.0, query.capture.durationMs * .3);
  final visibility = components['visibility'] as double;
  var missingObservation = false;
  for (var i = 0; i < query.mask.length; i++) {
    if (query.mask[i] == 0 && i % 134 < 126 && reference.mask[i] == 1) {
      missingObservation = true;
      break;
    }
  }
  final coherentGap =
      visibility >= .7 &&
      missingObservation &&
      (components['handShape'] as double) >= .45 &&
      (components['pathShape'] as double) >= .5 &&
      query.capture.maxHandGapMs.reduce(math.max) <= gapLimit &&
      _motionAgreement(repaired, scoringReference) >= .9;
  final assessment = assessQuality(
    query,
    observed,
    template,
    policy: qualityPolicy,
    coherentGapMs: coherentGap ? gapLimit : null,
    coherentPhase:
        // Endpoint noise can waive a phase cap only when forward motion beats its reversal.
        (components['handShape'] as double) >= .8 &&
        (components['pathShape'] as double) >= .75 &&
        visibility >= .7 &&
        forwardMotion > math.max(0, reverseMotion),
  );
  // Fast subsecond spans need stronger geometry evidence, like web.
  final effectiveDistance = assessment.quality.coverage == 0
      ? double.infinity
      : distance;
  final penalties = [...assessment.quality.penalties];
  var factor = assessment.quality.penaltyFactor;
  void penalize(String reason, double value) {
    if (value < 1) {
      penalties.add(reason);
      factor *= math.max(0, value);
    }
  }

  final target = oneHand ? _oneHandEdgeTarget : .75;
  final start = math.min(1.0, (components['start'] as double) / target);
  final end = math.min(1.0, (components['end'] as double) / target);
  penalize(
    'DIRECTION',
    math.min(1.0, math.max(.1, 1 + 5 * (forwardMotion - reverseMotion + .7))),
  );
  penalize('ENDPOINTS', .8 + .2 * math.min(start, end));
  final height = components['heightOffset'];
  // Both shape and path must carry evidence after optional rest frames are removed.
  final hand = components['handShape'] as double;
  final path = components['pathShape'] as double;
  // A still hand (jitter only) or an unmeasurable height (no pose seen) leaves
  // a flat resting hand indistinguishable from the sign: only a near-perfect
  // shape counts.
  var posedFrames = 0;
  for (var t = 0; t < query.frames; t++) {
    posedFrames += query.mask[t * 134 + 130];
  }
  final activity =
      oneHand &&
          query.capture.poseCoverage < .8 &&
          posedFrames >= _oneHandMinPoseFrames
      ? posedMotionEnergy(query)
      : assessment.quality.motion;
  final stillHand = oneHand && activity < _oneHandActiveMotion;
  final blind = oneHand && height is! double;
  final heldStatic = stillHand && !blind && staticSign;
  // A moving sign needs a moving hand: jitter clears the old 0.2 x template motion floor.
  final floor = math.max(
    .2,
    heldStatic
        ? math.max(minShape, _oneHandStaticShape)
        : stillHand || blind
        ? math.max(minShape, _oneHandStillShape)
        : minShape,
  );
  penalize('HAND_SHAPE', math.min(1.0, math.pow(hand / floor, 8).toDouble()));
  if (oneHand && height is double) {
    penalize(
      'HAND_HEIGHT',
      math.min(
        1.0,
        math
            .pow(
              _oneHandMaxHeightOffset /
                  math.max(_oneHandMaxHeightOffset, height.abs()),
              2,
            )
            .toDouble(),
      ),
    );
  }
  // Missing frames suppress adjacent motion even when the observed wrists travel across signing space.
  final needsMotion =
      activity < _oneHandActiveMotion &&
      assessment.quality.referenceMotion > _oneHandStillRef &&
      activity < _oneHandMinMotionRatio * assessment.quality.referenceMotion &&
      (oneHand ||
          (template.motion == 'dynamic' &&
              windowMotion(query, 0, query.frames - 1) < _passiveWristMotion));
  if (needsMotion) {
    penalize(
      'MOTION',
      math.min(
        1.0,
        math
            .pow(
              activity /
                  (_oneHandMinMotionRatio * assessment.quality.referenceMotion),
              2,
            )
            .toDouble(),
      ),
    );
  }
  penalize(
    'JOINT_EVIDENCE',
    math.min(
      1.0,
      math
          .pow(
            math.sqrt(hand * path) /
                math.max(minJoint, _practiceJointConfidence),
            4,
          )
          .toDouble(),
    ),
  );
  if ((components['scoringVisibility'] as double? ?? visibility) < 1) {
    penalties.add('TRACKING_VISIBILITY');
  }
  penalize('VISIBILITY', .5 + .5 * math.min(1, visibility / .5));
  final quality = assessment.quality;
  var finalScore = quality.usable && effectiveDistance.isFinite
      ? componentScore(components, scale: scoreScale) * factor
      : 0.0;
  // Preserve previously sufficient observations while grading weaker evidence.
  // With two orientations, weak paths need corroborating shape or tracking evidence.
  final canPreserve =
      (oneHand ||
          forwardMotion >= .8 ||
          path >= .68 ||
          (path >= (query.bridgedHands ? .53 : .57) &&
              (hand >= .5 || visibility >= .8)) ||
          // Short captures and detector gaps can be a few samples out of phase with a single stroke.
          (minJoint == _minCroppedJointEvidence &&
              (query.capture.sourceFrames <= query.frames ||
                  query.bridgedHands) &&
              path >= .5 &&
              visibility >= .7 &&
              [1, -1].any(
                (sign) =>
                    _motionAgreement(
                      query,
                      reference,
                      .25,
                      false,
                      sign * (query.frames / 8).round(),
                    ) >=
                    .5,
              ))) &&
      quality.usable &&
      quality.penalties.every((p) => p == 'HAND_GAP') &&
      assessment.gapCredit > 0 &&
      query.capture.sourceFrames >= 6 &&
      (!oneHand ||
          height is! double ||
          height.abs() <= _oneHandMaxHeightOffset) &&
      !needsMotion;
  if (canPreserve) {
    var missing = false;
    for (var i = 0; i < bridged.mask.length; i++) {
      if (bridged.mask[i] == 0 && reference.mask[i] == 1 && i % 134 < 130) {
        missing = true;
        break;
      }
    }
    final originalComponents = missing
        ? measureComponents(bridged, reference, oneHand: oneHand)
        : components;
    final established =
        (originalComponents['handShape'] as double) >= floor &&
        (originalComponents['visibility'] as double) >= .5 &&
        math.sqrt(
              (originalComponents['handShape'] as double) *
                  (originalComponents['pathShape'] as double),
            ) >=
            minJoint;
    // Both hands corroborate a cropped stroke, so soften geometry loss after the stricter window checks.
    final endpoints = .85 + .075 * (start + end);
    final base =
        componentScore(originalComponents, scale: scoreScale) *
        (.9 + .1 * (originalComponents['visibility'] as double)) *
        endpoints;
    final evidence = !oneHand && minJoint == _minCroppedJointEvidence
        ? math.sqrt(base)
        : base;
    // Raw bridges pay separately for excess duration. Avoid squaring the same loss.
    final establishedScore =
        (query.bridgedHands
            ? math.sqrt(assessment.gapCredit)
            : assessment.gapCredit * assessment.gapCredit) *
        evidence;
    if (established && establishedScore > finalScore) {
      finalScore = establishedScore;
      penalties.add('ESTABLISHED_EVIDENCE');
    }
  }
  return MatchResult(
    components: components,
    distance: effectiveDistance,
    // Missing whole hands earn feedback; visible palms cannot hide absent fingers.
    score: finalScore,
    quality: distance.isFinite
        ? MatchQuality(
            usable: quality.usable,
            scoreCap: quality.scoreCap,
            penaltyFactor: componentScore(components, scale: scoreScale) > 0
                ? finalScore / componentScore(components, scale: scoreScale)
                : 0,
            penalties: penalties.toSet().toList(),
            coverage: quality.coverage,
            poseCoverage: quality.poseCoverage,
            fps: quality.fps,
            durationMs: quality.durationMs,
            motion: quality.motion,
            referenceMotion: quality.referenceMotion,
          )
        : const MatchQuality(usable: false),
    reasons: [
      ...assessment.reasons,
      if (!distance.isFinite) 'INVALID_DISTANCE',
    ],
  );
}
