import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/active_span.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

List<double> doubles(List values) => [
  for (final value in values)
    value == null ? double.nan : (value as num).toDouble(),
];

NormalizedClip clipFrom(Map q) {
  final c = q['capture'];
  return NormalizedClip(
    frames: q['frames'],
    wristPalm: (q['wristPalm'] as num?)?.toDouble(),
    shoulderAnchored: q['shoulderAnchored'] ?? false,
    bridgedHands: q['bridgedHands'] ?? false,
    bridgeCredit: (q['bridgeCredit'] as num?)?.toDouble() ?? 1,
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

NormalizedClip rawGapClip(Map owner, Map row, int frames) {
  final source = owner['frames'] as List;
  final aspect = owner['aspect'] as double;
  final held = row['seed'] != null;
  var seed = row['seed'] as int? ?? 0;
  final scale = (row['scale'] as num? ?? 1).toDouble();
  final amplitude = (row['amplitude'] as num? ?? .00225).toDouble();
  double noise() {
    seed = (seed * 1664525 + 1013904223) & 0xffffffff;
    return amplitude * (seed / 4294967296 * 2 - 1);
  }

  List<double> scaled(List p) {
    final coords = doubles(p);
    coords[0] = .5 + (coords[0] - .5) * scale;
    coords[1] = .5 + (coords[1] - .5) * scale;
    coords[2] *= scale;
    return coords;
  }

  List<double> point(List p) {
    final coords = scaled(p);
    if (held) {
      coords[0] += noise();
      coords[1] += noise();
    }
    return coords;
  }

  final span = ActiveSpan(stopOnPause: false);
  final samples = <LandmarkSample>[];
  final start = held ? (row['start'] as int? ?? 70) : 28;
  for (var i = 0; i < (held ? 145 : source.length); i++) {
    final frame = source[held ? 43 : i];
    final pose = (frame['pose'] as List).map((p) => scaled(p)).toList();
    final gap = i >= start && i < start + (row['gap'] as int);
    if (gap) {
      pose[11][3] = pose[12][3] = 0;
    }
    samples.add(
      LandmarkSample(
        timestampMs: held
            ? i * 1000 / 24
            : (frame['timestampMs'] as num).toDouble(),
        hands: [
          for (final hand in frame['hands'])
            hand == null || gap && row['dropHands'] == true
                ? null
                : [for (final p in hand) point(p)],
        ],
        pose: pose,
      ),
    );
    span.push(samples.last, aspect);
  }
  final segment = span.finish();
  if (amplitude != 0) expect(segment.reasons, isEmpty);
  final clip = normalizeClip(
    LandmarkClip(
      frames: segment.reasons.isEmpty ? segment.frames : samples,
      fps: 10,
      aspect: aspect,
      mirrored: false,
      dominantHand: 'right',
    ),
    frames: frames,
    correctMirror: true,
  );
  return row['mirrored'] ? mirrorClip(clip) : clip;
}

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
  test('CAMFIX2 window motion agrees with web', () {
    for (final row in vectors['motion']) {
      final window = row['window'] as List;
      expect(
        windowMotion(reference, window[0], window[1]),
        closeTo(row['value'], 1e-12),
      );
    }
  });
  test('CAMFIX2 D1 loader QC decisions agree with web for every flag mix', () {
    final owner = jsonDecode(
      File('apps/website/lib/sign-practice/__fixtures__/ban-khoe-khong.json')
          .readAsStringSync(),
    ) as Map<String, dynamic>;
    expect(vectors['qc'], hasLength(48));
    var usable = 0;
    for (final row in vectors['qc']) {
      final packed = jsonDecode(jsonEncode(owner)) as Map<String, dynamic>;
      packed['quality'] = {
        ...packed['quality'],
        'qcFlags': row['flags'],
        'quantizationClippedValues': row['clipped'],
      };
      final adapted = adaptD1Template(
        packed,
        TemplateReview(
          dominantHand: 'right',
          motion: 'dynamic',
          reviewed: row['reviewed'],
          policyAllowed: row['policyAllowed'],
        ),
      );
      expect(adapted.usable, row['usable'], reason: jsonEncode(row));
      if (adapted.usable) usable++;
    }
    expect(usable, greaterThan(0));
  });
  test('CAMFIX2 the owner template is usable end to end through the loader', () {
    final owner = jsonDecode(
      File('apps/website/lib/sign-practice/__fixtures__/ban-khoe-khong.json')
          .readAsStringSync(),
    ) as Map<String, dynamic>;
    // Real flags of the owner's asset: the old loader rejected it as unusable.
    expect(owner['quality']['qcFlags'], contains('HAND_NEAR_FRAME_EDGE'));
    const policy = TemplateReview(
      dominantHand: 'right',
      motion: 'dynamic',
      reviewed: true,
      policyAllowed: true,
    );
    final adapted = adaptD1Template(owner, policy);
    expect(adapted.usable, isTrue);
    final result = matchSign(clipFrom(vectors['queries']['owner']), adapted);
    expect(result.quality.usable, isTrue);
    expect(result.passed(.5), isTrue);
    // Without the backend policy the strict gate still rejects it.
    final strict = adaptD1Template(
      owner,
      const TemplateReview(
        dominantHand: 'right',
        motion: 'dynamic',
        reviewed: true,
      ),
    );
    expect(strict.usable, isFalse);
    expect(
      matchSign(clipFrom(vectors['queries']['owner']), strict).passed(.5),
      isFalse,
    );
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
  test('CAMSCORE raw owner attempts and noisy holds agree with web', () async {
    final process = await Process.run('node', [
      'apps/website/scripts/camscore-raw.mjs',
    ]);
    expect(process.exitCode, 0, reason: process.stderr.toString());
    final rows = jsonDecode(process.stdout as String) as List;
    expect(rows, hasLength(29 + 9 + 6 + 4 * 21));
    for (final row in rows) {
      final template = templateFrom(row['template']);
      final aspect = (row['aspect'] as num).toDouble();
      final span = ActiveSpan(stopOnPause: false);
      for (final frame in row['frames']) {
        span.push(
          LandmarkSample(
            timestampMs: (frame['timestampMs'] as num).toDouble(),
            hands: [
              for (final hand in frame['hands'])
                hand == null ? null : [for (final p in hand) doubles(p)],
            ],
            pose: [for (final p in frame['pose']) doubles(p)],
          ),
          aspect,
        );
      }
      final segment = span.finish();
      final name = row['name'] as String;
      expect(segment.reasons, isEmpty, reason: name);
      final clip = normalizeClip(
        LandmarkClip(
          frames: segment.frames,
          fps: 24,
          aspect: aspect,
          mirrored: false,
          dominantHand: 'right',
        ),
        frames: template.frames,
        correctMirror: true,
      );
      expect(
        clip.capture.sourceFrames,
        row['capture']['sourceFrames'],
        reason: name,
      );
      expect(
        clip.capture.durationMs,
        row['capture']['durationMs'],
        reason: name,
      );
      expect(clip.capture.maxHandGapMs, row['capture']['maxHandGapMs'], reason: name);
      for (final (i, q) in [clip, mirrorClip(clip)].indexed) {
        final result = matchSign(q, template);
        final web = row['results'][i];
        expect(result.passed(.5), row['genuine'], reason: name);
        if (row['genuine'] == true) {
          expect(result.score, greaterThan(.75), reason: name);
        } else {
          expect(result.score, 0, reason: name);
        }
        expect(result.passed(.5), web['passed'], reason: name);
        expect(result.score, closeTo(web['score'], 1e-6), reason: name);
        expect(result.reasons, web['reasons'], reason: name);
      }
    }
  });
  test('CAMSCORE scaled holds with random jitter and tracking gaps fail', () {
    final owner = jsonDecode(
      File(
        'apps/website/lib/sign-practice/__fixtures__/owner-ban-khoe-khong-landmarks.json',
      ).readAsStringSync(),
    ) as Map;
    final template = templateFrom(vectors['templates']['trackingGap3']);
    expect(vectors['rawGaps'], hasLength(88 + 2 * 242));
    for (final row in vectors['rawGaps']) {
      final actual = matchSign(
        rawGapClip(owner, row, template.frames),
        template,
      );
      final label = jsonEncode(row);
      if (row['seed'] != null) {
        expect(actual.reasons, ['FROZEN_INPUT'], reason: label);
        expect(actual.score, 0, reason: label);
      }
      expect(actual.score, closeTo(row['score'], 1e-6), reason: label);
      expect(actual.quality.usable, row['usable'], reason: label);
      expect(actual.reasons, row['reasons'], reason: label);
      expect(actual.passed(.5), row['seed'] == null, reason: label);
    }
  });
  test('CAMSCORE genuine signs pass at normal and extreme tempos in both orientations', () {
    for (var i = 0; i < 11; i++) {
      final template = templateFrom(vectors['templates']['trackingGap$i']);
      final q = vectors['queries']['realForward$i'] as Map;
      final capture = q['capture'] as Map;
      for (final ratio in [.4, .5, 1.0, 2.0, 2.5]) {
        final clip = clipFrom({
          ...q,
          'timestampsMs': [for (final ms in q['timestampsMs']) ms * ratio],
          'capture': {...capture, 'durationMs': capture['durationMs'] * ratio},
        });
        for (final attempt in [clip, mirrorClip(clip)]) {
          final result = matchSign(attempt, template);
          expect(
            result.passed(.8),
            isTrue,
            reason: 'template $i, duration factor $ratio',
          );
          expect(result.components['tempo'], closeTo(1, 1e-12));
        }
      }
    }
  });
  for (final row in vectors['cases']) {
    test('CAMSCORE web parity: ${row['name']}', () {
      final query = clipFrom(vectors['queries'][row['query']]);
      final template = templateFrom(vectors['templates'][row['template']]);
      final expected = row['result'];
      final actual = matchSign(query, template);
      if (row['query'].startsWith('v6')) {
        expect(actual.passed(.5), isTrue);
        expect(actual.components['missingHand'], isNull);
      }
      if (row['query'].startsWith('reject')) {
        expect(actual.passed(.5), isFalse);
        expect(actual.score, lessThan(.5));
        expect(actual.quality.penalties, isNot(contains('SUPPORT_HAND')));
        if (row['query'].startsWith('rejectLandmarkNoise')) {
          expect(actual.score, 0);
          expect(actual.quality.usable, isFalse);
          expect(actual.reasons, ['FROZEN_INPUT']);
        }
      }
      // Literal web results, not expectations computed by the Dart matcher.
      expect(actual.score, closeTo(expected['score'], 1e-12));
      if (expected['distance'] == null) {
        expect(actual.distance.isInfinite, isTrue);
      } else {
        expect(actual.distance, closeTo(expected['distance'], 1e-12));
      }
      expect(actual.reasons, expected['reasons']);
      expect(actual.passed(.5), expected['passed']);
      if (row['template'] == 'camrev') {
        final passes = [
          'camrevNormal',
          'camrevPhase30',
          'camrevPhase70',
        ].contains(row['query']);
        expect(actual.passed(.5), passes);
        if (!passes) expect(actual.score, lessThan(.5));
      }
      if ((row['query'] as String).startsWith('realReverse')) {
        expect(actual.passed(.5), isFalse);
        expect(actual.score, lessThan(.5));
      }
      if ((row['query'] as String).startsWith('realForward')) {
        expect(actual.passed(.5), isTrue);
      }
      expect(actual.quality.usable, expected['quality']['usable']);
      expect(actual.quality.scoreCap, expected['quality']['scoreCap'] ?? 1);
      expect(
        actual.quality.penaltyFactor,
        closeTo(expected['quality']['penaltyFactor'] ?? 1, 1e-12),
      );
      expect(actual.quality.penalties, expected['quality']['penalties'] ?? []);
      for (final entry
          in (expected['components'] as Map? ?? const {}).entries) {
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
