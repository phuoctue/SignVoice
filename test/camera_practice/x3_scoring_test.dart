import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:sign_voice/features/learning/camera_practice/coach.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';

void main() {
  test('X3 missing left hand feedback agrees with web within 1e-13', () async {
    final process = await Process.run(
      'node',
      ['apps/website/scripts/X3-vectors.mjs'],
      stdoutEncoding: utf8,
      stderrEncoding: utf8,
    );
    expect(process.exitCode, 0, reason: process.stderr.toString());
    final payload = jsonDecode(process.stdout as String) as Map;
    final vectors = payload['vectors'] as List;
    List<double> doubles(List values) => [
      for (final v in values) v == null ? double.nan : (v as num).toDouble(),
    ];
    var maxScoreDifference = 0.0, vectorCount = 0;
    for (final v in vectors) {
      final q = v['query'], t = v['template'], c = q['capture'];
      final query = NormalizedClip(
        frames: q['frames'],
        fps: (q['fps'] as num).toDouble(),
        features: doubles(q['features']),
        mask: List<int>.from(q['mask']),
        timestampsMs: doubles(q['timestampsMs']),
        mirrored: q['mirrored'],
        dominantHand: q['dominantHand'],
        dominantHandAdapted: q['dominantHandAdapted'],
        capture: CaptureQuality(
          invalid: c['invalid'],
          sourceFrames: c['sourceFrames'],
          durationMs: (c['durationMs'] as num).toDouble(),
          fps: (c['fps'] as num).toDouble(),
          poseCoverage: (c['poseCoverage'] as num).toDouble(),
          maxHandGapMs: doubles(c['maxHandGapMs']),
        ),
      );
      final template = SignTemplate(
        frames: t['frames'],
        fps: (t['fps'] as num).toDouble(),
        scale: (t['scale'] as num).toDouble(),
        features: List<int>.from(t['features']),
        mask: List<int>.from(t['mask']),
        timestampsMs: doubles(t['timestampsMs']),
        dominantHand: t['dominantHand'],
        motion: t['motion'],
        usable: t['quality']['usable'],
        allowMirror: t['allowMirror'],
        mirrored: t['mirrored'],
      );
      final r = matchSign(query, template), expected = v['result'];
      expect(r.reasons, expected['reasons'], reason: v['name']);
      expect(r.score, closeTo(expected['score'], 1e-13), reason: v['name']);
      final difference = (r.score - (expected['score'] as num)).abs() * 100;
      if (difference > maxScoreDifference) maxScoreDifference = difference;
      expect(difference, lessThan(1e-13), reason: v['name']);
      expect(r.passed(.5), v['pass'], reason: v['name']);
      expect(r.quality.usable, expected['usable'], reason: v['name']);
      expect(
        componentAdvice(r.components),
        expected['advice'].join(' '),
        reason: v['name'],
      );
      expect(
        r.components['scoringVisibility'],
        expected['components']['scoringVisibility'],
      );
      if (v['name'] == 'left-visible-0') {
        expect(r.score, inInclusiveRange(0, .499999));
        expect(r.quality.coverage, .95);
      }
      vectorCount++;
      expect(r.passed(.5), expected['passed'], reason: v['name']);
    }
    debugPrint(
      'X3: $vectorCount vectors; max score difference $maxScoreDifference /100',
    );
  });
}
