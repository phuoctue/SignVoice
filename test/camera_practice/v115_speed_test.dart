import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/active_span.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'matcher_test.dart' show raw;
import 'template_test.dart' show packed, review;
import 'v52_test.dart' show clipJson;

void main() {
  test(
    'V115 explicit left-hand adaptation passes fast signs only with permission',
    () {
      final original = adaptD1Template(packed(), review);
      final template = SignTemplate(
        frames: original.frames,
        fps: original.fps,
        scale: original.scale,
        features: original.features,
        mask: original.mask,
        timestampsMs: original.timestampsMs,
        dominantHand: 'right',
        motion: 'dynamic',
        usable: true,
        allowMirror: true,
      );
      for (final duration in [400.0, 280.0]) {
        final source = raw();
        final frames = [
          for (var i = 0; i < source.frames.length; i++)
            LandmarkSample(
              timestampMs: i * duration / 7,
              hands: [
                for (final h in source.frames[i].hands.reversed)
                  h?.map((p) => [1 - p[0], p[1], p[2]]).toList(),
              ],
              pose: [
                for (final p in source.frames[i].pose)
                  [1 - p[0], p[1], p[2], p[3]],
              ],
            ),
        ];
        final query = normalizeClip(
          LandmarkClip(
            frames: frames,
            fps: 7000 / duration,
            aspect: 1,
            mirrored: false,
            dominantHand: 'left',
          ),
          frames: 32,
          targetDominantHand: 'right',
          adaptDominantHand: true,
          allowMirror: true,
        );
        expect(matchSign(query, template).passed(.5), isTrue);
        expect(matchSign(query, original).passed(.5), isFalse);
      }
    },
  );
  test(
    'V115 real-template speed warps and impostor vectors agree with web',
    () async {
      final process = await Process.start('node', [
        'test/camera_practice/web_quality_vectors.mjs',
      ]);
      final output = process.stdout.transform(utf8.decoder).join();
      final errors = process.stderr.transform(utf8.decoder).join();
      process.stdin.write(jsonEncode({'generateSpeedVectors': true}));
      await process.stdin.close();
      expect(await process.exitCode, 0, reason: await errors);
      final vectors = (jsonDecode(await output) as Map)['generated'] as List;
      // 4 targets x 2 speeds x 4 variants x (genuine + 1 impostor), plus the
      // other two impostors of the still-pose target (CAMFIX2).
      expect(vectors.length, 80);
      final expectedResults = jsonDecode(
        File('test/camera_practice/fixtures/camscore-vectors.json')
            .readAsStringSync(),
      )['regressions']['speed'];
      List<double> doubles(List values) => [
        for (final v in values) v == null ? double.nan : (v as num).toDouble(),
      ];
      for (final vector in vectors) {
        final q = vector['query'] as Map, t = vector['template'] as Map;
        final c = q['capture'] as Map;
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
          mirrored: t['mirrored'],
          dominantHand: t['dominantHand'],
          allowMirror: t['allowMirror'],
          motion: t['motion'],
          usable: t['quality']['usable'],
        );
        final actual = matchSign(query, template),
            expected = expectedResults[vector['name']];
        expect(actual.passed(.5), expected['passed'], reason: vector['name']);
        expect(actual.reasons, expected['reasons'], reason: vector['name']);
        expect(
          actual.score,
          closeTo(expected['score'], 1e-9),
          reason: vector['name'],
        );
      }
    },
  );
  test('V115 complete fast signs pass while flashes and few samples fail', () {
    final template = adaptD1Template(packed(), review);
    for (final duration in [700.0, 600.0, 400.0, 280.0, 200.0]) {
      final source = raw();
      final frames = [
        for (var i = 0; i < source.frames.length; i++)
          LandmarkSample(
            timestampMs: i * duration / 7,
            hands: source.frames[i].hands,
            pose: source.frames[i].pose,
          ),
      ];
      final span = ActiveSpan();
      for (final frame in frames) {
        span.push(frame, 1);
      }
      final selected = span.finish();
      expect(selected.reasons.isEmpty, duration >= 250, reason: '$duration ms');
      final query = normalizeClip(
        LandmarkClip(
          frames: frames,
          fps: 7000 / duration,
          aspect: 1,
          mirrored: false,
          dominantHand: 'right',
        ),
        frames: 32,
      );
      expect(
        matchSign(query, template).passed(.5),
        duration >= 250,
        reason: '$duration ms',
      );
    }
  });
  test('V115 shared short-span and matcher decisions agree with web', () async {
    final template = adaptD1Template(packed(), review);
    final matches = <Map<String, Object>>[], spans = <Map<String, Object>>[];
    final results = <MatchResult>[], spanResults = <List<String>>[];
    for (final duration in [
      200.0,
      249.0,
      250.0,
      280.0,
      400.0,
      600.0,
      700.0,
      1400.0,
    ]) {
      final source = raw();
      final frames = [
        for (var i = 0; i < 8; i++)
          LandmarkSample(
            timestampMs: i * duration / 7,
            hands: source.frames[i].hands,
            pose: source.frames[i].pose,
          ),
      ];
      final query = normalizeClip(
        LandmarkClip(
          frames: frames,
          fps: 7000 / duration,
          aspect: 1,
          mirrored: false,
          dominantHand: 'right',
        ),
        frames: 32,
      );
      results.add(matchSign(query, template));
      matches.add({
        'query': clipJson(query),
        'template': {
          'version': 1,
          'featureSchema': 'signvoice-hands-pose-134-v1',
          'dimensions': 134,
          'frames': template.frames,
          'fps': template.fps,
          'scale': template.scale,
          'features': template.features,
          'mask': template.mask,
          'timestampsMs': template.timestampsMs,
          'mirrored': template.mirrored,
          'dominantHand': template.dominantHand,
          'allowMirror': template.allowMirror,
          'motion': template.motion,
          'quality': {'usable': template.usable},
        },
      });
      final span = ActiveSpan();
      for (final frame in frames) {
        span.push(frame, 1);
      }
      spanResults.add(span.finish().reasons);
      spans.add({
        'frames': [
          for (final f in frames)
            {'timestampMs': f.timestampMs, 'hands': f.hands, 'pose': f.pose},
        ],
      });
    }
    final process = await Process.start('node', [
      'test/camera_practice/web_quality_vectors.mjs',
    ]);
    final output = process.stdout.transform(utf8.decoder).join();
    final errors = process.stderr.transform(utf8.decoder).join();
    process.stdin.write(jsonEncode({'matches': matches, 'spans': spans}));
    await process.stdin.close();
    expect(await process.exitCode, 0, reason: await errors);
    final web = jsonDecode(await output) as Map;
    for (var i = 0; i < results.length; i++) {
      expect(results[i].passed(.5), web['matches'][i]['passed']);
      expect(results[i].reasons, web['matches'][i]['reasons']);
      expect(results[i].score, closeTo(web['matches'][i]['score'], 1e-9));
      expect(spanResults[i], web['spans'][i]['reasons']);
    }
  });
}
