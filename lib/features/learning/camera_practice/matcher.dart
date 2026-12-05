import 'dart:math' as math;

import 'template.dart';
import 'quality.dart';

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
            queryMask[a] == 0)
          continue;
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
  });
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

MatchResult matchSign(
  NormalizedClip query,
  SignTemplate template, {
  int band = 8,
  int maxRun = 2,
  double scoreScale = .2,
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
  final rawDistance = dtwDistance(
    query.features,
    reference.features,
    frames: query.frames,
    band: band,
    maxRun: maxRun,
    missingPenalty: missingPenalty,
    queryMask: query.mask,
    referenceMask: reference.mask,
    referenceFaceOptional: [
      for (var t = 0; t < reference.frames; t++)
        referenceHandNearFace(reference, t),
    ],
  );
  final repaired = repairHandGaps(query);
  final distance = dtwDistance(
    repaired.features,
    reference.features,
    visibleHandsOnly: true,
    frames: query.frames,
    band: band,
    maxRun: maxRun,
    missingPenalty: missingPenalty,
    queryMask: repaired.mask,
    referenceMask: reference.mask,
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
  final shortSpan =
      c.durationMs < 1000 && c.durationMs < .75 * reference.capture.durationMs;
  final calibrated =
      effectiveDistance +
      (shortSpan ? 7 : 3) *
          math.max(0, effectiveDistance - (shortSpan ? .04 : .06));
  final rawCalibrated =
      rawDistance +
      (shortSpan ? 7 : 3) * math.max(0, rawDistance - (shortSpan ? .04 : .06));
  final cap = math.exp(-rawCalibrated / scoreScale) < .7
      ? math.min(.49, assessment.quality.scoreCap)
      : assessment.quality.scoreCap;
  return MatchResult(
    distance: effectiveDistance,
    score: effectiveDistance.isFinite
        ? math.min(
            cap,
            math.exp(-calibrated / scoreScale) *
                (.95 + .05 * assessment.quality.coverage.clamp(0, 1)),
          )
        : 0,
    quality: distance.isFinite
        ? assessment.quality
        : const MatchQuality(usable: false),
    reasons: [
      ...assessment.reasons,
      if (!distance.isFinite) 'INVALID_DISTANCE',
    ],
  );
}
