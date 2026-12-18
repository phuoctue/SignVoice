import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';

import 'controller_test.dart';
import 'matcher_test.dart' show raw, reference;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'warm template without camera, reuse when opening and retrying',
    () async {
      final service = CameraService(), source = FakeLandmarkSource();
      final c = makeController(service, source);
      await c.warmUp();
      expect(source.starts, 0);
      expect(c.recordingDuration.inMilliseconds, 2500);
      await c.prepare();
      await c.cancel();
      await c.prepare();
      expect(service.templateRequests, 1);
      c.durationMode = RecordingDurationMode.long;
      expect(c.recordingDuration.inMilliseconds, 3200);
      c.dispose();
      await source.events.close();
    },
  );
  test(
    'reference replay retains 50 percent pass and rejects missing hands',
    () {
      final clip = normalizeClip(raw(), frames: 32);
      final serviceTemplate = reference(clip);
      expect(matchSign(clip, serviceTemplate).passed(.5), isTrue);
      NormalizedClip changed(List<double> features, List<int> mask) =>
          NormalizedClip(
            frames: clip.frames,
            fps: clip.fps,
            features: features,
            mask: mask,
            timestampsMs: clip.timestampsMs,
            mirrored: false,
            dominantHand: 'right',
            capture: clip.capture,
          );
      final wrong = changed([
        for (var i = 0; i < clip.features.length; i++)
          clip.features[i] + (i % 134 < 126 ? 1 : 0),
      ], clip.mask);
      final wrongResult = matchSign(wrong, serviceTemplate);
      expect(wrongResult.quality.usable, isTrue);
      expect(
        wrongResult.score,
        lessThan(matchSign(clip, serviceTemplate).score),
      );
      final missing = changed(clip.features, [
        for (var i = 0; i < clip.mask.length; i++)
          i % 134 < 130 ? 0 : clip.mask[i],
      ]);
      expect(matchSign(missing, serviceTemplate).quality.usable, isFalse);
      expect(matchSign(missing, serviceTemplate).passed(.5), isFalse);
    },
  );
  test('sparse pose defaults to optional and honors the explicit gate', () {
    final original = reference(normalizeClip(raw(), frames: 32));
    final mask = List<int>.of(original.mask);
    for (var t = 0; t < 8; t++) {
      for (var d = 0; d < 132; d++) {
        mask[t * 134 + d] = 0;
      }
    }
    final template = SignTemplate(
      frames: original.frames,
      fps: 6,
      scale: original.scale,
      features: original.features,
      mask: mask,
      timestampsMs: [for (final t in original.timestampsMs) t * 2],
      dominantHand: 'right',
      motion: 'dynamic',
      usable: true,
    );
    final decoded = decodeTemplate(template);
    final replay = NormalizedClip(
      frames: decoded.frames,
      fps: 6,
      features: decoded.features,
      mask: decoded.mask,
      timestampsMs: decoded.timestampsMs,
      mirrored: false,
      dominantHand: 'right',
      capture: const CaptureQuality(
        invalid: false,
        sourceFrames: 10,
        durationMs: 1400,
        fps: 6,
        poseCoverage: .75,
        maxHandGapMs: [0, 0],
      ),
    );
    final result = matchSign(replay, template);
    expect(result.reasons, isNot(contains('POSE_COVERAGE')));
    expect(result.quality.usable, isTrue);
    final strict = matchSign(
      replay,
      template,
      qualityPolicy: const QualityPolicy(minPoseCoverage: .8),
    );
    expect(strict.reasons, isNot(contains('POSE_COVERAGE')));
    expect(strict.quality.penalties, contains('POSE_COVERAGE'));
    expect(strict.quality.usable, isTrue);
    expect(strict.score.isFinite, isTrue);
  });
}
