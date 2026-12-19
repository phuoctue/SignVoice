import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';

final golden = jsonDecode(
  File('apps/website/lib/sign-practice/__fixtures__/python-golden.json')
      .readAsStringSync(),
) as Map;
List<double> floats(String data, int size) {
  final bytes = ByteData.sublistView(base64Decode(data));
  return List.generate(
    bytes.lengthInBytes ~/ size,
    (i) => size == 4
        ? bytes.getFloat32(i * size, Endian.little)
        : bytes.getFloat64(i * size, Endian.little),
  );
}

LandmarkClip raw() {
  final h = floats(golden['handsF64LE'], 8), p = floats(golden['poseF64LE'], 8);
  return LandmarkClip(
    fps: 10,
    aspect: 1,
    mirrored: false,
    dominantHand: 'right',
    frames: List.generate(
      8,
      (i) => LandmarkSample(
        timestampMs: i * 100.0,
        hands: List.generate(
          2,
          (s) => List.generate(
            21,
            (j) => h.sublist(
              i * 126 + s * 63 + j * 3,
              i * 126 + s * 63 + j * 3 + 3,
            ),
          ),
        ),
        pose: List.generate(
          33,
          (j) => p.sublist(i * 132 + j * 4, i * 132 + j * 4 + 4),
        ),
      ),
    ),
  );
}

SignTemplate reference(NormalizedClip c) => SignTemplate(
  frames: c.frames,
  fps: c.fps,
  scale: 0.0001,
  features: c.features
      .map((v) => v.isFinite ? (v / 0.0001).round() : 0)
      .toList(),
  mask: c.mask,
  timestampsMs: c.timestampsMs,
  dominantHand: 'right',
  motion: 'dynamic',
  usable: true,
);
void main() {
  test('DTW agrees with both Python real reference clips within 1e-5', () {
    final refs = floats(golden['referencesF32LE'], 4);
    const size = 32 * 134;
    for (var i = 0; i < 2; i++) {
      expect(
        dtwDistance(
          refs.sublist(0, size),
          refs.sublist(i * size, (i + 1) * size),
        ),
        closeTo(golden['distances'][i], 1e-5),
      );
    }
  });
  test('normalization agrees with Python before quantization within 1e-5', () {
    final actual = normalizeClip(raw(), frames: 32),
        expected = floats(golden['normalizedF32LE'], 4);
    for (var i = 0; i < expected.length; i++) {
      expect(
        actual.features[i],
        closeTo(expected[i], 1e-5),
        reason: 'feature $i',
      );
    }
  });
  test('band and run limit reject arbitrary phase stretching', () {
    final q = [
      0,
      0,
      0,
      0,
      1,
      1,
      1,
      1,
    ].expand((v) => List.filled(134, v.toDouble())).toList();
    final r = [
      0,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
    ].expand((v) => List.filled(134, v.toDouble())).toList();
    expect(dtwDistance(q, r, frames: 8), 0);
    expect(dtwDistance(q, r, frames: 8, band: 0), 3 / 8);
    expect(dtwDistance(q, r, frames: 8, maxRun: 1), greaterThan(0));
  });
  test('missing hands, frozen and reversed phases are unscorable', () {
    final normal = normalizeClip(raw(), frames: 32),
        template = reference(normal);
    expect(matchSign(normal, template).passed(0.8), isTrue);
    final clip = raw();
    final frozen = LandmarkClip(
      frames: [
        for (final f in clip.frames)
          LandmarkSample(
            timestampMs: f.timestampMs,
            hands: clip.frames.first.hands,
            pose: clip.frames.first.pose,
          ),
      ],
      fps: 10,
      aspect: 1,
      mirrored: false,
      dominantHand: 'right',
    );
    expect(
      matchSign(normalizeClip(frozen, frames: 32), template).reasons,
      contains('FROZEN_INPUT'),
    );
    final reversed = LandmarkClip(
      frames: [
        for (var i = 0; i < 8; i++)
          LandmarkSample(
            timestampMs: i * 100.0,
            hands: clip.frames[7 - i].hands,
            pose: clip.frames[7 - i].pose,
          ),
      ],
      fps: 10,
      aspect: 1,
      mirrored: false,
      dominantHand: 'right',
    );
    final reverse = matchSign(normalizeClip(reversed, frames: 32), template);
    expect(reverse.reasons, ['REVERSED_PHASE']);
    expect(reverse.quality.usable, isFalse);
    expect(reverse.score, 0);
    final missing = LandmarkClip(
      frames: [
        for (final f in clip.frames)
          LandmarkSample(
            timestampMs: f.timestampMs,
            hands: [null, null],
            pose: f.pose,
          ),
      ],
      fps: 10,
      aspect: 1,
      mirrored: false,
      dominantHand: 'right',
    );
    expect(
      matchSign(normalizeClip(missing, frames: 32), template).quality.usable,
      isFalse,
    );
  });
}
