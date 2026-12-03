import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'v119_tier.dart' as candidate;

void main() {
  test('V119 experimental tier agrees with web shared positive and negative vectors', () async {
    final process = await Process.run(
      'node',
      ['apps/website/scripts/V119-vectors.mjs'],
      stdoutEncoding: utf8,
      stderrEncoding: utf8,
    );
    expect(process.exitCode, 0, reason: process.stderr.toString());
    final vectors = jsonDecode(process.stdout as String) as List;
    List<double> doubles(List values) => [
      for (final v in values) v == null ? double.nan : (v as num).toDouble(),
    ];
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
      final r = candidate.evaluateTier(query, template), expected = v['result'];
      for (final key in ['score', 'observed', 'coverage', 'gap']) {
        expect(
          r[key],
          closeTo(expected[key], 1e-9),
          reason: '${v['name']}/$key',
        );
      }
      for (final key in ['passed', 'soft', 'strict', 'eligible', 'tips']) {
        expect(r[key], expected[key], reason: '${v['name']}/$key');
      }
    }
  });
}
