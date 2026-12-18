import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

void main() {
  test('V118 independent-miss rejection diagnosis agrees with web', () {
    final features = [
      for (var i = 0; i < 32 * 134; i++) i % 134 >= 132 ? 400 : i ~/ 134,
    ];
    final template = SignTemplate(
      frames: 32,
      fps: 24,
      scale: .001,
      features: features,
      mask: [
        for (var i = 0; i < 32 * 134; i++)
          i ~/ 134 < 12 && i % 134 < 63 ? 0 : 1,
      ],
      timestampsMs: [for (var t = 0; t < 32; t++) t * 100.0],
      dominantHand: 'right',
      motion: 'static',
      usable: true,
    );
    final r = decodeTemplate(template);
    final q = NormalizedClip(
      frames: 32,
      fps: 24,
      features: [for (final f in features) f * .001],
      mask: [
        for (var i = 0; i < 32 * 134; i++)
          i ~/ 134 >= 20 && i % 134 < 63 ? 0 : 1,
      ],
      timestampsMs: r.timestampsMs,
      mirrored: false,
      dominantHand: 'right',
      capture: r.capture,
    );
    expect(assessQuality(q, r, template).reasons, isEmpty);
    expect(assessQuality(q, r, template).quality.scoreCap, 1);
    expect(assessQuality(q, r, template).quality.penalties, isNotEmpty);
    for (var t = 0; t < 32; t++) {
      q.mask[t * 134 + 4] = 0;
    }
    expect(assessQuality(q, r, template).quality.scoreCap, 1);
    expect(assessQuality(q, r, template).quality.penalties, isNotEmpty);
  });
  test('V118 real template and occlusion vectors agree with web', () async {
    final process = await Process.run('node', [
      'apps/website/scripts/V118-vectors.mjs',
    ]);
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
      final r = matchSign(query, template), expected = v['result'];
      expect(r.reasons, expected['reasons'], reason: v['name']);
      expect(r.score, closeTo(expected['score'], 1e-9), reason: v['name']);
      expect(r.passed(.5), expected['passed'], reason: v['name']);
    }
  });
}
