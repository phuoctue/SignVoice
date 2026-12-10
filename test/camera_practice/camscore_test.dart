import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

List<double> doubles(List values) => [
  for (final value in values)
    value == null ? double.nan : (value as num).toDouble(),
];

NormalizedClip clipFrom(Map q) {
  final c = q['capture'];
  return NormalizedClip(
    frames: q['frames'],
    fps: (q['fps'] as num).toDouble(),
    features: doubles(q['features']),
    mask: List<int>.from(q['mask']),
    timestampsMs: doubles(q['timestampsMs']),
    mirrored: q['mirrored'],
    dominantHand: q['dominantHand'],
    dominantHandAdapted: q['dominantHandAdapted'] ?? false,
    capture: CaptureQuality(
      invalid: c['invalid'],
      sourceFrames: c['sourceFrames'],
      durationMs: (c['durationMs'] as num).toDouble(),
      fps: (c['fps'] as num).toDouble(),
      poseCoverage: (c['poseCoverage'] as num).toDouble(),
      maxHandGapMs: doubles(c['maxHandGapMs']),
    ),
  );
}

SignTemplate templateFrom(Map t) => SignTemplate(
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

void main() {
  final vectors = jsonDecode(
    File('test/camera_practice/fixtures/camscore-vectors.json')
        .readAsStringSync(),
  ) as Map;
  final reference = decodeTemplate(
    templateFrom(vectors['templates']['correct']),
  );
  test('CAMSCORE windows and every resampled observation agree with web', () {
    expect(hasRestPose(reference), isTrue);
    expect(signingWindows(reference), [(3, 29), (3, 12), (19, 29)]);
    expect(hasRestPose(clipFrom(vectors['queries']['owner'])), isFalse);
    for (final crop in vectors['crops']) {
      final window = crop['window'] as List;
      final actual = cropReference(reference, (window[0], window[1]));
      final expected = clipFrom(crop['clip']);
      expect(actual.frames, reference.frames);
      expect(actual.mask, expected.mask);
      expect(actual.capture.durationMs, expected.capture.durationMs);
      expect(actual.fps, expected.fps);
      expect(actual.timestampsMs, expected.timestampsMs);
      for (var i = 0; i < actual.features.length; i++) {
        expect(
          actual.features[i],
          expected.features[i].isNaN
              ? isNaN
              : closeTo(expected.features[i], 1e-14),
          reason: 'window $window feature $i',
        );
      }
    }
  });
  test('CAMSCORE tracking dropouts never justify trimming', () {
    final dropout = decodeTemplate(
      templateFrom(vectors['templates']['wrong5']),
    );
    expect(signingWindows(dropout), isNull); // Web fixture: ẩm mốc.
    final unknown = decodeTemplate(
      templateFrom(vectors['templates']['correct']),
    );
    for (var t = 0; t < unknown.frames; t++) {
      for (var h = 0; h < 2; h++) {
        final i = t * 134 + 127 + h * 2;
        unknown.mask[i] = t >= 4 && t < 28 ? 1 : 0;
        unknown.features[i] = 0;
      }
    }
    expect(signingWindows(unknown), isNull);
    expect(hasRestPose(unknown), isFalse);
  });
  test('CAMSCORE missing hands and single-frame features cannot pass', () {
    final source = vectors['queries']['owner'] as Map;
    final template = templateFrom(vectors['templates']['correct']);
    final single = clipFrom({...source, 'frames': 1});
    expect(matchSign(single, template).reasons, ['INVALID_INPUT']);
    final missing = clipFrom(source);
    for (var t = 0; t < missing.frames; t++) {
      missing.mask.fillRange(t * 134, t * 134 + 130, 0);
      missing.features[t * 134 + 132] = missing.features[t * 134 + 133] = 0;
    }
    expect(matchSign(missing, template).passed(.5), isFalse);
    expect(matchSign(missing, template).quality.usable, isFalse);
  });
  for (final row in vectors['cases']) {
    test('CAMSCORE web parity: ${row['name']}', () {
      final query = clipFrom(vectors['queries'][row['query']]);
      final template = templateFrom(vectors['templates'][row['template']]);
      final expected = row['result'];
      final actual = matchSign(query, template);
      // Literal web results, not expectations computed by the Dart matcher.
      expect(actual.score, closeTo(expected['score'], 1e-12));
      expect(actual.distance, closeTo(expected['distance'], 1e-12));
      expect(actual.reasons, expected['reasons']);
      expect(actual.passed(.5), expected['passed']);
      expect(actual.quality.usable, expected['quality']['usable']);
      expect(actual.quality.scoreCap, expected['quality']['scoreCap']);
      for (final entry in (expected['components'] as Map).entries) {
        expect(
          actual.components[entry.key],
          entry.value is num ? closeTo(entry.value, 1e-12) : entry.value,
          reason: '${row['name']}: ${entry.key}',
        );
      }
      if (row['query'] == 'owner') {
        expect(actual.passed(.5), row['template'] == 'correct');
      }
      // ignore: avoid_print
      print('${row['name']}: ${(actual.score * 100).toStringAsFixed(8)}');
    });
  }
}
