import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';

import 'matcher_test.dart' show raw, golden, floats;

Map<String, dynamic> packed() => jsonDecode(
  File('apps/website/lib/sign-practice/__fixtures__/d1-packed.json')
      .readAsStringSync(),
) as Map<String, dynamic>;
const review = TemplateReview(
  dominantHand: 'right',
  motion: 'dynamic',
  reviewed: true,
);
void main() {
  test('D1 gzip/int16/mask agrees with golden within quantization bound', () {
    final t = adaptD1Template(packed(), review),
        decoded = decodeTemplate(adaptD1Template(packed(), review));
    final expected = floats(golden['normalizedF32LE'], 4);
    for (var i = 0; i < expected.length; i++) {
      expect(decoded.features[i], closeTo(expected[i], .000501));
    }
    expect(matchSign(normalizeClip(raw(), frames: 32), t).passed(.8), isTrue);
    expect(
      adaptD1Template(
        packed(),
        const TemplateReview(
          dominantHand: 'right',
          motion: 'dynamic',
          reviewed: false,
        ),
      ).usable,
      isFalse,
    );
  });
  test('D1 rejects count mismatch, oversized gzip and invalid timestamps', () {
    var p = packed();
    p['features']['count']--;
    expect(() => adaptD1Template(p, review), throwsFormatException);
    p = packed();
    p['features']['data'] = base64Encode(
      gzip.encode(List.filled(p['features']['count'] * 2 + 1, 0)),
    );
    expect(() => adaptD1Template(p, review), throwsFormatException);
    p = packed();
    p['timestampsMs'][1] = p['timestampsMs'][0];
    expect(() => adaptD1Template(p, review), throwsFormatException);
  });
  test('mask-valid but unobserved features remain missing after decoding', () {
    final p = packed(), bytes = base64Decode(p['observedMask']['data']);
    bytes[0] &= ~1;
    p['observedMask']['data'] = base64Encode(bytes);
    final decoded = decodeTemplate(adaptD1Template(p, review));
    expect(decoded.mask.first, 0);
    expect(decoded.features.first.isNaN, isTrue);
  });
  test(
    'mirror correction is explicit and hand adaptation requires permission',
    () {
      final clip = raw();
      for (final frame in clip.frames) {
        for (final h in frame.hands) {
          for (final p in h ?? <List<double>>[]) {
            p[0] = 1 - p[0];
          }
        }
        for (final p in frame.pose) {
          p[0] = 1 - p[0];
        }
      }
      final reflected = LandmarkClip(
        frames: clip.frames,
        fps: clip.fps,
        aspect: clip.aspect,
        mirrored: true,
        dominantHand: 'right',
      );
      final t = adaptD1Template(packed(), review);
      expect(
        matchSign(normalizeClip(reflected, frames: 32), t).passed(.8),
        isFalse,
      );
      expect(
        matchSign(
          normalizeClip(reflected, frames: 32, correctMirror: true),
          t,
        ).passed(.8),
        isTrue,
      );
      expect(
        () => normalizeClip(
          raw(),
          targetDominantHand: 'left',
          adaptDominantHand: true,
        ),
        throwsFormatException,
      );
    },
  );
}
