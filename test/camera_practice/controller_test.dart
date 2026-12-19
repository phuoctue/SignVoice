import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart'
    show cameraScorerVersion;
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'matcher_test.dart' show raw, reference;

import 'package:sign_voice/features/learning/camera_practice/normalize.dart';

const policy = CameraPolicy(
  enabled: true,
  requiredForProgress: true,
  scoreThreshold: .82,
  qualityThreshold: .8,
  scorerVersion: 'landmark-dtw-v1',
  bypassReasons: cameraBypassReasons,
);
const ref = SignTemplateRef(
  status: 'READY',
  url: '/sign-media/tpl/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json',
  version: '1',
);

class FakeLandmarkSource implements LandmarkSource {
  final events = StreamController<LandmarkFrame>.broadcast(sync: true);
  int starts = 0, stops = 0;
  Completer<void>? opening;
  Object? startError;
  @override
  LandmarkSourceStatus status = LandmarkSourceStatus.stopped;
  @override
  Stream<LandmarkFrame> get frames => events.stream;
  @override
  Future<void> start() async {
    starts++;
    await opening?.future;
    if (startError case final err?) {
      if (err is LandmarkSourceException && err.code == 'permission_denied') {
        status = LandmarkSourceStatus.permissionDenied;
      }
      throw err;
    }
    status = LandmarkSourceStatus.running;
  }

  @override
  Future<void> stop() async {
    stops++;
    status = LandmarkSourceStatus.stopped;
  }
}

class CameraService extends LearningService {
  final bodies = <LearningRecord>[];
  int templateRequests = 0;
  bool offline = false;
  Object? failure;
  CameraAttemptVerdict verdict = const CameraAttemptVerdict(
    passed: false,
    bypass: true,
    unlocked: true,
    bestScore: null,
  );
  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) async {
    templateRequests++;
    return reference(normalizeClip(raw(), frames: 32));
  }

  @override
  Future<CameraAttemptVerdict> postCameraAttempt(
    String topicId,
    LearningRecord body,
  ) async {
    bodies.add(Map.of(body));
    if (failure != null) throw failure!;
    if (offline) {
      throw NetworkException();
    }
    if (body['outcome'] != 'BYPASS' && verdict.bypass) {
      return const CameraAttemptVerdict(passed: false, bypass: false, unlocked: false, bestScore: null);
    }
    return verdict;
  }
}

CameraPracticeController makeController(
  CameraService service,
  FakeLandmarkSource source,
) => CameraPracticeController(
  service: service,
  source: source,
  topicId: 'topic',
  entryId: 'entry',
  policy: policy,
  templateRef: ref,
);
void main() {
  test('unavailability is offered after a real failure and clears progression only', () async {
    final service = CameraService();
    final source = FakeLandmarkSource();
    final c = makeController(service, source);
    expect(c.unavailableReason, isNull);
    await c.bypass('NO_CAMERA');
    expect(service.bodies, isEmpty);
    source.startError = const LandmarkSourceException('no_camera', 'No camera');
    await c.prepare();
    expect(c.unavailableReason, 'NO_CAMERA');
    await c.bypass('NO_CAMERA');
    expect(service.bodies.single['bypassReason'], 'NO_CAMERA');
    expect(service.bodies.single['score'], 0);
    expect(
      cameraCleared({
        'cameraStatus': 'NOT_APPLICABLE',
        'signTemplate': {'status': 'READY', 'version': '1', 'url': ref.url},
      }, policy),
      isTrue,
    );
    c.dispose();
  });
  for (final code in [
    'CAMERA_TEMPLATE_UNAVAILABLE',
    'CAMERA_TEMPLATE_MISMATCH',
  ]) {
    test(
      '$code discards stale scoring, requires reload and allows bypass with a fresh null ref',
      () async {
        final service = CameraService()
          ..failure = ApiException(message: code, statusCode: 409, code: code);
        final source = FakeLandmarkSource(),
            c = makeController(service, source);
        c.pending = {
          'attemptId': 'old_scored_1',
          'entryId': 'entry',
          'outcome': 'PASS',
          'score': .9,
          'quality': .9,
          'templateVersion': '1',
          'scorerVersion': 'landmark-dtw-v1',
          'reasons': <String>[],
          'durationMs': 2000,
        };
        await c.retrySubmission();
        expect(c.pending, isNull);
        expect(c.hasTemplate, isFalse);
        expect(c.error, contains('tải lại bài'));
        expect(c.error, isNot(contains('khi có mạng')));
        await c.retrySubmission();
        await c.prepare();
        expect(service.bodies, hasLength(1));
        expect(source.starts, 0);
        service.failure = null;
        final refreshed = CameraPracticeController(
          service: service,
          source: source,
          topicId: 'topic',
          entryId: 'entry',
          policy: policy,
          templateRef: null,
        );
        await refreshed.bypass('NO_TEMPLATE');
        expect(service.bodies, hasLength(2));
        expect(service.bodies.last['templateVersion'], 'none');
        expect(service.bodies.last['bypassReason'], 'NO_TEMPLATE');
        expect(service.bodies.last['attemptId'], isNot('old_scored_1'));
        expect(refreshed.verdict?.unlocked, isTrue);
        c.dispose();
        refreshed.dispose();
        await source.events.close();
      },
    );
  }

  testWidgets('short movement stays local and can be retaken', (tester) async {
    final service = CameraService(), source = FakeLandmarkSource();
    final c = makeController(service, source);
    await tester.runAsync(c.prepare);
    c.record();
    await tester.pump(const Duration(seconds: 3));
    for (final frame in raw().frames.take(2)) {
      source.events.add(
        LandmarkFrame(
          timestampMs: frame.timestampMs,
          aspect: 1,
          hands: frame.hands,
          pose: frame.pose,
        ),
      );
    }
    await tester.runAsync(c.finish);
    expect(c.phase, CameraPracticePhase.result);
    expect(c.reasons, ['TOO_SHORT']);
    expect(service.bodies, isEmpty);
    await tester.runAsync(c.prepare);
    expect(c.phase, CameraPracticePhase.ready);
    await tester.runAsync(() => c.cancel());
    c.dispose();
    await tester.runAsync(source.events.close);
  });

  test('invalid metrics discard the attempt and offer a retake', () async {
    final service = CameraService()
      ..failure = ValidationException(
        message: 'invalid',
        code: 'INVALID_CAMERA_METRICS',
      );
    final source = FakeLandmarkSource(), c = makeController(service, source);
    c.pending = {'attemptId': 'attempt', 'outcome': 'FAIL'};
    await c.retrySubmission();
    expect(c.phase, CameraPracticePhase.result);
    expect(c.reasons, contains('NO_HANDS'));
    expect(c.error, isNull);
    expect(c.pending, isNull);
    expect(c.reportAttempt, isNull);
    expect(c.verdict, isNull);
    await c.retrySubmission();
    expect(service.bodies, hasLength(1));
    c.dispose();
    await source.events.close();
  });

  test('double activation preserves the same pending attempt after a lost response', () async {
    final service = CameraService()..offline = true,
        source = FakeLandmarkSource(),
        c = makeController(service, source);
    await Future.wait([c.bypass('ACCESSIBILITY'), c.bypass('ACCESSIBILITY')]);
    expect(service.bodies.length, 1);
    // CAMSF: the submission names the scorer compiled into this build, not the server policy's, so an old build gets the 409 reload.
    expect(policy.scorerVersion, 'landmark-dtw-v1');
    expect(service.bodies.single['scorerVersion'], cameraScorerVersion);
    service.offline = false;
    await c.retrySubmission();
    expect(service.bodies.last, service.bodies.first);
    c.dispose();
    await source.events.close();
  });

  testWidgets('recording scores locally but displays only server verdict', (
    tester,
  ) async {
    final service = CameraService()
          ..verdict = const CameraAttemptVerdict(
            passed: false,
            bypass: false,
            unlocked: false,
            bestScore: .99,
          ),
        source = FakeLandmarkSource(),
        c = makeController(service, source);
    await tester.runAsync(c.prepare);
    c.record();
    await tester.pump(const Duration(seconds: 3));
    expect(c.phase, CameraPracticePhase.recording);
    final frames = raw().frames;
    List<List<double>> interpolate(
      List<List<double>> a,
      List<List<double>> b,
      double t,
    ) => List.generate(
      a.length,
      (i) =>
          List.generate(a[i].length, (j) => a[i][j] + (b[i][j] - a[i][j]) * t),
    );
    for (var i = 0; i < 15; i++) {
      final lo = i ~/ 2, hi = (lo + 1).clamp(0, 7), t = (i % 2) / 2;
      source.events.add(
        LandmarkFrame(
          timestampMs: i * 100.0,
          aspect: 1,
          hands: List.generate(
            2,
            (h) => interpolate(frames[lo].hands[h]!, frames[hi].hands[h]!, t),
          ),
          pose: interpolate(frames[lo].pose, frames[hi].pose, t),
        ),
      );
    }
    await tester.runAsync(c.finish);
    expect(c.match?.quality.usable, isTrue);
    expect(c.match!.score, greaterThan(.95));
    expect(c.verdict?.passed, isFalse);
    expect(c.verdict?.unlocked, isFalse);
    expect(service.bodies.single['outcome'], 'PASS');
    expect(service.bodies.single['scorerVersion'], cameraScorerVersion);
    expect(service.bodies.single.keys, isNot(contains('hands')));
    expect(c.preview.value, isNull);
    c.dispose();
    await tester.runAsync(source.events.close);
  });
  testWidgets(
    '429 preserves same attempt, waits, and conflict needs a fresh lesson',
    (tester) async {
      final service = CameraService()
            ..failure = ApiException(message: 'limit', statusCode: 429),
          source = FakeLandmarkSource(),
          c = makeController(service, source);
      await c.bypass('ACCESSIBILITY');
      expect(c.waiting, isTrue);
      final attempt = c.pending!['attemptId'];
      await c.retrySubmission();
      expect(service.bodies.length, 1);
      await tester.pump(const Duration(seconds: 2));
      service.failure = ApiException(
        message: 'conflict',
        statusCode: 409,
        code: 'CAMERA_ATTEMPT_CONFLICT',
      );
      await c.retrySubmission();
      expect(service.bodies.last['attemptId'], attempt);
      expect(c.pending, isNull);
      expect(c.verdict, isNull);
      c.dispose();
      await tester.runAsync(source.events.close);
    },
  );

  test(
    'lost response retries identical id and body and trusts server verdict',
    () async {
      final service = CameraService()..offline = true,
          source = FakeLandmarkSource(),
          c = makeController(service, source);
      addTearDown(() => source.events.close());
      addTearDown(c.dispose);
      await c.bypass('ACCESSIBILITY');
      expect(c.phase, CameraPracticePhase.error);
      expect(c.pending, isNotNull);
      expect(c.verdict, isNull);
      service.offline = false;
      await c.retrySubmission();
      expect(c.verdict?.bypass, isTrue);
      expect(c.verdict?.passed, isFalse);
      expect(service.bodies[1], service.bodies[0]);
    },
  );
  test('cancel while permission is pending stops late camera and never enters ready', () async {
    final source = FakeLandmarkSource()..opening = Completer<void>(),
        c = makeController(CameraService(), source);
    addTearDown(() => source.events.close());
    final opening = c.prepare();
    await Future<void>.delayed(Duration.zero);
    await c.cancel();
    source.opening!.complete();
    await opening;
    expect(c.phase, CameraPracticePhase.idle);
    expect(source.status, LandmarkSourceStatus.stopped);
    expect(c.preview.value, isNull);
    c.dispose();
  });
  testWidgets('countdown is 3-2-1, cancels cleanly before recording', (
    tester,
  ) async {
    final source = FakeLandmarkSource(),
        c = makeController(CameraService(), source);
    await c.prepare();
    expect(c.phase, CameraPracticePhase.ready);
    c.record();
    expect(c.countdown, 3);
    await tester.pump(const Duration(seconds: 1));
    expect(c.countdown, 2);
    await tester.pump(const Duration(seconds: 1));
    expect(c.countdown, 1);
    await tester.runAsync(c.cancel);
    await tester.pump(const Duration(seconds: 5));
    expect(c.phase, CameraPracticePhase.idle);
    expect(c.pending, isNull);
    expect(source.events.hasListener, isFalse);
    c.dispose();
    await tester.runAsync(source.events.close);
  });

  test(
    'startError permission_denied and camera_busy set errorCode and calm hints',
    () async {
      final source = FakeLandmarkSource()
        ..startError = const LandmarkSourceException(
          'permission_denied',
          'Chưa cấp quyền',
        );
      final c = makeController(CameraService(), source);
      addTearDown(() => source.events.close());
      addTearDown(c.dispose);
      await c.prepare();
      expect(c.phase, CameraPracticePhase.error);
      expect(c.errorCode, 'permission_denied');
      expect(
        c.error,
        contains('Cài đặt > Ứng dụng > SignVoice > Quyền > Camera'),
      );

      source.startError = const LandmarkSourceException('camera_busy', 'Busy');
      await c.prepare();
      expect(c.phase, CameraPracticePhase.error);
      expect(c.errorCode, 'camera_busy');
      expect(c.error, contains('ứng dụng khác'));
    },
  );
}
