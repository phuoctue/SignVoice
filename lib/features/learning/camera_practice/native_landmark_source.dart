import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'landmark_frame.dart';

/// Android CameraX + MediaPipe. The channel transports landmarks only.
class NativeLandmarkSource implements LandmarkSource {
  NativeLandmarkSource({this.front = true, this.withPreview = false});

  final bool front;
  final bool withPreview;
  int? _textureId;
  int? get textureId => _textureId;
  static const _methods = MethodChannel('signvoice/practice-landmarks');
  static const _events = EventChannel('signvoice/practice-landmarks/events');
  final _frames = StreamController<LandmarkFrame>.broadcast();
  StreamSubscription<dynamic>? _subscription;
  Future<void>? _starting;
  Future<void>? _stopping;
  int _generation = 0;
  double _lastStamp = -1;
  String get delegate => _delegate;
  String _delegate = 'unknown';

  @override
  Stream<LandmarkFrame> get frames => _frames.stream;
  @override
  LandmarkSourceStatus get status => _status;
  LandmarkSourceStatus _status = LandmarkSourceStatus.stopped;

  Future<void> warmUp() async {
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      try {
        await _methods.invokeMethod<void>('warmUp');
      } catch (error) {
        throw _exception(error);
      }
    }
  }

  @override
  Future<void> start() {
    if (_starting case final pending?) return pending;
    if (_status == LandmarkSourceStatus.running) return Future.value();
    final future = _start(++_generation);
    _starting = future;
    return future.whenComplete(() => _starting = null);
  }

  Future<void> _start(int token) async {
    _status = LandmarkSourceStatus.starting;
    try {
      if (_stopping case final pending?) await pending;
      if (token != _generation) return;
      if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) {
        throw const LandmarkSourceException(
          'unsupported',
          'Thực hành camera trên thiết bị này chưa được hỗ trợ.',
        );
      }
      _lastStamp = -1;
      _subscription = _events.receiveBroadcastStream().listen(
        (event) {
          if (token != _generation) return;
          try {
            if (event is Map && event['type'] == 'unavailable') {
              throw LandmarkSourceException(
                event['code'] as String? ?? 'unavailable',
                event['message'] as String? ??
                    'Camera tạm thời không khả dụng.',
                diagnostic: _diagnostic(event['diagnostic']),
              );
            }
            final frame = _decode(event);
            if (event['delegate'] == 'GPU' || event['delegate'] == 'CPU') {
              _delegate = event['delegate'] as String;
            }
            if (frame.timestampMs <= _lastStamp) return;
            _lastStamp = frame.timestampMs;
            _frames.add(frame);
          } catch (error) {
            _fail(_exception(error));
          }
        },
        onError: (Object error) {
          if (token == _generation) _fail(_exception(error));
        },
        onDone: () {
          if (token == _generation) {
            _fail(const LandmarkSourceException('closed', 'Camera đã dừng.'));
          }
        },
      );
      final result = await _methods.invokeMapMethod<String, dynamic>('start', {
        'front': front,
        if (withPreview) 'preview': true,
      });
      if (token != _generation) return;
      if (result?['ready'] != true) {
        throw const LandmarkSourceException(
          'unavailable',
          'Không thể mở camera.',
        );
      }
      _status = LandmarkSourceStatus.running;
      _textureId = result?['textureId'] as int?;
      _delegate = result?['delegate'] as String? ?? 'unknown';
    } catch (error) {
      final failure = _exception(error);
      if (token == _generation) {
        _status = failure.code == 'permission_denied'
            ? LandmarkSourceStatus.permissionDenied
            : LandmarkSourceStatus.unavailable;
        ++_generation;
        await _subscription?.cancel();
        _subscription = null;
      }
      throw failure;
    }
  }

  void _fail(LandmarkSourceException failure) {
    _textureId = null;
    _status = failure.code == 'permission_denied'
        ? LandmarkSourceStatus.permissionDenied
        : LandmarkSourceStatus.unavailable;
    ++_generation;
    final subscription = _subscription;
    _subscription = null;
    unawaited(subscription?.cancel());
    _stopping = _stopNative();
    unawaited(_stopping);
    _frames.addError(failure);
  }

  @override
  Future<void> stop() async {
    _textureId = null;
    ++_generation;
    _status = LandmarkSourceStatus.stopped;
    final subscription = _subscription;
    _subscription = null;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      _stopping = _stopNative();
      await _stopping;
    }
    await subscription?.cancel();
  }

  Future<void> _stopNative() async {
    try {
      await _methods.invokeMethod<void>('stop');
    } on PlatformException {
      // Native lifecycle cleanup also stops the camera when the engine detaches.
    } on MissingPluginException {
      // No native resources exist when the platform implementation is absent.
    }
  }

  static String? _diagnostic(Object? value) {
    if (value is! Map) return null;
    final type = value['exceptionClass'], message = value['message'];
    final width = value['width'], height = value['height'];
    final rotation = value['rotation'], delegate = value['delegate'];
    if (type is! String ||
        !RegExp(r'^[A-Za-z][A-Za-z0-9_$]{0,79}$').hasMatch(type) ||
        message is! String ||
        width is! int ||
        height is! int ||
        rotation is! int ||
        width < 1 ||
        width > 16384 ||
        height < 1 ||
        height > 16384 ||
        rotation < 0 ||
        rotation > 359 ||
        (delegate != 'CPU' && delegate != 'GPU')) {
      return null;
    }
    const classes = {
      'MediaPipeException',
      'IllegalArgumentException',
      'IllegalStateException',
      'RuntimeException',
      'IOException',
      'SecurityException',
      'UnsatisfiedLinkError',
      'LinkageError',
      'Exception',
    };
    // Only fixed diagnostic vocabulary crosses the native/display boundary.
    const messages = [
      'GL_INVALID_ENUM',
      'GL_INVALID_VALUE',
      'GL_INVALID_OPERATION',
      'GL_OUT_OF_MEMORY',
      'Invalid rotation',
      'Model checksum mismatch',
    ];
    final safeType = classes.contains(type) ? type : 'Exception';
    final safeMessage =
        messages.where(message.contains).firstOrNull ?? 'Detector failure';
    return '$safeType: ${String.fromCharCodes(safeMessage.runes.take(120))} '
        '(${width}x$height, $rotation°, $delegate)';
  }

  static LandmarkSourceException _exception(Object error) => switch (error) {
    LandmarkSourceException() => error,
    PlatformException() => LandmarkSourceException(
      error.code,
      error.message ?? 'Camera tạm thời không khả dụng.',
      diagnostic: _diagnostic(error.details),
    ),
    MissingPluginException() => const LandmarkSourceException(
      'unsupported',
      'Thiết bị chưa hỗ trợ bộ trích tay và tư thế trên máy.',
    ),
    _ => const LandmarkSourceException(
      'invalid_frame',
      'Dữ liệu camera không hợp lệ.',
    ),
  };

  static LandmarkFrame _decode(dynamic event) {
    void require(bool valid) {
      if (!valid) throw const FormatException('Invalid landmark frame');
    }

    double number(dynamic value, {bool missing = false}) {
      require(value is num);
      final result = (value as num).toDouble();
      require(result.isFinite || (missing && result.isNaN));
      return result;
    }

    require(event is Map);
    final data = event as Map;
    require(data['schema'] == 'signvoice-hands-pose-134-v1');
    require(data['mirrored'] == false);
    final stamp = number(data['timestampMs']);
    final aspect = number(data['aspect']);
    require(stamp >= 0 && aspect > 0);
    require(data['hands'] is List && (data['hands'] as List).length == 2);
    final hands = (data['hands'] as List)
        .map<List<List<double>>?>((hand) {
          if (hand == null) return null;
          require(hand is List && hand.length == 21);
          return (hand as List)
              .map((point) {
                require(point is List && point.length == 3);
                return List<double>.unmodifiable(
                  (point as List).map((v) => number(v)),
                );
              })
              .toList(growable: false);
        })
        .toList(growable: false);
    require(data['pose'] is List && (data['pose'] as List).length == 33);
    final pose = (data['pose'] as List)
        .map((point) {
          require(point is List && point.length == 4);
          final p = (point as List)
              .map((v) => number(v, missing: true))
              .toList();
          require(
            p.every((v) => v.isNaN) ||
                (p.every((v) => v.isFinite) && p[3] >= 0 && p[3] <= 1),
          );
          return List<double>.unmodifiable(p);
        })
        .toList(growable: false);
    require(
      data['handConfidence'] is List &&
          (data['handConfidence'] as List).length == 2,
    );
    final confidence = (data['handConfidence'] as List)
        .map<double?>((value) {
          if (value == null) return null;
          final score = number(value);
          require(score >= 0 && score <= 1);
          return score;
        })
        .toList(growable: false);
    final fps = number(data['fps']);
    final processing = number(data['processingMs']);
    require(fps >= 0 && processing >= 0);
    return LandmarkFrame(
      timestampMs: stamp,
      aspect: aspect,
      hands: List.unmodifiable(
        hands.map((h) => h == null ? null : List<List<double>>.unmodifiable(h)),
      ),
      pose: List.unmodifiable(pose),
      handConfidence: List.unmodifiable(confidence),
      fps: fps,
      processingMs: processing,
      front: data['front'] == true,
    );
  }
}
