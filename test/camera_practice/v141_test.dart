import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/coach.dart';

void main() {
  test(
    'V141 real template transforms and hands-only normalizer match web',
    () async {
      final process = await Process.run('node', [
        'apps/website/scripts/V141-vectors.mjs',
      ]);
      expect(process.exitCode, 0, reason: process.stderr.toString());
      List<double> doubles(List values) => [
        for (final v in values) v == null ? double.nan : (v as num).toDouble(),
      ];
      var maxScoreDifference = 0.0, vectorCount = 0;
      for (final row in jsonDecode(process.stdout as String) as List) {
        final t = row['template'];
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
        final clip = LandmarkClip(
          frames: [
            for (final f in row['source'])
              LandmarkSample(
                timestampMs: (f['timestampMs'] as num).toDouble(),
                pose: [for (final p in f['pose']) doubles(p)],
                hands: [
                  for (final h in f['hands'])
                    h == null ? null : [for (final p in h) doubles(p)],
                ],
              ),
          ],
          fps: 24,
          aspect: 1,
          mirrored: false,
          dominantHand: 'right',
        );
        final r = matchSign(
              normalizeClip(clip, frames: template.frames),
              template,
            ),
            label = '${row['word']}/${row['variant']}';
        expect(r.score, closeTo(row['score'], 1e-8), reason: label);
        final difference = (r.score - (row['score'] as num)).abs() * 100;
        if (difference > maxScoreDifference) maxScoreDifference = difference;
        vectorCount++;
        expect(
          r.passed(.7),
          row['passed'],
          reason: '$label ${r.reasons} ${r.score}',
        );
        for (final key in ['handShape', 'pathShape', 'tempo']) {
          expect(
            r.components[key],
            closeTo(row['components'][key], 1e-8),
            reason: '$label $key',
          );
        }
      }
      debugPrint(
        'G1 V141: $vectorCount vectors; max score difference $maxScoreDifference /100',
      );
    },
  );
  test(
    'V141 advice varies by component, rotates and never invents a number',
    () {
      final inputs = <Map<String, dynamic>>[
        {'handShape': .2},
        {'handShape': .7},
        {'pathShape': .2},
        {'pathShape': .7},
        {'tempo': .2, 'speedRatio': 1 / 1.4},
        {'tempo': .2, 'speedRatio': 2},
        {'start': .2},
        {'end': .2},
        {'missingHand': 'left'},
        {'heightOffset': .5},
        {'sizeOffset': .5},
        {'visibility': .4},
        {'lighting': .2},
      ];
      expect(
        inputs.map((c) => componentAdvice(c)).toSet().length,
        inputs.length,
      );
      for (final c in inputs) {
        expect(componentAdvice(c), isNot(componentAdvice(c, variant: 1)));
      }
      expect(
        componentAdvice({'tempo': .2, 'speedRatio': 1 / 1.4}),
        contains('40 phần trăm'),
      );
      expect(componentAdvice({'handShape': .2}), isNot(matches(RegExp(r'\d'))));
      expect(
        componentAdvice({'handShape': .6}, previous: {'handShape': .4}),
        contains('20 điểm'),
      );
    },
  );
}
