import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/native_landmark_source.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('signvoice/practice-landmarks');
  const events = EventChannel('signvoice/practice-landmarks/events');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  final calls = <String>[];

  setUp(() {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    calls.clear();
    messenger.setMockMethodCallHandler(methods, (call) async {
      calls.add(call.method);
      if (call.method == 'start') expect(call.arguments, {'front': true});
      return {'ready': true, 'delegate': 'CPU'};
    });
    messenger.setMockMethodCallHandler(
      MethodChannel(events.name),
      (_) async => null,
    );
  });
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    messenger.setMockMethodCallHandler(methods, null);
    messenger.setMockMethodCallHandler(MethodChannel(events.name), null);
  });

  Future<void> emit(Object value) async {
    await messenger.handlePlatformMessage(
      events.name,
      const StandardMethodCodec().encodeSuccessEnvelope(value),
      (_) {},
    );
    await Future<void>.delayed(Duration.zero);
  }

  Map<String, Object?> frame({double stamp = 100}) => {
    'schema': 'signvoice-hands-pose-134-v1',
    'timestampMs': stamp,
    'aspect': 0.75,
    'mirrored': false,
    'hands': [
      List.generate(21, (i) => [i / 100, 0.2, -0.1]),
      null,
    ],
    'pose': List.generate(33, (_) => [0.2, 0.3, -0.1, 0.8]),
    'handConfidence': [0.9, null],
    'fps': 10.0,
    'processingMs': 75.0,
  };

  test('detector error retry waits for native stop before restarting', () async {
    final stopped = Completer<void>();
    var starts = 0;
    messenger.setMockMethodCallHandler(methods, (call) async {
      if (call.method == 'stop') await stopped.future;
      if (call.method == 'start') starts++;
      return {'ready': true, 'delegate': starts == 1 ? 'GPU' : 'CPU'};
    });
    final source = NativeLandmarkSource();
    final received = <LandmarkFrame>[];
    final errors = <Object>[];
    final sub = source.frames.listen(received.add, onError: errors.add);
    await source.start();
    await emit({
      'type': 'unavailable', 'code': 'detector_failed',
      'message': 'Detector failed',
    });
    expect(source.status, LandmarkSourceStatus.unavailable);
    expect(errors.single, isA<LandmarkSourceException>());
    final retry = source.start();
    await Future<void>.delayed(Duration.zero);
    expect(starts, 1, reason: 'Previous camera cleanup is still pending');
    stopped.complete();
    await retry;
    await emit(frame(stamp: 1)..['delegate'] = 'CPU');
    expect(source.status, LandmarkSourceStatus.running);
    expect(source.delegate, 'CPU');
    expect(received.single.timestampMs, 1);
    await source.stop();
    await sub.cancel();
  });

  test(
    'starts once, decodes anatomical slots, and never sends pixels',
    () async {
      final source = NativeLandmarkSource();
      final received = <LandmarkFrame>[];
      final sub = source.frames.listen(received.add);
      await source.start();
      await source.start();
      await emit(frame());
      expect(source.status, LandmarkSourceStatus.running);
      expect(received.single.hands[0]![9], [0.09, 0.2, -0.1]);
      expect(received.single.hands[1], isNull);
      expect(received.single.pose[11][3], 0.8);
      expect(received.single.aspect, 0.75);
      expect(calls, ['start']);
      await source.stop();
      await emit(frame(stamp: 200));
      expect(received, hasLength(1));
      expect(calls, ['start', 'stop']);
      expect(source.status, LandmarkSourceStatus.stopped);
      await sub.cancel();
    },
  );

  test(
    'permission denial is explicit and cancels event subscription',
    () async {
      messenger.setMockMethodCallHandler(methods, (call) async {
        if (call.method == 'start') {
          throw PlatformException(
            code: 'permission_denied',
            message: 'Camera denied',
          );
        }
        return null;
      });
      final source = NativeLandmarkSource();
      await expectLater(
        source.start(),
        throwsA(isA<LandmarkSourceException>()),
      );
      expect(source.status, LandmarkSourceStatus.permissionDenied);
      await source.stop();
    },
  );

  test(
    'rejects malformed/mirrored/stale data and stops on native errors',
    () async {
      final source = NativeLandmarkSource();
      final received = <LandmarkFrame>[];
      final errors = <Object>[];
      final sub = source.frames.listen(received.add, onError: errors.add);
      await source.start();
      await emit(frame()..['hands'] = [[], null]);
      expect(received, isEmpty);
      expect(errors.single, isA<LandmarkSourceException>());
      await source.start();
      await emit(frame());
      await emit(frame(stamp: 99));
      expect(received, hasLength(1));
      await emit({
        'type': 'unavailable',
        'code': 'paused',
        'message': 'Camera paused',
      });
      expect(source.status, LandmarkSourceStatus.unavailable);
      expect(errors, hasLength(2));
      await source.stop();
      await sub.cancel();
    },
  );

  test('unsupported platforms do not invoke the native channel', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    final source = NativeLandmarkSource();
    await expectLater(source.start(), throwsA(isA<LandmarkSourceException>()));
    expect(source.status, LandmarkSourceStatus.unavailable);
    expect(calls, isEmpty);
  });

  test(
    'stop fences a late start response and shares concurrent starts',
    () async {
      final pending = Completer<Map<String, Object>>();
      messenger.setMockMethodCallHandler(methods, (call) {
        calls.add(call.method);
        return call.method == 'start' ? pending.future : Future.value(null);
      });
      final source = NativeLandmarkSource();
      final firstStart = source.start();
      final secondStart = source.start();
      await source.stop();
      pending.complete({'ready': true, 'delegate': 'CPU'});
      await firstStart;
      await secondStart;
      expect(calls, ['start', 'stop']);
      expect(source.status, LandmarkSourceStatus.stopped);
    },
  );

  test('missing pose remains missing; mirrored pixels and nonfinite hands fail closed', () async {
    final source = NativeLandmarkSource();
    final received = <LandmarkFrame>[];
    final errors = <Object>[];
    final sub = source.frames.listen(received.add, onError: errors.add);
    await source.start();
    await emit(
      frame()..['pose'] = List.generate(33, (_) => List.filled(4, double.nan)),
    );
    expect(received.single.pose[11][0].isNaN, isTrue);
    await emit(frame(stamp: 101)..['mirrored'] = true);
    expect(source.status, LandmarkSourceStatus.unavailable);
    await source.start();
    final invalid = frame(stamp: 200);
    ((invalid['hands'] as List)[0] as List)[0] = [double.nan, 0.2, 0.1];
    await emit(invalid);
    expect(received, hasLength(1));
    expect(errors, hasLength(2));
    await source.stop();
    await sub.cancel();
  });

  test(
    'native transport error and absent plugin explain unsupported capture',
    () async {
      final source = NativeLandmarkSource();
      final errors = <Object>[];
      final sub = source.frames.listen((_) {}, onError: errors.add);
      await source.start();
      await messenger.handlePlatformMessage(
        events.name,
        const StandardMethodCodec().encodeErrorEnvelope(
          code: 'camera_disconnected',
          message: 'Camera disconnected',
        ),
        (_) {},
      );
      await Future<void>.delayed(Duration.zero);
      expect(source.status, LandmarkSourceStatus.unavailable);
      expect(
        (errors.single as LandmarkSourceException).code,
        'camera_disconnected',
      );
      messenger.setMockMethodCallHandler(methods, null);
      await expectLater(
        source.start(),
        throwsA(
          isA<LandmarkSourceException>().having(
            (e) => e.code,
            'code',
            'unsupported',
          ),
        ),
      );
      await source.stop();
      await sub.cancel();
    },
  );

  test('startup error preserves native diagnostic details', () async {
    messenger.setMockMethodCallHandler(methods, (call) async {
      if (call.method == 'start') {
        throw PlatformException(
          code: 'detector_failed', message: 'Detector failed',
          details: {
            'exceptionClass': 'IllegalArgumentException',
            'message': 'Invalid rotation', 'width': 640, 'height': 480,
            'rotation': 45, 'delegate': 'GPU',
          },
        );
      }
      return null;
    });
    final source = NativeLandmarkSource();
    await expectLater(source.start(), throwsA(
      isA<LandmarkSourceException>().having(
        (e) => e.diagnostic, 'diagnostic',
        'IllegalArgumentException: Invalid rotation (640x480, 45°, GPU)',
      ),
    ));
    await source.stop();
  });

  test('malformed diagnostic fields never become arbitrary display text', () async {
    final source = NativeLandmarkSource();
    final errors = <LandmarkSourceException>[];
    final sub = source.frames.listen((_) {}, onError: (Object error) {
      errors.add(error as LandmarkSourceException);
    });
    await source.start();
    await emit({
      'type': 'unavailable', 'code': 'detector_failed', 'message': 'Detector failed',
      'diagnostic': {
        'exceptionClass': 'owner@example.com', 'message': 'private',
        'width': 640, 'height': 480, 'rotation': 90, 'delegate': 'CPU',
      },
    });
    expect(errors.single.message, 'Detector failed');
    expect(errors.single.diagnostic, isNull);
    await source.stop();
    await sub.cancel();
  });

  test('diagnostic allowlist drops embedded payloads, credentials and arbitrary classes', () async {
    final source = NativeLandmarkSource();
    final errors = <LandmarkSourceException>[];
    final sub = source.frames.listen(
      (_) {},
      onError: (Object error) => errors.add(error as LandmarkSourceException),
    );
    for (final message in [
      'access_token=demo landmarks=[0.12,0.34] pixels=[123] owner@example.com https://private.test C:\\private /data/owner 0987654321',
      'GL_INVALID_ENUM access_token=demo landmarks=[0.12,0.34]',
      '${'x' * 300}\n\u202e',
    ]) {
      await source.start();
      await emit({
        'type': 'unavailable',
        'code': 'detector_failed',
        'message': 'Detector failed',
        'diagnostic': {
          'exceptionClass': 'SecretOwner123',
          'message': message,
          'width': 640,
          'height': 480,
          'rotation': 90,
          'delegate': 'CPU',
        },
      });
      expect(
        errors.last.diagnostic,
        'Exception: ${message.startsWith('GL_') ? 'GL_INVALID_ENUM' : 'Detector failure'} (640x480, 90°, CPU)',
      );
    }
    await source.start();
    await emit({
      'type': 'unavailable',
      'code': 'detector_failed',
      'message': 'Detector failed',
      'diagnostic': {
        'exceptionClass': 'RuntimeException',
        'message': 'GL_INVALID_ENUM',
        'width': 123456789,
        'height': -1,
        'rotation': 999,
        'delegate': 'CPU',
      },
    });
    expect(errors.last.diagnostic, isNull);
    await source.stop();
    await sub.cancel();
  });
}
