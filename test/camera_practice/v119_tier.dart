// Rejected-candidate laboratory mirror only. Never imported by the app.
import 'dart:math' as math;

import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

double observedDistance(NormalizedClip q, NormalizedClip r) {
  final n = q.frames;
  var previous = List<double>.filled((n + 1) * 5, double.infinity);
  previous[0] = 0;
  var observedFrames = 0;
  double minimum(List<double> row, int col, [int from = 0, int to = 5]) {
    var v = double.infinity;
    for (var s = from; s < to; s++) {
      v = math.min(v, row[col * 5 + s]);
    }
    return v;
  }

  for (var i = 0; i < n; i++) {
    if (q.mask.sublist(i * 134, i * 134 + 130).any((x) => x == 1)) {
      observedFrames++;
    }
    final current = List<double>.filled(previous.length, double.infinity);
    for (var j = math.max(0, i - 8); j <= math.min(n - 1, i + 8); j++) {
      var sum = 0.0, count = 0;
      for (var d = 0; d < 130; d++) {
        final a = i * 134 + d, b = j * 134 + d;
        if (q.mask[a] == 0 || r.mask[b] == 0) {
          continue;
        }
        final delta = math.min(2.0, (q.features[a] - r.features[b]).abs());
        sum += delta * delta;
        count++;
      }
      final cost = count > 0 ? math.sqrt(sum / count) : 0.0, c = (j + 1) * 5;
      current[c] = cost + minimum(previous, j);
      current[c + 1] =
          cost + math.min(previous[c], minimum(previous, j + 1, 3));
      current[c + 3] =
          cost + math.min(current[j * 5], minimum(current, j, 1, 3));
      current[c + 2] = cost + previous[c + 1];
      current[c + 4] = cost + current[j * 5 + 3];
    }
    previous = current;
  }
  return observedFrames > 0
      ? minimum(previous, n) / observedFrames
      : double.infinity;
}

Map<String, dynamic> evaluateTier(
  NormalizedClip q,
  SignTemplate template, {
  double high = .9,
  double observed = .95,
  double coverageLimit = .5,
  double gapLimit = 2,
}) {
  final strict = matchSign(q, template), r = decodeTemplate(template);
  var coverage = 1.0, gap = 0.0;
  for (var h = 0; h < 2; h++) {
    var required = 0, present = 0, refGap = 0.0, prev = r.timestampsMs[0];
    for (var t = 0; t < r.frames; t++) {
      final i = t * 134;
      if (r.mask[i + 126 + h * 2] == 1 &&
          r.mask[i + h * 63 + 27] == 1 &&
          r.features[i + 132 + h] > .2) {
        required++;
        refGap = math.max(refGap, r.timestampsMs[t] - prev);
        prev = r.timestampsMs[t];
      }
      if (q.mask[i + 126 + h * 2] == 1 && q.mask[i + h * 63 + 27] == 1) {
        present++;
      }
    }
    if (required == 0) {
      continue;
    }
    coverage = math.min(coverage, present / required);
    for (final d in [
      for (var k = 0; k < 63; k++) h * 63 + k,
      126 + h * 2,
      127 + h * 2,
    ]) {
      var need = 0, have = 0;
      for (var t = 0; t < r.frames; t++) {
        need += r.mask[t * 134 + d];
        have += q.mask[t * 134 + d];
      }
      if (need > 0) {
        coverage = math.min(coverage, have / need);
      }
    }
    refGap = math.max(refGap, r.timestampsMs.last - prev);
    final limit = math.max(
      250.0,
      math.max(
        2000 / q.capture.fps,
        refGap * q.capture.durationMs / r.capture.durationMs +
            1000 / q.capture.fps,
      ),
    );
    gap = math.max(gap, q.capture.maxHandGapMs[h] / limit);
  }
  final eligible =
      strict.reasons.isNotEmpty &&
      strict.reasons.every((s) => s == 'HAND_GAP' || s == 'HAND_COVERAGE');
  final distance = eligible ? observedDistance(q, r) : double.infinity;
  final observedScore = eligible
      ? math.exp(-(distance + 3 * math.max(0, distance - .06)) / .2)
      : 0.0;
  final soft =
      eligible &&
      strict.score >= high &&
      observedScore >= observed &&
      coverage >= coverageLimit &&
      gap <= gapLimit;
  return {
    'score': strict.score,
    'strict': strict.passed(.5),
    'eligible': eligible,
    'coverage': coverage,
    'gap': gap,
    'observed': observedScore,
    'passed': strict.passed(.5) || soft,
    'soft': soft,
    'tips': soft
        ? ['Cố gắng giữ tay trong khung để chấm chính xác hơn']
        : <String>[],
  };
}
