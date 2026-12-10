import 'dart:math' as math;

import 'template.dart';
import 'quality.dart';

const defaultScoreScale = .24;
const restWristY = .75;
const _minRestGap = 4;
const _minJointEvidence = .33;
// Dropping rest frames also drops their protection against wrong signs, so a
// cropped comparison needs stronger evidence (mirrors apps/website matcher.ts).
const _minCroppedJointEvidence = .45;
const _stillWindowMotion = .15;
const _stillWindowMinShape = .6;

/// Observed wrists below seated signing space; detector dropouts are not rest.
bool hasRestPose(NormalizedClip clip) {
  var rest = 0;
  for (var t = 0; t < clip.frames; t++) {
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2 + 1;
      if (clip.mask[i] == 1 && clip.features[i] >= restWristY) {
        rest++;
        break;
      }
    }
  }
  return rest >= clip.frames * .1;
}

/// Inclusive windows, matching CAMSCORE's whole span and signing repetitions.
List<(int, int)>? signingWindows(NormalizedClip reference) {
  final n = reference.frames;
  final state = List.generate(n, (t) {
    var seen = false;
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2 + 1;
      if (reference.mask[i] == 1) {
        if (reference.features[i] < restWristY) return 'view';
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

NormalizedClip repairHandGaps(NormalizedClip q) {
  final features = List<double>.from(q.features), mask = List<int>.from(q.mask);
  final limit = math.max(600, q.capture.durationMs * .25);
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
        features[t * 134 + 132 + h] = mask[t * 134 + h * 63 + 27] == 1 ? .4 : 0;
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
  NormalizedClip reference,
) {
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
      frames: q.frames,
      maxRun: 2,
      queryMask: q.mask,
      referenceMask: mask,
    );
  }

  final handShape = math.exp(-distance(0, 126) / .2),
      pathShape = math.exp(-distance(126, 130) / .3),
      speedRatio = query.capture.durationMs / reference.capture.durationMs,
      tempo = math.exp(-math.log(speedRatio).abs() * .35);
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

  var height = 0.0, size = 0.0, n = 0;
  for (var t = 0; t < query.frames; t++) {
    for (var h = 0; h < 2; h++) {
      final i = t * 134 + 126 + h * 2;
      if (query.mask[i] == 1 && reference.mask[i] == 1) {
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
    if (n > 0 && query.capture.poseCoverage >= .8)
      'heightOffset': height / n / .65,
    if (n > 0 && query.capture.poseCoverage >= .8) 'sizeOffset': size / n / .65,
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
  MatchResult bad(String reason) => MatchResult(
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
  for (var i = 0; i < query.frames; i++) {
    if (!query.timestampsMs[i].isFinite ||
        (i > 0 && query.timestampsMs[i] <= query.timestampsMs[i - 1])) {
      return bad('INVALID_INPUT');
    }
  }
  final windows =
      hasRestPose(query) ||
          query.capture.durationMs >= .8 * reference.capture.durationMs
      ? null
      : signingWindows(reference);
  MatchResult score(
    NormalizedClip r, {
    double minJoint = _minJointEvidence,
    double minShape = 0,
  }) => _scoreAgainst(
    query,
    r,
    template,
    minJoint: minJoint,
    minShape: minShape,
    band: band,
    maxRun: maxRun,
    scoreScale: scoreScale,
    missingPenalty: missingPenalty,
    qualityPolicy: qualityPolicy,
  );
  if (windows == null || windows.isEmpty) return score(reference);
  MatchResult? best;
  for (final window in windows) {
    final still =
        windowMotion(reference, window.$1, window.$2) < _stillWindowMotion;
    final current = score(
      cropReference(reference, window),
      minJoint: _minCroppedJointEvidence,
      minShape: still ? _stillWindowMinShape : 0,
    );
    if (best == null || current.score > best.score) best = current;
  }
  return best!;
}

MatchResult _scoreAgainst(
  NormalizedClip query,
  NormalizedClip reference,
  SignTemplate template, {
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
  final assessment = assessQuality(
    query,
    reference,
    template,
    policy: qualityPolicy,
  );
  // Fast subsecond spans need stronger geometry evidence, like web.
  final effectiveDistance = assessment.quality.coverage == 0
      ? double.infinity
      : distance;
  final components = measureComponents(query, reference);
  final phaseCap =
      math.min(components['start'] as double, components['end'] as double) < .75
      ? .69
      : 1.0;
  // Both shape and path must carry evidence after optional rest frames are removed.
  final hand = components['handShape'] as double;
  final path = components['pathShape'] as double;
  final cap = math.min(
    math.min(phaseCap, assessment.quality.scoreCap),
    hand < .2 ||
            hand < minShape ||
            math.sqrt(hand * path) < minJoint ||
            (components['visibility'] as double) < .5
        ? .49
        : 1.0,
  );
  final quality = assessment.quality;
  return MatchResult(
    components: components,
    distance: effectiveDistance,
    // Missing whole hands earn feedback; visible palms cannot hide absent fingers.
    score:
        effectiveDistance.isFinite &&
            !assessment.reasons.contains('HAND_COVERAGE')
        ? math.min(cap, componentScore(components, scale: scoreScale))
        : 0,
    quality: distance.isFinite
        ? MatchQuality(
            usable: quality.usable,
            scoreCap: cap,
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
