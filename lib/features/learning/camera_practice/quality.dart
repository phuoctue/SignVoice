import 'dart:math' as math;

import 'template.dart';

class QualityPolicy {
  const QualityPolicy({
    this.minCoverage = .8,
    this.minPoseCoverage = .8,
    this.minFps = 8,
    this.minDurationMs = 500,
    this.minSourceFrames = 6,
    this.maxGapMs = 250,
    this.minMotion = .001,
    this.minMotionRatio = .2,
    this.minDirectionCosine = -.2,
    this.minPhaseCoverage = .6,
  });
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
    this.poseCoverage = 0,
    this.fps = 0,
    this.durationMs = 0,
    this.motion = 0,
    this.referenceMotion = 0,
  });
  final bool usable;
  final double coverage, poseCoverage, fps, durationMs, motion, referenceMotion;
  double get scalar =>
      ((usable
                      ? math.min(coverage, poseCoverage)
                      : math.min(.35, math.min(coverage, poseCoverage)))
                  .clamp(0, 1) *
              1000)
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

({MatchQuality quality, List<String> reasons}) assessQuality(
  NormalizedClip q,
  NormalizedClip r,
  SignTemplate template, {
  QualityPolicy policy = const QualityPolicy(),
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
  if (q.capture.sourceFrames < policy.minSourceFrames ||
      q.capture.durationMs < policy.minDurationMs) {
    reasons.add('TOO_SHORT');
  }
  // Sparse reference observations cannot justify stricter capture requirements.
  final minFps = math.min(policy.minFps, math.max(5, template.fps * .8));
  if (q.capture.fps < minFps) {
    reasons.add('LOW_FPS');
  }
  final referencePoseCoverage =
      List.generate(
        r.frames,
        (t) => r.mask[t * 134 + 126] == 1 || r.mask[t * 134 + 128] == 1,
      ).where((present) => present).length /
      r.frames;
  final poseCoverage = referencePoseCoverage > 0
      ? (q.capture.poseCoverage / referencePoseCoverage).clamp(0.0, 1.0)
      : 0.0;
  if (poseCoverage < policy.minPoseCoverage) {
    reasons.add('POSE_COVERAGE');
  }
  var coverage = 1.0, requiredHands = 0;
  for (var hand = 0; hand < 2; hand++) {
    var required = 0, present = 0, requiredFeatures = 0, presentFeatures = 0;
    double? gapStart;
    for (var t = 0; t < r.frames; t++) {
      final i = t * 134, wrist = i + 126 + hand * 2;
      final needed =
          r.mask[wrist] == 1 &&
          r.mask[i + hand * 63 + 27] == 1 &&
          r.features[i + 132 + hand] > .2;
      if (needed) {
        required++;
        for (var d = hand * 63; d < (hand + 1) * 63; d++) {
          if (r.mask[i + d] == 1) {
            requiredFeatures++;
            if (q.mask[i + d] == 1) {
              presentFeatures++;
            }
          }
        }
        if (q.mask[wrist] == 1 && q.mask[i + hand * 63 + 27] == 1) {
          present++;
          gapStart = null;
        } else {
          gapStart ??= q.timestampsMs[math.max(0, t - 1)];
          if (q.timestampsMs[t] - gapStart > policy.maxGapMs) {
            reasons.add('HAND_GAP');
          }
        }
      } else {
        gapStart = null;
      }
    }
    if (required > 0) {
      requiredHands++;
      coverage = math.min(
        coverage,
        math.min(
          present / required,
          requiredFeatures > 0 ? presentFeatures / requiredFeatures : 0,
        ),
      );
      if (required == r.frames &&
          q.capture.maxHandGapMs[hand] > policy.maxGapMs) {
        reasons.add('HAND_GAP');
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
      if (r.mask[i] == 1) {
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
  final unique = reasons.toSet().toList();
  return (
    quality: MatchQuality(
      usable: unique.isEmpty,
      coverage: coverage,
      poseCoverage: poseCoverage,
      fps: q.capture.fps,
      durationMs: q.capture.durationMs,
      motion: motion,
      referenceMotion: refMotion,
    ),
    reasons: unique,
  );
}
