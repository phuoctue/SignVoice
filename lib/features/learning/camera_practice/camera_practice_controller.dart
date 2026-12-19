import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';

import '../../../services/api/api_exception.dart';
import '../../../services/learning/learning_service.dart';
import '../../../services/sign_ai/media_access_error.dart';
import 'active_span.dart';
import 'camera_api_model.dart';
import 'guidance.dart';
import 'landmark_frame.dart';
import 'matcher.dart';
import 'normalize.dart';
import 'native_landmark_source.dart';
import 'template.dart';

enum RecordingDurationMode { auto, short, long, custom }

int customRecordingDurationMs(num value) =>
    value.isFinite ? ((value / 500).round() * 500).clamp(2000, 8000) : 4000;

enum CameraPracticePhase {
  idle,
  permission,
  loading,
  ready,
  countdown,
  recording,
  scoring,
  result,
  error,
}

MatchResult _scoreCapture(({LandmarkClip clip, SignTemplate template}) data) =>
    matchSign(
      normalizeClip(
        data.clip,
        frames: data.template.frames,
        correctMirror: true,
      ),
      data.template,
    );

class CameraPracticeController extends ChangeNotifier {
  CameraPracticeController({
    required this.service,
    required this.source,
    required this.topicId,
    required this.entryId,
    required this.policy,
    required this.templateRef,
    this.onConfirmed,
    this.submitAttempt = true,
    this.assignmentId,
  }) : _sessionEpoch = service.cameraSessionEpoch {
    _sessionSignals = service.cameraSessionSignals;
    _sessionSignals.addListener(_sessionEnded);
  }
  final int _sessionEpoch;
  late final Listenable _sessionSignals;
  void _sessionEnded() {
    unawaited(
      cancel().then((_) {
        if (!_disposed) {
          error = 'Phiên học đã kết thúc. Hãy mở lại bài học.';
          _phase(CameraPracticePhase.error);
        }
      }),
    );
  }

  final LearningService service;
  final LandmarkSource source;
  final String topicId, entryId;
  final CameraPolicy policy;
  final SignTemplateRef? templateRef;
  final void Function(CameraAttemptVerdict)? onConfirmed;
  final bool submitAttempt;
  final String? assignmentId;
  final preview = ValueNotifier<LandmarkFrame?>(null);
  CameraPracticePhase phase = CameraPracticePhase.idle;
  CameraAttemptVerdict? verdict;
  MatchResult? match;
  Map<String, dynamic>? previousComponents;
  Map<String, dynamic>? _lastComponents;
  int adviceVariant = 0, _attemptCount = 0;
  LearningRecord? pending;
  LearningRecord? reportAttempt;
  String? error;
  String? errorCode;
  String? errorDiagnostic;
  List<String> reasons = [];
  int countdown = 3;
  bool waiting = false;
  bool templateStale = false;
  bool _disposed = false;
  int _generation = 0;
  Timer? _timer, _cooldown;
  StreamSubscription<LandmarkFrame>? _subscription;
  SignTemplate? _template, _needFor;
  HandsNeeded? _need;
  HandsNeeded? get handsNeeded {
    final t = _template;
    if (t == null) return null;
    if (!identical(t, _needFor)) {
      _needFor = t;
      _need = handsNeededOf(t);
    }
    return _need;
  }

  ActiveSpan? _span;
  double? _aspect;
  double _captureAspect = 1;
  bool _mirrored = false;
  Future<SignTemplate>? _warming;
  int _warmUpGeneration = 0;
  int unscorableStreak = 0;
  RecordingDurationMode durationMode = RecordingDurationMode.auto;
  int customDurationMs = 4000;
  double recordingProgress = 0;
  bool _recordingStarted = false;

  Duration get recordingDuration {
    if (durationMode == RecordingDurationMode.custom) {
      return Duration(
        milliseconds: customRecordingDurationMs(customDurationMs),
      );
    }
    final t = _template;
    final active = t == null ? 3000.0 : templateActiveDurationMs(t);
    final padding = switch (durationMode) {
      RecordingDurationMode.short => 500,
      RecordingDurationMode.auto => 1500,
      RecordingDurationMode.long => 2500,
      RecordingDurationMode.custom => 0,
    };
    return Duration(milliseconds: (active + padding).round().clamp(2500, 7000));
  }

  /// Prepare assets without requesting camera permission or collecting frames.
  Future<void> warmUp() async {
    if (_disposed || !hasTemplate) return;
    final token = _warmUpGeneration;
    final future = _warming ??= service.getSignTemplate(templateRef!);
    try {
      final results = await Future.wait([
        future,
        if (source is NativeLandmarkSource)
          (source as NativeLandmarkSource).warmUp(),
      ]);
      if (!_disposed && token == _warmUpGeneration) {
        _template = results.first as SignTemplate;
        notifyListeners(); // the idle pre-check shows which hands this sign needs
      }
    } catch (_) {
      if (token == _warmUpGeneration) _warming = null;
      rethrow;
    }
  }

  bool get hasTemplate =>
      !templateStale && templateRef?.available(policy) == true;
  bool get busy => [
    CameraPracticePhase.permission,
    CameraPracticePhase.loading,
    CameraPracticePhase.countdown,
    CameraPracticePhase.recording,
    CameraPracticePhase.scoring,
  ].contains(phase);
  bool current(int token) => !_disposed && token == _generation;
  void _phase(CameraPracticePhase value) {
    if (_disposed) {
      return;
    }
    phase = value;
    notifyListeners();
  }

  String _id() => List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();

  Future<void> prepare() async {
    if (_disposed || busy || pending != null || templateStale) {
      return;
    }
    _phase(CameraPracticePhase.loading);
    await cancel(preserveWarmUp: true);
    if (_disposed) {
      return;
    }
    final token = ++_generation;
    error = null;
    errorCode = null;
    errorDiagnostic = null;
    match = null;
    verdict = null;
    reasons = [];
    if (!hasTemplate) {
      error = 'Từ này chưa có mẫu camera khả dụng.';
      _phase(CameraPracticePhase.error);
      return;
    }
    _phase(CameraPracticePhase.loading);
    try {
      service.checkCameraSession(_sessionEpoch);
      await warmUp();
      if (!current(token)) return;
      final template = _template!;
      service.checkCameraSession(_sessionEpoch);
      if (!current(token)) {
        return;
      }
      if (!template.usable) {
        throw const FormatException('TEMPLATE_UNUSABLE');
      }
      _template = template;
      _phase(CameraPracticePhase.permission);
      _subscription = source.frames.listen(
        (frame) => _frame(frame, token),
        onError: (Object e) {
          if (current(token)) {
            unawaited(_captureError(e));
          }
        },
      );
      await source.start();
      if (!current(token)) {
        await source.stop();
        return;
      }
      _phase(CameraPracticePhase.ready);
    } catch (e) {
      if (current(token)) {
        await _captureError(e);
      }
    }
  }

  void record() {
    if (_disposed || phase != CameraPracticePhase.ready || _template == null) {
      return;
    }
    final token = _generation;
    countdown = 3;
    _phase(CameraPracticePhase.countdown);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!current(token)) {
        timer.cancel();
        return;
      }
      countdown--;
      if (countdown > 0) {
        notifyListeners();
        return;
      }
      timer.cancel();
      _span = ActiveSpan(motion: _template!.motion, stopOnPause: false);
      _aspect = null;
      recordingProgress = 0;
      _recordingStarted = false;
      _phase(CameraPracticePhase.recording);
      _timer = Timer(const Duration(seconds: 8), () {
        if (current(token)) unawaited(finish());
      });
    });
  }

  void _frame(LandmarkFrame frame, int token) {
    if (!current(token)) {
      return;
    }
    preview.value = frame;
    if (phase != CameraPracticePhase.recording) {
      return;
    }
    try {
      if (_aspect != null && (_aspect! - frame.aspect).abs() > .001) {
        throw const FormatException('CAMERA_ORIENTATION_CHANGED');
      }
      _aspect = frame.aspect;
      _captureAspect = frame.aspect;
      _mirrored = frame.mirrored;
      final sample = LandmarkSample(
        timestampMs: frame.timestampMs,
        hands: frame.hands,
        pose: frame.pose,
      );
      _span!.push(sample, frame.aspect);
      if (!_recordingStarted && frame.hands.any((hand) => hand?.length == 21)) {
        _recordingStarted = true;
        _timer?.cancel();
        final duration = recordingDuration.inMilliseconds;
        var elapsed = 0;
        _timer = Timer.periodic(const Duration(milliseconds: 100), (timer) {
          if (!current(token)) {
            timer.cancel();
            return;
          }
          elapsed += 100;
          recordingProgress = (elapsed / duration).clamp(0, 1);
          notifyListeners();
          if (elapsed >= duration) unawaited(finish());
        });
      }
    } catch (e) {
      unawaited(_captureError(e));
    }
  }

  Future<void> _stopCapture() async {
    _timer?.cancel();
    _timer = null;
    final subscription = _subscription;
    _subscription = null;
    await Future.wait([
      if (subscription != null) subscription.cancel(),
      if (subscription != null || source.status != LandmarkSourceStatus.stopped)
        source.stop(),
    ]);
    if (!_disposed) {
      preview.value = null;
    }
  }

  Future<void> _captureError(Object e) async {
    final token = _generation;
    await _stopCapture();
    if (!current(token)) {
      return;
    }
    _span?.clear();
    _span = null;
    errorDiagnostic = e is LandmarkSourceException ? e.diagnostic : null;
    if (e is LandmarkSourceException) {
      final normalized = e.code.toLowerCase();
      if (normalized == 'permission_denied' ||
          normalized == 'not_allowed' ||
          source.status == LandmarkSourceStatus.permissionDenied) {
        errorCode = 'permission_denied';
        error = mediaAccessError('permission').message;
      } else if (normalized == 'no_camera' || normalized == 'not_found') {
        errorCode = 'no_camera';
        error = 'Không tìm thấy camera trên thiết bị này. Hãy kiểm tra thiết bị rồi thử lại.';
      } else if (normalized == 'camera_busy' ||
          normalized == 'not_readable' ||
          normalized == 'in_use') {
        errorCode = 'camera_busy';
        error = 'Camera đang được ứng dụng khác sử dụng. Hãy đóng ứng dụng đó rồi thử lại.';
      } else if (normalized == 'unsupported') {
        errorCode = 'unsupported';
        error = e.message;
      } else {
        errorCode = e.code;
        error = e.message;
      }
    } else if (e is FormatException &&
        e.message == 'CAMERA_ORIENTATION_CHANGED') {
      errorCode = 'orientation_changed';
      error = 'Hướng máy vừa thay đổi. Hãy giữ cố định và thử lại.';
    } else {
      errorCode = 'capture_error';
      error = 'Chưa xử lý được camera hoặc mẫu đối chiếu. Hãy thử lại.';
    }
    _phase(CameraPracticePhase.error);
  }

  Future<void> finish() async {
    if (phase != CameraPracticePhase.recording || _span == null) {
      return;
    }
    final token = _generation, segment = _span!.finish(), template = _template!;
    _span!.clear();
    _span = null;
    _phase(CameraPracticePhase.scoring);
    try {
      await _stopCapture();
      if (!current(token)) {
        return;
      }
      reasons = segment.reasons;
      if (reasons.isEmpty) {
        match = await compute(_scoreCapture, (
          clip: LandmarkClip(
            frames: segment.frames,
            fps: 10,
            aspect: _captureAspect,
            mirrored: _mirrored,
            dominantHand: 'right',
          ),
          template: template,
        ));
        previousComponents = _lastComponents;
        _lastComponents = match?.components;
        adviceVariant = _attemptCount++ % 2;
        if (!current(token)) {
          segment.frames.clear();
          return;
        }
        reasons = match!.reasons;
      }
      segment.frames.clear();
      if (reasons.contains('NO_HANDS') || reasons.contains('TOO_SHORT')) {
        _showCaptureRetry();
        return;
      }
      final usable = match?.quality.usable == true && reasons.isEmpty;
      final score = usable ? (match!.score * 10000).round() / 10000 : 0.0;
      final quality = match?.quality.scalar ?? 0.0;
      final passed =
          usable &&
          score >= policy.scoreThreshold &&
          quality >= policy.qualityThreshold;
      pending = {
        'attemptId': _id(),
        'entryId': entryId.toLowerCase(),
        'score': score,
        'quality': quality,
        'reasons': reasons,
        'templateVersion': templateRef!.version,
        'scorerVersion': cameraScorerVersion,
        'durationMs': segment.durationMs.round().clamp(0, 120000),
        'outcome': passed ? 'PASS' : 'FAIL',
        if (assignmentId != null && assignmentId!.isNotEmpty)
          'assignmentId': assignmentId!.toLowerCase(),
      };
      if (!submitAttempt) {
        final attemptId = pending!['attemptId'] as String;
        reportAttempt = Map<String, dynamic>.of(pending!);
        pending = null;
        final localVerdict = CameraAttemptVerdict(
          passed: passed,
          bypass: false,
          unlocked: passed,
          bestScore: usable ? score : null,
          attemptId: attemptId,
        );
        verdict = localVerdict;
        unscorableStreak = usable ? 0 : unscorableStreak + 1;
        _phase(CameraPracticePhase.result);
        onConfirmed?.call(localVerdict);
        return;
      }
      await retrySubmission();
    } catch (e) {
      if (current(token)) {
        error = 'Chưa chấm được lượt này. Hãy thử lại.';
        _phase(CameraPracticePhase.error);
      }
    }
  }

  void _showCaptureRetry() {
    pending = null;
    reportAttempt = null;
    match = null;
    verdict = null;
    unscorableStreak++;
    _phase(CameraPracticePhase.result);
  }

  String? get unavailableReason {
    final reason = errorCode == 'permission_denied'
        ? 'PERMISSION_DENIED'
        : errorCode == 'no_camera'
        ? 'NO_CAMERA'
        : null;
    return phase == CameraPracticePhase.error &&
            reason != null &&
            policy.bypassReasons.contains(reason)
        ? reason
        : null;
  }

  Future<void> bypass(String reason) async {
    if (_disposed ||
        busy ||
        pending != null ||
        templateStale ||
        !policy.bypassReasons.contains(reason)) {
      return;
    }
    if ((reason == 'NO_CAMERA' || reason == 'PERMISSION_DENIED') &&
        unavailableReason != reason) {
      return;
    }
    _phase(CameraPracticePhase.scoring);
    await cancel();
    if (_disposed) {
      return;
    }
    match = null;
    reasons = [];
    verdict = null;
    pending = {
      'attemptId': _id(),
      'entryId': entryId.toLowerCase(),
      'score': 0.0,
      'quality': 0.0,
      'reasons': <String>[],
      'templateVersion': templateRef?.version ?? 'none',
      'scorerVersion': cameraScorerVersion,
      'durationMs': 0,
      'outcome': 'BYPASS',
      'bypassReason': reason,
      if (assignmentId != null && assignmentId!.isNotEmpty)
        'assignmentId': assignmentId!.toLowerCase(),
    };
    await retrySubmission();
  }

  Future<void> retrySubmission() async {
    if (_disposed ||
        pending == null ||
        waiting ||
        _sendingToken == _generation) {
      return;
    }
    final token = _generation, body = Map<String, dynamic>.of(pending!);
    reportAttempt = body;
    _sendingToken = token;
    error = null;
    errorCode = null;
    errorDiagnostic = null;
    _phase(CameraPracticePhase.scoring);
    try {
      service.checkCameraSession(_sessionEpoch);
      final reply = await service.postCameraAttempt(topicId, body);
      if (!current(token)) {
        return;
      }
      reportAttempt = {
        ...body,
        'outcome': reply.bypass
            ? 'BYPASS'
            : reply.passed
            ? 'PASS'
            : 'FAIL',
      };
      pending = null;
      verdict = reply;
      unscorableStreak = match?.quality.usable == true
          ? 0
          : unscorableStreak + 1;
      _phase(CameraPracticePhase.result);
      onConfirmed?.call(
        CameraAttemptVerdict(
          passed: reply.passed,
          bypass: reply.bypass,
          bypassReason: reply.bypassReason ?? body['bypassReason'] as String?,
          unlocked: reply.unlocked,
          bestScore: reply.bestScore,
          attemptId: body['attemptId'] as String,
        ),
      );
    } catch (e) {
      if (!current(token)) {
        return;
      }
      final api = e is ApiException ? e : null;
      if (api?.statusCode == 400 && api?.code == 'INVALID_CAMERA_METRICS') {
        reasons = const ['NO_HANDS'];
        _showCaptureRetry();
        return;
      }
      if (api?.statusCode == 429) {
        waiting = true;
        _cooldown?.cancel();
        _cooldown = Timer(const Duration(seconds: 2), () {
          if (current(token)) {
            waiting = false;
            notifyListeners();
          }
        });
        error = 'Bạn thao tác hơi nhanh. Hãy chờ rồi gửi lại cùng lượt.';
      } else if (api?.code == 'CAMERA_TEMPLATE_UNAVAILABLE' ||
          api?.code == 'CAMERA_TEMPLATE_MISMATCH') {
        pending = null;
        _template = null;
        templateStale = true;
        error = 'Mẫu đối chiếu đã thay đổi hoặc không còn khả dụng. Hãy tải lại bài học.';
      } else if (api?.code == 'CAMERA_ATTEMPT_CONFLICT') {
        pending = null;
        error = 'Lượt này đã có dữ liệu khác trên máy chủ. Hãy tải lại bài trước khi thử lượt mới.';
      } else if (api?.code == 'CAMERA_SCORER_MISMATCH' ||
          api?.code == 'CAMERA_LESSON_LOCKED' ||
          api?.code == 'CAMERA_REQUIRED') {
        pending = null;
        error = 'Chính sách hoặc tiến độ đã thay đổi. Hãy tải lại bài học.';
      } else if (api?.statusCode == 401 ||
          api?.statusCode == 403 ||
          api?.code == 'SESSION_CHANGED') {
        pending = null;
        error = 'Phiên học đã kết thúc. Hãy mở lại bài học sau khi đăng nhập.';
      } else if (e is NetworkException) {
        error = 'Chưa gửi được kết quả. Bài tiếp theo vẫn khóa; hãy gửi lại cùng lượt khi có mạng.';
      } else {
        pending = null;
        error = 'Chưa gửi được kết quả. Hãy thử lại.';
      }
      _phase(CameraPracticePhase.error);
    } finally {
      if (_sendingToken == token) _sendingToken = null;
    }
  }

  int? _sendingToken;
  Future<void> cancel({bool preserveWarmUp = false}) async {
    ++_generation;
    if (!preserveWarmUp && _template == null) {
      ++_warmUpGeneration;
      _warming = null;
    }
    _cooldown?.cancel();
    waiting = false;
    reportAttempt = null;
    pending = null;
    error = null;
    errorCode = null;
    errorDiagnostic = null;
    _span?.clear();
    _span = null;
    await _stopCapture();
    if (!_disposed) {
      _phase(CameraPracticePhase.idle);
    }
  }

  @override
  void dispose() {
    if (_disposed) {
      return;
    }
    _sessionSignals.removeListener(_sessionEnded);
    preview.value = null;
    _disposed = true;
    ++_generation;
    _timer?.cancel();
    _cooldown?.cancel();
    _span?.clear();
    pending = null;
    _template = null;
    unawaited(_stopCapture().catchError((Object _) {}));
    preview.dispose();
    super.dispose();
  }
}
