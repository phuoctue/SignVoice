import 'dart:math' as math;

import 'template.dart';

class QualityPolicy {
  const QualityPolicy({
    this.minCoverage = .5,
    this.minPoseCoverage = 0,
    double? minFps,
    this.minDurationMs = 250,
    this.minSourceFrames = 4,
    double? maxGapMs,
    this.minMotion = .001,
    this.minMotionRatio = .2,
    this.minDirectionCosine = -.2,
    this.minPhaseCoverage = .6,
  }) : minFps = minFps ?? 4,
       maxGapMs = maxGapMs ?? 250,
       _fpsOverridden = minFps != null,
       _gapOverridden = maxGapMs != null;
  // Explicit limits bypass reference-relative defaults, matching the web policy.
  final bool _fpsOverridden, _gapOverridden;
  final double minCoverage,
      minPoseCoverage,
      minFps,
      minDurationMs,
      minSourceFrames,
      maxGapMs,
      minMotion,
      minMotionRatio,
      minDirectionCosine,
      minPhaseCoverage;

  /// Same policy with the first-to-last displacement checks relaxed (one-handed signs).
  QualityPolicy withoutPhaseChecks() => QualityPolicy(
    minCoverage: minCoverage,
    minPoseCoverage: minPoseCoverage,
    minFps: _fpsOverridden ? minFps : null,
    minDurationMs: minDurationMs,
    minSourceFrames: minSourceFrames,
    maxGapMs: _gapOverridden ? maxGapMs : null,
    minMotion: minMotion,
    minMotionRatio: minMotionRatio,
    minDirectionCosine: -1,
    minPhaseCoverage: 0,
  );

  bool get valid =>
      [
        minCoverage,
        minPoseCoverage,
        minFps,
        minDurationMs,
        minSourceFrames,
        maxGapMs,
        minMotion,
        minMotionRatio,
        minDirectionCosine,
        minPhaseCoverage,
      ].every((v) => v.isFinite) &&
      minCoverage >= 0 &&
      minCoverage <= 1 &&
      minPoseCoverage >= 0 &&
      minPoseCoverage <= 1 &&
      minFps > 0 &&
      minDurationMs >= 0 &&
      minSourceFrames >= 2 &&
      maxGapMs > 0 &&
      minMotion >= 0 &&
      minMotionRatio >= 0 &&
      minPhaseCoverage >= 0 &&
      minPhaseCoverage <= 1 &&
      minDirectionCosine >= -1 &&
      minDirectionCosine <= 1;
}

class MatchQuality {
  const MatchQuality({
    required this.usable,
    this.coverage = 0,
    this.scoreCap = 1,
    this.penaltyFactor = 1,
    this.penalties = const [],
    this.poseCoverage = 0,
    this.fps = 0,
    this.durationMs = 0,
    this.motion = 0,
    this.referenceMotion = 0,
  });
  final bool usable;
  final double scoreCap, penaltyFactor;
  final List<String> penalties;
  final double coverage, poseCoverage, fps, durationMs, motion, referenceMotion;
  double get scalar =>
      ((usable ? coverage : math.min(.35, coverage)).clamp(0, 1) * 1000)
          .round() /
      1000;
}

double motionEnergy(NormalizedClip c) {
  var sum = 0.0, count = 0;
  for (var d = 0; d < 130; d++) {
    var variation = 0.0, observed = false;
    for (var t = 1; t < c.frames; t++) {
      final i = t * 134 + d, j = i - 134;
      if (c.mask[i] == 1 && c.mask[j] == 1) {
        variation += (c.features[i] - c.features[j]).abs();
        observed = true;
      }
    }
    if (observed) {
      sum += variation * variation;
      count++;
    }
  }
  return count > 0 ? math.sqrt(sum / count) : 0;
}

/// Motion energy of a clip in which the pose is visible in only some frames.
/// Frames without a pose are anchored to the hand itself, so the wrist jumps
/// wherever the anchor switches: a resting hand would look as if it moved.
/// Wrist steps count only between two frames with a visible pose.
double posedMotionEnergy(NormalizedClip c) {
  var sum = 0.0, count = 0;
  for (var d = 0; d < 130; d++) {
    var variation = 0.0, observed = false;
    for (var t = 1; t < c.frames; t++) {
      final i = t * 134 + d, j = i - 134;
      if (c.mask[i] != 1 || c.mask[j] != 1) continue;
      if (d >= 126 &&
          !(c.mask[t * 134 + 130] == 1 && c.mask[(t - 1) * 134 + 130] == 1)) {
        continue;
      }
      variation += (c.features[i] - c.features[j]).abs();
      observed = true;
    }
    if (observed) {
      sum += variation * variation;
      count++;
    }
  }
  return count > 0 ? math.sqrt(sum / count) : 0;
}

/// D1 wrist and nose weights differ; compare in shoulder-width units.
bool referenceHandNearFace(NormalizedClip reference, int t) {
  final i = t * 134;
  if (reference.mask[i + 130] == 0 || reference.mask[i + 131] == 0) {
    return false;
  }
  for (final wrist in [126, 128]) {
    if (reference.mask[i + wrist] == 1 && reference.mask[i + wrist + 1] == 1) {
      final x =
          reference.features[i + wrist] / .65 -
          reference.features[i + 130] / .2;
      final y =
          reference.features[i + wrist + 1] / .65 -
          reference.features[i + 131] / .2;
      if (math.sqrt(x * x + y * y) <= .75) return true;
    }
  }
  return false;
}

({MatchQuality quality, List<String> reasons, double gapCredit}) assessQuality(
  NormalizedClip q,
  NormalizedClip r,
  SignTemplate template, {
  QualityPolicy policy = const QualityPolicy(),
  double? coherentGapMs,
  bool coherentPhase = false,
}) {
  final reasons = <String>[];
  if (!policy.valid) {
    reasons.add('INVALID_POLICY');
  }
  if (q.capture.invalid) {
    reasons.add('INVALID_INPUT');
  }
  if (!template.usable) {
    reasons.add('TEMPLATE_UNUSABLE');
  }
  if (q.dominantHandAdapted && !template.allowMirror) {
    reasons.add('DOMINANT_HAND_NOT_ALLOWED');
  }
  if (q.mirrored != template.mirrored ||
      q.dominantHand != template.dominantHand) {
    reasons.add('REFERENCE_FRAME_MISMATCH');
  }
  if (q.capture.durationMs < policy.minDurationMs) {
    reasons.add('TOO_SHORT');
  }
  final minFps = policy.minFps;
  if (q.capture.fps < minFps) {
    reasons.add('LOW_FPS');
  }
  final poseCoverage = q.capture.poseCoverage;
  if (poseCoverage < policy.minPoseCoverage) {
    reasons.add('POSE_COVERAGE');
  }
  var coverage = 1.0, alignedCoverage = 1.0, anatomyCoverage = 1.0;
  var gapCredit = 1.0;
  var requiredHands = 0;
  var missingAnatomy = false, incompleteAnatomy = false;
  for (var hand = 0; hand < 2; hand++) {
    var required = 0, present = 0, alignedPresent = 0;
    final requiredFeatures = List<int>.filled(63, 0),
        presentFeatures = List<int>.filled(63, 0);
    var previousReference = r.timestampsMs.first, referenceGap = 0.0;
    for (var t = 0; t < r.frames; t++) {
      final i = t * 134;
      final needed =
          r.mask[i + hand * 63 + 27] == 1 && r.features[i + 132 + hand] > .2;
      final observed = q.mask[i + hand * 63 + 27] == 1;
      if (needed) {
        required++;
        referenceGap = math.max(
          referenceGap,
          r.timestampsMs[t] - previousReference,
        );
        previousReference = r.timestampsMs[t];
      }
      if (observed) present++;
      if (needed && observed) alignedPresent++;
      for (var d = hand * 63; d < (hand + 1) * 63; d++) {
        if (needed && r.mask[i + d] == 1) {
          requiredFeatures[d - hand * 63]++;
          if (observed && q.mask[i + d] == 1) {
            presentFeatures[d - hand * 63]++;
          }
        }
      }
    }
    if (required > 0) {
      requiredHands++;
      alignedCoverage = math.min(alignedCoverage, alignedPresent / required);
      coverage = math.min(coverage, present / required);
      for (var d = 0; d < 63; d++) {
        if (requiredFeatures[d] == 0) continue;
        if (presentFeatures[d] <
            .8 * math.min(requiredFeatures[d], alignedPresent)) {
          incompleteAnatomy = true;
        }
        // Whole-hand gaps stay soft; an observed palm cannot hide absent anatomy.
        if (present > 0 &&
            !List.generate(
              q.frames,
              (t) => q.mask[t * 134 + hand * 63 + d],
            ).contains(1)) {
          missingAnatomy = true;
        }
        // Tolerate timing drift, never permanently missing anatomy.
        final featureFloor = math.max(.5, 0.8 * requiredFeatures[d] / r.frames);
        if (presentFeatures[d] / requiredFeatures[d] < featureFloor) {
          reasons.add('HAND_COVERAGE');
        }
      }
      if (alignedPresent > 0) {
        final expected = requiredFeatures.fold<int>(
          0,
          (sum, n) => sum + math.min(n, alignedPresent),
        );
        anatomyCoverage = math.min(
          anatomyCoverage,
          presentFeatures.fold<int>(0, (sum, n) => sum + n) /
              math.max(1, expected),
        );
      }
      // Detector misses can occur at different indices; DTW still penalizes them.
      referenceGap = math.max(
        referenceGap,
        r.timestampsMs.last - previousReference,
      );
      final timeRatio =
          q.capture.durationMs / (r.timestampsMs.last - r.timestampsMs.first);
      final gapLimit = policy._gapOverridden
          ? policy.maxGapMs
          : coherentGapMs ??
                math.max(
                  policy.maxGapMs,
                  math.max(
                    2000 / q.capture.fps,
                    referenceGap * timeRatio + 1000 / q.capture.fps,
                  ),
                );
      final gap = q.capture.maxHandGapMs[hand];
      if (gap > gapLimit) {
        reasons.add('HAND_GAP');
        gapCredit = policy._gapOverridden
            ? 0
            : math.min(gapCredit, gapLimit / gap);
      }
    }
  }
  if (requiredHands == 0) {
    reasons.add('TEMPLATE_MISSING_HANDS');
  }
  if (coverage < policy.minCoverage) {
    reasons.add('HAND_COVERAGE');
  }
  var faceRequired = 0, facePresent = 0;
  for (var t = 0; t < r.frames; t++) {
    for (final d in [130, 131]) {
      final i = t * 134 + d;
      if (r.mask[i] == 1 && !referenceHandNearFace(r, t)) {
        faceRequired++;
        if (q.mask[i] == 1) {
          facePresent++;
        }
      }
    }
  }
  if (faceRequired > 0 && facePresent / faceRequired < policy.minPoseCoverage) {
    reasons.add('FACE_COVERAGE');
  }
  final motion = motionEnergy(q), refMotion = motionEnergy(r);
  if (motion <= 1e-10) {
    reasons.add('FROZEN_INPUT');
  }
  if (template.motion == 'dynamic') {
    if (refMotion < policy.minMotion) {
      reasons.add('TEMPLATE_MOTION');
    }
    if (motion <
        math.max(policy.minMotion, refMotion * policy.minMotionRatio)) {
      reasons.add('INSUFFICIENT_MOTION');
    }
    var dot = 0.0, qn = 0.0, rn = 0.0;
    for (var d = 0; d < 130; d++) {
      final end = (q.frames - 1) * 134 + d;
      if (q.mask[d] == 1 &&
          q.mask[end] == 1 &&
          r.mask[d] == 1 &&
          r.mask[end] == 1) {
        final a = q.features[end] - q.features[d],
            b = r.features[end] - r.features[d];
        dot += a * b;
        qn += a * a;
        rn += b * b;
      }
    }
    if (rn > policy.minMotion * policy.minMotion &&
        qn > 0 &&
        dot / math.sqrt(qn * rn) < policy.minDirectionCosine) {
      reasons.add('REVERSED_PHASE');
    }
    if (rn > policy.minMotion * policy.minMotion &&
        dot / rn < policy.minPhaseCoverage) {
      reasons.add('MISSING_PHASE');
    }
  }
  // V139: partial phases and detector gaps reduce confidence, not scorability.
  double handCoverage(int hand) {
    var present = 0, required = 0;
    for (var t = 0; t < q.frames; t++) {
      final palm = t * 134 + hand * 63 + 27;
      if (q.mask[palm] == 1) present++;
      if (r.mask[palm] == 1) required++;
    }
    return required > 0 ? math.min(1, present / required) : 0;
  }

  final visible = [handCoverage(0), handCoverage(1)];
  final strictCoverage = coverage;
  coverage = visible.reduce(math.max).clamp(0, 1);
  const hard = {
    'INVALID_POLICY',
    'INVALID_INPUT',
    'TEMPLATE_UNUSABLE',
    'DOMINANT_HAND_NOT_ALLOWED',
    'REFERENCE_FRAME_MISMATCH',
    'TOO_SHORT',
    'TEMPLATE_MISSING_HANDS',
    'FROZEN_INPUT',
  };
  final unique = reasons.toSet().where(hard.contains).toList();
  final penalties = reasons
      .where(
        (reason) =>
            !hard.contains(reason) &&
            !(coherentPhase &&
                ['MISSING_PHASE', 'REVERSED_PHASE'].contains(reason)) &&
            (reason != 'HAND_COVERAGE' ||
                strictCoverage < policy.minCoverage ||
                missingAnatomy ||
                incompleteAnatomy ||
                alignedCoverage < policy.minCoverage),
      )
      .toSet()
      .toList();
  var penaltyFactor = anatomyCoverage * anatomyCoverage;
  if (anatomyCoverage < 1) {
    penalties.add('ANATOMY');
  }
  if (penalties.contains('HAND_COVERAGE')) {
    penaltyFactor *= .65 + .35 * math.min(1, strictCoverage);
  }
  if (penalties.contains('HAND_GAP')) {
    penaltyFactor *= policy._gapOverridden
        ? math.min(1, policy.maxGapMs / q.capture.maxHandGapMs.reduce(math.max))
        : math.max(.9, gapCredit);
  }
  if (penalties.contains('LOW_FPS')) {
    penaltyFactor *= math.pow(math.min(1, q.capture.fps / minFps), 2);
  }
  if (penalties.contains('MISSING_PHASE') ||
      penalties.contains('REVERSED_PHASE')) {
    penaltyFactor *= .85;
  }
  if (q.capture.sourceFrames < 6) {
    penalties.add('SOURCE_FRAMES');
    penaltyFactor *= .8 + .2 * q.capture.sourceFrames / 6;
  }
  return (
    quality: MatchQuality(
      usable: unique.isEmpty,
      scoreCap: unique.isEmpty ? 1 : 0,
      penaltyFactor: penaltyFactor,
      penalties: penalties,
      coverage: coverage,
      poseCoverage: poseCoverage,
      fps: q.capture.fps,
      durationMs: q.capture.durationMs,
      motion: motion,
      referenceMotion: refMotion,
    ),
    reasons: unique,
    gapCredit: gapCredit,
  );
}
