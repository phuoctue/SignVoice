import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/native_landmark_source.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'controller_test.dart'
    show CameraService, FakeLandmarkSource, makeController, policy, ref;
import 'matcher_test.dart' show raw, reference;

class DurationService extends CameraService {
  DurationService(this.active);
  final double active;
  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) async {
    final t = await super.getSignTemplate(ref);
    return SignTemplate(
      frames: t.frames,
      fps: t.fps,
      scale: t.scale,
      features: t.features,
      mask: t.mask,
      timestampsMs: [
        for (var i = 0; i < t.frames; i++) active * i / (t.frames - 1),
      ],
      dominantHand: t.dominantHand,
      motion: t.motion,
      usable: t.usable,
    );
  }
}

Map<String, Object> clipJson(NormalizedClip c) => {
  'frames': c.frames,
  'dimensions': c.dimensions,
  'fps': c.fps,
  'features': c.features,
  'mask': c.mask,
  'timestampsMs': c.timestampsMs,
  'mirrored': c.mirrored,
  'dominantHand': c.dominantHand,
  'dominantHandAdapted': c.dominantHandAdapted,
  'capture': {
    'invalid': c.capture.invalid,
    'sourceFrames': c.capture.sourceFrames,
    'durationMs': c.capture.durationMs,
    'fps': c.capture.fps,
    'poseCoverage': c.capture.poseCoverage,
    'maxHandGapMs': c.capture.maxHandGapMs,
  },
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('recording budget starts with hands after 2 seconds idle', (
    tester,
  ) async {
    final service = CameraService(), source = FakeLandmarkSource();
    final c = makeController(service, source);
    await c.prepare();
    c.record();
    await tester.pump(const Duration(seconds: 3));
    await tester.pump(const Duration(seconds: 2));
    expect(c.phase, CameraPracticePhase.recording);
    expect(c.recordingProgress, 0);
    final samples = raw().frames;
    for (var i = 0; i < samples.length; i++) {
      source.events.add(
        LandmarkFrame(
          timestampMs: 2000 + i * 100.0,
          aspect: 1,
          hands: samples[i].hands,
          pose: samples[i].pose,
        ),
      );
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(c.phase, CameraPracticePhase.recording);
    expect(c.recordingProgress, closeTo(.32, .001));
    await tester.pump(const Duration(milliseconds: 1600));
    expect(c.phase, CameraPracticePhase.recording);
    expect(c.recordingProgress, closeTo(.96, .001));
    await tester.runAsync(c.finish);
    expect(c.phase, CameraPracticePhase.result);
    expect(c.match!.passed(.5), isTrue);
    expect(service.bodies.single['outcome'], 'PASS');
    c.dispose();
    await tester.runAsync(source.events.close);
  });
  testWidgets(
    'no hands waits exactly 8 seconds then fails and ignores late hands',
    (tester) async {
      final service = CameraService(), source = FakeLandmarkSource();
      final c = makeController(service, source);
      await c.prepare();
      c.record();
      await tester.pump(const Duration(seconds: 3));
      await tester.pump(const Duration(milliseconds: 7999));
      expect(c.phase, CameraPracticePhase.recording);
      expect(c.recordingProgress, 0);
      await tester.pump(const Duration(milliseconds: 1));
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pump();
      expect(c.phase, CameraPracticePhase.result);
      expect(c.reasons, contains('NO_HANDS'));
      expect(c.pending, isNull);
      expect(c.reportAttempt, isNull);
      expect(c.verdict, isNull);
      expect(service.bodies, isEmpty);
      final sample = raw().frames.first;
      source.events.add(
        LandmarkFrame(
          timestampMs: 9000,
          aspect: 1,
          hands: sample.hands,
          pose: sample.pose,
        ),
      );
      await tester.pump(const Duration(seconds: 3));
      expect(c.phase, CameraPracticePhase.result);
      expect(c.recordingProgress, 0);
      expect(service.bodies, isEmpty);
      c.dispose();
      await tester.runAsync(source.events.close);
    },
  );
  test(
    'real native warmUp channel preserves unsupported controller state',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      const channel = MethodChannel('signvoice/practice-landmarks');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        if (call.method == 'warmUp') {
          throw PlatformException(
            code: 'unsupported',
            message: 'Device unsupported',
          );
        }
        if (call.method == 'stop') return null;
        fail('Warmup failure must prevent camera start');
      });
      final c = CameraPracticeController(
        service: CameraService(),
        source: NativeLandmarkSource(),
        topicId: 'topic',
        entryId: 'entry',
        policy: policy,
        templateRef: ref,
      );
      addTearDown(() {
        c.dispose();
        messenger.setMockMethodCallHandler(channel, null);
        debugDefaultTargetPlatformOverride = null;
      });
      await c.prepare();
      expect(c.phase, CameraPracticePhase.error);
      expect(c.errorCode, 'unsupported');
      expect(c.error, 'Device unsupported');
    },
  );

  test(
    'shared vectors match V139/V141 web quality, score and duration policy',
    () async {
      final base = normalizeClip(raw(), frames: 32);
      final vectors = <Map<String, Object>>[];
      final actual =
          <({MatchQuality quality, List<String> reasons, double gapCredit})>[];
      final matches = <Map<String, Object>>[];
      final scores = <double>[];
      // Same metrics and masks reach both implementations, including strict overrides.
      final cases = [
        (
          name: 'permanently missing finger cannot hide in hand coverage',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          shifted: false,
          missingFinger: true,
          referenceFps: 10.0,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'low reference retains 4 fps floor',
          fps: 4.0,
          pose: 1.0,
          sparse: false,
          shifted: false,
          missingFinger: false,
          referenceFps: 4.0,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'below 4 fps floor',
          fps: 3.99,
          pose: 1.0,
          sparse: false,
          shifted: false,
          missingFinger: false,
          referenceFps: 4.0,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: '7 fps / 10 reference',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'below 6.4 fps',
          fps: 6.39,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'sparse pose is optional by default',
          fps: 7.0,
          pose: .75,
          sparse: true,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'shifted observations',
          fps: 7.0,
          pose: 1.0,
          sparse: true,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: true,
          gap: 0.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'sampling gap tolerance',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 280.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'sampling gap gives capped numeric feedback',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 286.0,
          overrides: <String, double>{},
          usable: true,
        ),
        (
          name: 'explicit 250 ms boundary',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 250.0,
          overrides: <String, double>{'maxGapMs': 250},
          usable: true,
        ),
        (
          name: 'explicit 250 ms exceeded caps confidence',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 250.01,
          overrides: <String, double>{'maxGapMs': 250},
          usable: true,
        ),
        (
          name: 'explicit fps floor',
          fps: 7.0,
          pose: 1.0,
          sparse: false,
          missingFinger: false,
          referenceFps: 10.0,
          shifted: false,
          gap: 0.0,
          overrides: <String, double>{'minFps': 8},
          usable: true,
        ),
      ];
      for (final v in cases) {
        List<int> mask(bool query) => [
          for (var i = 0; i < base.mask.length; i++)
            if ((query && v.missingFinger && i % 134 >= 3 && i % 134 <= 17) ||
                v.sparse &&
                    i % 134 < 130 &&
                    (query && v.shifted
                        ? i ~/ 134 >= 20 && i ~/ 134 < 28
                        : i ~/ 134 >= 4 && i ~/ 134 < 12))
              0
            else
              base.mask[i],
        ];
        final r = NormalizedClip(
          frames: base.frames,
          fps: v.referenceFps,
          features: base.features,
          mask: mask(false),
          timestampsMs: base.timestampsMs,
          mirrored: false,
          dominantHand: 'right',
          capture: base.capture,
        );
        final q = NormalizedClip(
          frames: base.frames,
          fps: v.fps,
          features: base.features,
          mask: mask(true),
          timestampsMs: base.timestampsMs,
          mirrored: false,
          dominantHand: 'right',
          capture: CaptureQuality(
            invalid: false,
            sourceFrames: 10,
            durationMs: 700,
            fps: v.fps,
            poseCoverage: v.pose,
            maxHandGapMs: [v.gap, v.gap],
          ),
        );
        final t = reference(r);
        final result = assessQuality(
          q,
          r,
          t,
          policy: QualityPolicy(
            minFps: v.overrides['minFps'],
            maxGapMs: v.overrides['maxGapMs'],
          ),
        );
        expect(result.quality.usable, v.usable, reason: v.name);
        if (v.missingFinger || v.gap == 286 || v.gap == 250.01) {
          expect(result.quality.scoreCap, 1, reason: v.name);
          expect(result.quality.penaltyFactor, lessThan(1), reason: v.name);
        }
        actual.add(result);
        scores.add(
          matchSign(
            q,
            t,
            qualityPolicy: QualityPolicy(
              minFps: v.overrides['minFps'],
              maxGapMs: v.overrides['maxGapMs'],
            ),
          ).score,
        );
        matches.add({
          'query': clipJson(q),
          'template': {
            'version': 1,
            'featureSchema': 'signvoice-hands-pose-134-v1',
            'frames': t.frames,
            'dimensions': 134,
            'fps': t.fps,
            'scale': t.scale,
            'features': t.features,
            'mask': t.mask,
            'timestampsMs': t.timestampsMs,
            'mirrored': t.mirrored,
            'dominantHand': t.dominantHand,
            'allowMirror': t.allowMirror,
            'motion': t.motion,
            'quality': {'usable': t.usable},
          },
          'options': {'quality': v.overrides},
        });
        vectors.add({
          'query': clipJson(q),
          'reference': clipJson(r),
          'template': {
            'quality': {'usable': true},
            'fps': v.referenceFps,
            'allowMirror': false,
            'mirrored': false,
            'dominantHand': 'right',
            'motion': 'dynamic',
          },
          'overrides': v.overrides,
        });
      }
      final durations = <Map<String, Object>>[];
      final durationActual = <int>[];
      for (final active in [700.0, 3000.0, 5500.0, 8000.0]) {
        final c = CameraPracticeController(
          service: DurationService(active),
          source: FakeLandmarkSource(),
          topicId: 'topic',
          entryId: 'entry',
          policy: policy,
          templateRef: ref,
        );
        await c.warmUp();
        for (final mode in RecordingDurationMode.values) {
          c.durationMode = mode;
          durations.add({'active': active, 'mode': mode.name});
          durationActual.add(c.recordingDuration.inMilliseconds);
        }
        c.dispose();
        await (c.source as FakeLandmarkSource).events.close();
      }
      final process = await Process.start('node', [
        'test/camera_practice/web_quality_vectors.mjs',
      ]);
      final output = process.stdout.transform(utf8.decoder).join();
      final errors = process.stderr.transform(utf8.decoder).join();
      process.stdin.write(
        jsonEncode({
          'vectors': vectors,
          'durations': durations,
          'matches': matches,
        }),
      );
      await process.stdin.close();
      expect(await process.exitCode, 0, reason: await errors);
      final web = jsonDecode(await output) as Map;
      var maxScoreDifference = 0.0;
      for (var i = 0; i < cases.length; i++) {
        final webScore = (web['matches'][i]['score'] as num).toDouble();
        final difference = (scores[i] - webScore).abs() * 100;
        if (difference > maxScoreDifference) maxScoreDifference = difference;
        expect(difference, lessThan(1e-6), reason: cases[i].name);
        expect(
          actual[i].gapCredit,
          closeTo(web['quality'][i]['gapCredit'], 1e-9),
          reason: cases[i].name,
        );
        expect(
          actual[i].quality.scoreCap,
          web['quality'][i]['quality']['scoreCap'],
        );
        expect(
          actual[i].reasons,
          web['quality'][i]['reasons'],
          reason: cases[i].name,
        );
        expect(
          actual[i].quality.usable,
          web['quality'][i]['quality']['usable'],
          reason: cases[i].name,
        );
        expect(
          actual[i].quality.coverage,
          web['quality'][i]['quality']['coverage'],
        );
        expect(
          actual[i].quality.poseCoverage,
          web['quality'][i]['quality']['poseCoverage'],
        );
      }
      expect(durationActual, web['durations']);
      expect(durationActual.sublist(4, 8), [4500, 3500, 5500, 4000]);
      debugPrint(
        'G1 V52: ${cases.length} vectors; max score difference $maxScoreDifference /100',
      );
    },
  );
}
