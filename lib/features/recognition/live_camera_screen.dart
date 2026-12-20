import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../l10n/l10n.dart';
import '../../services/api/sign_stream_connection.dart';
import '../../services/api/user_error.dart';
import '../../services/sign_ai/camera_capture.dart';
import '../../services/sign_ai/camera_diagnostic.dart';
import '../../services/sign_ai/camera_sentence.dart';
import '../../services/sign_ai/diagnostic_export.dart';
import '../../services/sign_ai/media_access_error.dart';
import '../../services/sign_ai/observation_pacer.dart';
import '../../services/sign_ai/sign_ai_access.dart';
import '../../services/sign_ai/sign_ai_config.dart';
import '../../services/sign_ai/sign_capture_flow.dart';
import '../../services/sign_ai/speech_output.dart';
import '../../services/sign_ai/stream_timing.dart';
import '../../widgets/ui.dart' show AppCard, showAdaptivePanel, toast;
import '../home/communication_hub.dart';
import '../onboarding/sign_recognition_guide.dart';

const _ink = Color(0xFF111827);
const _card = Color(0xFF202938);
const _green = Color(0xFF43A047);
const _red = Color(0xFFE34B43);
const _muted = Color(0xFFAAB7CA);
const _leftHandColor = Color(0xFF22D3EE);
const _rightHandColor = Color(0xFFFB923C);

const _skeletonPrefKey = 'sign_camera_skeleton';

const _cameraModeOptions = <(String, String)>[
  ('words', 'Từ/cụm từ'),
  ('letters', 'Chữ cái'),
  ('digits', 'Chữ số'),
  ('all', 'Chữ và số'),
];

String _cameraModeLabel(BuildContext context, String mode) {
  final l10n = context.l10n;
  return switch (mode) {
    'letters' => l10n.restModeLetters,
    'digits' => l10n.restModeDigits,
    'all' => l10n.restModeAll,
    _ => l10n.restModeWords,
  };
}

class LiveCameraScreen extends StatefulWidget {
  const LiveCameraScreen({
    super.key,
    this.cameraFactory = createSignCamera,
    this.channelFactory = WebSocketChannel.connect,
    this.ticketLoader,
    this.diagnosticsEnabled = const bool.fromEnvironment('CAMERA_DIAGNOSTICS'),
    this.diagnosticExporter = exportDiagnostic,
    this.translateSentence,
  });
  final SignCamera Function({required bool front}) cameraFactory;
  final WebSocketChannel Function(Uri) channelFactory;
  final Future<String> Function()? ticketLoader;
  final bool diagnosticsEnabled;
  final Future<String> Function(String) diagnosticExporter;
  final TranslateSignSentence? translateSentence;
  @override
  State<LiveCameraScreen> createState() => _LiveCameraScreenState();
}

class _LiveCameraScreenState extends State<LiveCameraScreen>
    with WidgetsBindingObserver {
  SignCamera? _camera;
  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _subscription;
  StreamSubscription<LocalHandObservation>? _localSubscription;
  StreamSubscription<CapturedFrame>? _pixelSubscription;
  final _localHands = ValueNotifier<LocalHandObservation?>(null);
  int _localReceived = -10000;
  Timer? _localStale;
  final _clock = WidgetsBinding.instance.samplingClock.stopwatch()..start();
  final _diagnostic = CameraDiagnostic();
  bool _diagnosticBusy = false;
  final _speech = SpeechOutput();
  late final CameraSentenceTranslation _translation;
  AppState? _sentenceState;
  SignSuggestions? _suggestions;
  CameraRecognition? _recognition;
  bool _privacyOpening = false;
  String _url = SignAiConfig.defaultUrl, _mode = 'words', _status = 'idle';
  String? _error, _confirmed, _speechError;
  bool _localTrackingActive = false;
  bool _hasMeasuredHands = false;
  bool _front = true, _opening = false, _ready = false, _pending = false;
  AiAccessRequest? _aiAccess;
  bool _cameraReady = false, _cameraError = false, _starting = false;
  bool _liveObservations = false;
  bool _liveWordObservations = false;
  int _lastObservationSend = -1000;
  num _lastObservationStamp = -1000;
  final _observationPacer = ObservationPacer();
  static const _phaseObservationPacing = bool.fromEnvironment(
    'CAMERA_PHASE_PACING',
  );
  num? _pendingObservation;
  LocalHandObservation? _waitingObservation;
  bool _autoSpeak = false, _resume = false, _suspended = false;
  String _standaloneVoice = 'vi';
  String get _voiceLanguage => _sentenceState?.speechLanguage ?? _standaloneVoice;
  final _voiceFallbackNotices = <String>{};
  bool _showSkeleton = true;
  bool _savingConversation = false, _savedConversation = false;
  bool _showOtherCandidates = false;
  final _flow = SignCaptureFlow();
  Timer? _phaseTimer;
  CameraRecognition? _decision;
  int _durationMs = 3000;
  int _captureMs = 3000;
  String? _durationKey;
  final _remainingMs = ValueNotifier<int>(0);
  bool _segmentControl = false;
  int _segmentId = 0;
  int _captureStartedAt = 0;
  num? _windowStart;
  num _lastSentStamp = -1;
  int _previewSince = 0;
  Future<void>? _release;
  bool get _capturing => _flow.phase == SignPhase.capturing;
  bool get _acceptingResults =>
      _capturing || _flow.phase == SignPhase.recognising;
  bool _inCaptureWindow(num capturedAt) =>
      capturedAt >= _captureStartedAt &&
      capturedAt < _captureStartedAt + _captureMs;
  bool get _supportsHands => _mode == 'letters' || _mode == 'digits'
      ? _liveObservations
      : !_segmentControl && _liveWordObservations;
  final List<String> _fallbackSentence = [];
  int _generation = 0, _sequence = 0, _lastSend = -100, _lastResult = 0;
  int _protocol = 1, _hands = 0;
  StreamTiming _streamTiming = StreamTiming();
  final _landmarks = ValueNotifier<List<dynamic>>(const []);
  Timer? _watchdog;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _translation = CameraSentenceTranslation(
      widget.translateSentence ?? SignSentenceTranslator().translate,
    )..addListener(_translationChanged);
    unawaited(_loadSuggestions());
    unawaited(_loadPreferences());
  }

  void _translationChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _loadSuggestions() async {
    try {
      final suggestions = await SignSuggestions.load();
      if (mounted) setState(() => _suggestions = suggestions);
    } catch (_) {
      // The camera and sentence remain usable if the optional asset is missing.
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = context
        .dependOnInheritedWidgetOfExactType<AppScope>()
        ?.notifier;
    final key = 'sign_camera_capture_ms.${state?.accountId ?? 'guest'}';
    if (key != _durationKey) {
      _durationKey = key;
      _durationMs = 3000;
      unawaited(_loadDuration(key));
    }
    if (!identical(state, _sentenceState)) {
      _sentenceState?.removeListener(_syncSentence);
      _sentenceState = state;
      state?.addListener(_syncSentence);
    }
    _syncSentence(notify: false);
  }

  void _syncSentence({String? to, bool notify = true}) {
    if (_translation.setInput(
      _currentSentence(_sentenceState),
      from: _sentenceState?.sentenceSource ?? 'vi',
      to: to,
      notify: notify,
    )) {
      unawaited(_speech.stop());
    }
  }

  Future<void> _translateSentence() async {
    if (_privacyOpening) return;
    final revision = _translation.revision;
    _privacyOpening = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      if (prefs.getBool('sign_sentence_translation_privacy_seen') != true) {
        final accepted = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            scrollable: true,
            title: const Text('Quyền riêng tư khi dịch câu'),
            content: const Text(
              'Chỉ các từ trong câu và ngôn ngữ được gửi tới máy chủ SignVoice '
              'và dịch vụ dịch để ghép câu. Không gửi ảnh hoặc khung hình camera '
              'cho yêu cầu dịch câu.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Hủy'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Tiếp tục'),
              ),
            ],
          ),
        );
        if (accepted != true || !mounted) return;
        await prefs.setBool('sign_sentence_translation_privacy_seen', true);
      }
      if (!mounted || revision != _translation.revision) return;
      _privacyOpening = false;
      unawaited(_speech.stop());
      await _translation.run();
    } catch (_) {
      if (mounted) toast(context, context.l10n.translationUnavailable);
    } finally {
      _privacyOpening = false;
    }
  }

  Future<void> _loadDuration(String key) async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted || key != _durationKey) return;
    final value = prefs.get(key);
    if (value is int && value >= 2000 && value <= 6000 && value % 500 == 0) {
      setState(() => _durationMs = value);
    }
  }

  Future<void> _loadPreferences() async {
    // Explicit launch configuration must take priority over old saved URLs.
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    final skeleton = prefs.getBool(_skeletonPrefKey) ?? true;
    setState(() {
      _showSkeleton = skeleton;
      _autoSpeak = prefs.getBool('sign_camera_auto_speak') ?? false;
      _standaloneVoice = prefs.getString('sign_camera_voice_language') == 'en'
          ? 'en'
          : 'vi';
      _syncSentence(
        to: prefs.getString('sign_camera_translation_language') == 'en'
            ? 'en'
            : 'vi',
        notify: false,
      );
      if (!_opening && _camera == null) {
        if (SignAiConfig.configuredUrl.isEmpty) {
          _url = prefs.getString('sign_ai_service_url') ?? _url;
        }
        final mode = prefs.getString('sign_ai_mode');
        if (['words', 'letters', 'digits', 'all'].contains(mode)) {
          _mode = mode!;
        }
      }
    });
  }

  Future<void> _toggleSkeleton() async {
    final next = !_showSkeleton;
    setState(() => _showSkeleton = next);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_skeletonPrefKey, next);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      if (_opening && !_cameraReady && state == AppLifecycleState.inactive) {
        return;
      }
      _suspended = true;
      if (_camera == null && !_starting) return;
      unawaited(_stop(resume: true));
      unawaited(_speech.stop());
    } else if (state == AppLifecycleState.resumed) {
      _suspended = false;
      if (_resume) unawaited(_start());
    }
  }

  Future<void> _stop({bool pause = false, bool resume = false}) {
    _resume = resume;
    _phaseTimer?.cancel();
    if (pause) {
      _flow.pause();
    } else {
      _flow.stop();
    }
    _generation++;
    _aiAccess?.cancel();
    _aiAccess = null;
    _ready = false;
    _pending = false;
    _hasMeasuredHands = false;
    _watchdog?.cancel();
    _localStale?.cancel();
    final localSubscription = _localSubscription;
    _localSubscription = null;
    _localHands.value = null;
    _decision = null;
    _localTrackingActive = false;
    final pixelSubscription = _pixelSubscription;
    _pixelSubscription = null;
    final camera = _camera, channel = _channel, subscription = _subscription;
    if (camera is PixelDiagnosticCamera) {
      (camera as PixelDiagnosticCamera).setPixelDiagnostic(false);
    }
    _camera = null;
    _cameraReady = false;
    _channel = null;
    _subscription = null;
    if (mounted) {
      setState(() {
        _opening = false;
        _landmarks.value = const [];
        _confirmed = null;
        _recognition = null;
        _showOtherCandidates = false;
        _hands = 0;
        _status = 'idle';
      });
    }
    unawaited(localSubscription?.cancel());
    unawaited(pixelSubscription?.cancel());
    final transport = _releaseTransport(subscription, channel);
    if (camera == null) return transport;
    return _release = _closeCamera(camera, transport);
  }

  Future<void> _closeCamera(SignCamera camera, Future<void> transport) async {
    try {
      await camera.close();
    } catch (_) {
      /* Released by OS. */
    }
    await transport;
  }

  Future<void> _start() async {
    if (_starting) return;
    if (_suspended) {
      _resume = true;
      return;
    }
    _resume = false;
    _starting = true;
    var generation = _generation;
    try {
      await _release;
      if (!mounted || _suspended || generation != _generation) return;
      final stopping = _stop();
      generation = _generation;
      await stopping;
      if (!mounted || _suspended || generation != _generation) return;
      setState(() {
        _opening = true;
        _error = null;
        _cameraError = false;
        _status = 'requesting_camera';
      });
      // Request actual device permission before depending on the AI server.
      final camera = widget.cameraFactory(front: _front);
      _camera = camera;
      if (camera is PixelDiagnosticCamera) {
        final pixels = camera as PixelDiagnosticCamera;
        pixels.setPixelDiagnostic(
          _diagnostic.recording && _diagnostic.includePixels,
        );
        _pixelSubscription = pixels.diagnosticPixels.listen((frame) {
          if (!mounted || generation != _generation) return;
          final previousCount = _diagnostic.pixels.length;
          _diagnostic.addPixels(frame);
          if (_diagnostic.pixels.length != previousCount) setState(() {});
        });
      }
      if (camera is HandTrackingModeCamera) {
        (camera as HandTrackingModeCamera).setTrackingMode(_mode);
      }
      await camera.initialize();
      if (!mounted || generation != _generation) return;
      final streamStart = _clock.elapsedMilliseconds;
      if (camera is LocalTrackingCamera) {
        _localSubscription = (camera as LocalTrackingCamera).localTracking
            .listen((observation) {
              if (!mounted || _camera != camera) return;
              final received = _clock.elapsedMilliseconds;
              final age = observation.captureAgeMs;
              final stamp =
                  observation.timestampMs ??
                  observation.handObservation?['timestamp_ms'] as num?;
              final capturedAt = age != null
                  ? received - age
                  : stamp == null
                  ? received
                  : streamStart + stamp;
              // Reject old detector callbacks before they can repaint or extend
              // the lifetime of the current preview.
              if (capturedAt < _previewSince || received - capturedAt >= 450) {
                return;
              }
              _localReceived = received;
              if (_diagnostic.recording) {
                _diagnostic.add({
                  'kind': 'local',
                  'client_received_ms': _localReceived,
                  'timestamp_ms':
                      observation.timestampMs ??
                      observation.handObservation?['timestamp_ms'],
                  'hands': observation.landmarks.length,
                  'fps': observation.fps,
                  'processing_ms': observation.processingMs,
                  'capture_source': observation.captureSource,
                  'capture_age_ms': observation.captureAgeMs,
                  'initialization_ms': observation.initializationMs,
                });
              }
              if (observation.captureSource == 'initializing') {
                _localStale?.cancel();
                _localHands.value = observation;
                return;
              }
              _localTrackingActive = observation.captureSource != 'unavailable';
              _hasMeasuredHands = observation.handObservation != null;
              _localHands.value = _localTrackingActive ? observation : null;
              _landmarks.value = observation.landmarks;
              _observeChoice(
                observation.landmarks,
                observation.timestampMs ?? capturedAt.floor(),
              );
              if (_inCaptureWindow(capturedAt)) _sendObservation(observation);
              _localStale?.cancel();
              _localStale = Timer(const Duration(milliseconds: 450), () {
                if (mounted && _camera == camera) {
                  _localHands.value = null;
                  _landmarks.value = const [];
                  _observeChoice(const [], _localReceived);
                }
              });
            });
      }
      setState(() {
        _cameraReady = true;
        _front = camera.front;
        _status = 'connecting';
      });
      final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
      state?.update(() => state.cameraAllowed = true);
      Future<void> startFrames() => camera.start((frame) {
        if (generation != _generation || !_canSend()) return;
        final stamp = frame.timestampMs;
        if (stamp != null && !_inCaptureWindow(streamStart + stamp)) return;
        _pending = true;
        _lastSend = _clock.elapsedMilliseconds;
        _lastSentStamp = stamp ?? _lastSend;
        _windowStart ??= _lastSentStamp;
        _streamTiming.sent(
          _sequence,
          _lastSend,
          encodingMs: frame.metadata['encode_ms'] as num?,
        );
        _diagnostic.sent(_sequence, _lastSend);
        if (_diagnostic.recording) {
          _diagnostic.add({
            'kind': 'frame',
            'sequence': _sequence,
            'timestamp_ms': frame.timestampMs ?? _lastSend,
            'client_sent_ms': _lastSend,
            for (final key in const ['format', 'width', 'height', 'encode_ms'])
              if (frame.metadata.containsKey(key)) key: frame.metadata[key],
            if (_diagnostic.includePixels)
              for (final key in const [
                'hand_observation',
                'hand_history',
                'rotation',
                'mirrored',
              ])
                if (frame.metadata.containsKey(key)) key: frame.metadata[key],
          });
        }
        _channel?.sink.add(
          frame.packet(
            _sequence++,
            _lastSend,
            segmentId: _segmentControl ? _segmentId : null,
          ),
        );
      }, () => generation == _generation && _canSend());
      if (!mounted || generation != _generation) return;
      if (camera is LocalTrackingCamera) {
        await startFrames();
        if (!mounted || generation != _generation) return;
      }
      if (state?.guest == true) _url = SignAiConfig.gatewayUrl;
      await _connect(
        generation,
        startFrames: camera is LocalTrackingCamera ? null : startFrames,
      );
    } catch (error) {
      if (mounted && generation == _generation) {
        final failure = error is MediaAccessException
            ? error
            : mediaAccessError(error.toString());
        _fail(failure.message, cameraError: true);
      }
    } finally {
      _starting = false;
      // Resume may have arrived while the cancelled start was still awaiting close.
      if (mounted && _resume && !_suspended) unawaited(_start());
    }
  }

  Future<void> _connect(
    int generation, {
    Future<void> Function()? startFrames,
  }) async {
    var startingCamera = false;
    try {
      final access = AiAccessRequest();
      _aiAccess = access;
      final socketUri = await signStreamSocketUri(
        serviceUrl: _url,
        gatewayUrl: SignAiConfig.gatewayUrl,
        ticketLoader: () => access.wait(
          widget.ticketLoader?.call() ?? loadAiStreamTicket(request: access),
        ),
      );
      if (!mounted || generation != _generation) return;
      final channel = widget.channelFactory(socketUri);
      _channel = channel;
      await channel.ready.timeout(const Duration(seconds: 15));
      if (!mounted || generation != _generation) {
        await channel.sink.close();
        return;
      }
      if (startFrames != null) {
        startingCamera = true;
        await startFrames();
        startingCamera = false;
        if (!mounted || generation != _generation) return;
      }
      _protocol = 1;
      _segmentControl = false;
      _liveObservations = false;
      _liveWordObservations = false;
      _pendingObservation = null;
      _waitingObservation = null;
      _lastObservationSend = -1000;
      _lastObservationStamp = -1000;
      _observationPacer.reset();
      channel.sink.add(
        jsonEncode({
          'mode': _mode,
          'vision': false,
          'token': SignAiConfig.token,
          if (_diagnostic.recording) 'diagnostic': true,
        }),
      );
      _subscription = channel.stream.listen(
        (data) {
          if (!mounted || channel != _channel) return;
          try {
            _message(jsonDecode(data as String) as Map<String, dynamic>);
          } catch (_) {
            _fail('Phản hồi AI không hợp lệ. Hãy kết nối lại.');
          }
        },
        onError: (_) {
          if (mounted && channel == _channel) {
            _fail('Mất kết nối service AI.');
          }
        },
        onDone: () {
          if (mounted && channel == _channel) {
            _fail('Service AI đã ngắt kết nối.');
          }
        },
      );
      _sequence = 0;
      _streamTiming = StreamTiming();
      _lastSend = -100;
      _lastResult = _clock.elapsedMilliseconds;
      _watchdog = Timer.periodic(const Duration(seconds: 2), (_) {
        if (_localHands.value?.captureSource != 'initializing' &&
            _clock.elapsedMilliseconds - _localReceived > 700) {
          _localHands.value = null;
        }
        if (_ready && !_capturing) return;
        if (_clock.elapsedMilliseconds - _lastResult > 15000 ||
            (_pending && _clock.elapsedMilliseconds - _lastSend > 15000)) {
          _fail('Service AI phản hồi quá chậm. Hãy thử lại.');
        }
      });
    } catch (error) {
      if (startingCamera) rethrow;
      if (mounted && generation == _generation) {
        _fail(signAiError(error, context.l10n), sanitized: true);
      }
    }
  }

  // Legacy word classifiers keep a rolling buffer per socket. A new timestamp
  // alone cannot distinguish a prediction made from the previous capture.
  Future<void> _restartWordStream() async {
    final generation = _generation;
    final subscription = _subscription, channel = _channel;
    _subscription = null;
    _channel = null;
    _watchdog?.cancel();
    setState(() {
      _opening = true;
      _ready = false;
      _status = 'connecting';
      _flow.stop();
      _confirmed = null;
      _recognition = null;
    });
    await _releaseTransport(subscription, channel);
    if (!mounted || generation != _generation) return;
    await _connect(generation);
  }

  // Camera capture owns pacing. Applying a second timer after JPEG encoding
  // would reject the next fresh frame when encoding consumes part of its period.
  bool _canSend() =>
      mounted &&
      _ready &&
      _capturing &&
      !_pending &&
      !(_supportsHands && _hasMeasuredHands);

  void _sendObservation(LocalHandObservation observation) {
    final measured = observation.handObservation;
    final now = _clock.elapsedMilliseconds;
    if (!_ready || !_acceptingResults || !_supportsHands || measured == null) {
      return;
    }
    if (_pendingObservation != null && now - _lastObservationSend < 1000) {
      _waitingObservation =
          observation; // newest only; never a queue of old poses
      return;
    }
    final stamp = measured['timestamp_ms'] as num;
    if (_phaseObservationPacing && _mode == 'words') {
      if (!_observationPacer.claim(stamp)) return;
    } else if (stamp - _lastObservationStamp < 66) {
      return;
    }
    _waitingObservation = null;
    _windowStart ??= stamp;
    _lastSentStamp = stamp;
    _lastObservationStamp = stamp;
    _pendingObservation = stamp;
    _lastObservationSend = now;
    if (_diagnostic.recording) {
      _diagnostic.add({
        'kind': 'observation_send',
        'timestamp_ms': stamp,
        'client_sent_ms': now,
        if (_diagnostic.includePixels) 'observation': measured,
      });
    }
    _channel?.sink.add(
      jsonEncode({'type': 'hand_observation', 'observation': measured}),
    );
  }

  Future<void> _releaseTransport(
    StreamSubscription<dynamic>? subscription,
    WebSocketChannel? channel,
  ) async {
    try {
      await subscription?.cancel();
    } catch (_) {
      /* Still close the socket if its subscription failed to cancel. */
    }
    try {
      await channel?.sink.close().timeout(const Duration(seconds: 2));
    } catch (_) {
      /* Already closed. */
    }
  }

  void _fail(String error, {bool cameraError = false, bool sanitized = false}) {
    if (!mounted) return;
    if (cameraError) {
      unawaited(_stop());
      final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
      state?.update(() => state.cameraAllowed = false);
    } else {
      // A long result selection can outlive the server's idle timeout.
      final keepResults = _flow.phase == SignPhase.results;
      _phaseTimer?.cancel();
      _generation++;
      _ready = false;
      _pending = false;
      _watchdog?.cancel();
      final channel = _channel, subscription = _subscription;
      _channel = null;
      _subscription = null;
      unawaited(_releaseTransport(subscription, channel));
      if (keepResults) return;
      _flow.stop();
    }
    setState(() {
      _error = sanitized ? error : userError(error);
      _cameraError = cameraError;
      _opening = false;
      _status = 'error';
      _confirmed = null;
      _recognition = null;
      _landmarks.value = const [];
      _hands = 0;
    });
  }

  void _countDown() {
    if (_opening) return;
    if (!_ready) {
      _recognition = null;
      unawaited(_start());
      return;
    }
    _phaseTimer?.cancel();
    if (_segmentControl && _capturing) _sendSegment('segment_end');
    if (_mode == 'words' &&
        !_segmentControl &&
        (_acceptingResults || _flow.phase == SignPhase.results)) {
      unawaited(_restartWordStream());
      return;
    }
    _previewSince = _clock.elapsedMilliseconds;
    _decision = null;
    _windowStart = null;
    _pending = false;
    _pendingObservation = null;
    _waitingObservation = null;
    _observationPacer.reset();
    setState(() {
      _captureMs = _durationMs;
      _flow.start(durationMs: _captureMs);
      _hands = 0;
      if (!_localTrackingActive) _landmarks.value = const [];
      _status = 'tracking';
      _confirmed = null;
      _recognition = null;
      _showOtherCandidates = false;
    });
    _phaseTimer = Timer(
      Duration(milliseconds: _captureMs % 1000 == 0 ? 1000 : 500),
      _tickCountdown,
    );
  }

  void _tickCountdown() {
    setState(_flow.tick);
    if (!_capturing) {
      _phaseTimer = Timer(const Duration(seconds: 1), _tickCountdown);
      return;
    }
    _captureStartedAt = _clock.elapsedMilliseconds;
    _previewSince = _captureStartedAt;
    _lastResult = _captureStartedAt;
    _remainingMs.value = _captureMs;
    if (_segmentControl) {
      _segmentId++;
      _sendSegment('segment_start');
    }
    _phaseTimer = Timer.periodic(const Duration(milliseconds: 100), (timer) {
      final left = _captureStartedAt + _captureMs - _clock.elapsedMilliseconds;
      if (left > 0) {
        _remainingMs.value = left;
        return;
      }
      timer.cancel();
      setState(_flow.finishCapture);
      if (_segmentControl) {
        _sendSegment('segment_end');
        _phaseTimer = Timer(const Duration(seconds: 15), () {
          _fail('Đã quá thời gian chờ kết quả. Hãy thử lại.');
        });
        return;
      }
      _phaseTimer = Timer(
        Duration(milliseconds: _decision == null ? 1500 : 150),
        _results,
      );
    });
  }

  void _sendSegment(String type) {
    _channel?.sink.add(jsonEncode({'type': type, 'segment_id': _segmentId}));
  }

  void _results() {
    _phaseTimer?.cancel();
    setState(() {
      _previewSince = _clock.elapsedMilliseconds;
      _flow.showResults();
      _recognition = _decision;
      _confirmed = _decision?.confirmed;
    });
    if (_autoSpeak && _confirmed != null) unawaited(_speak(_confirmed!));
  }

  void _observeChoice(List<dynamic> hands, int stamp) {
    final decision = _recognition;
    if (decision == null || _flow.phase != SignPhase.results) return;
    final rank = _flow.observe(hands, stamp, decision.candidates.length);
    if (rank > 0) {
      _addToSentence(decision.candidates[rank - 1].label, decision);
    }
  }

  void _message(Map<String, dynamic> message) {
    _diagnostic.received(message, _clock.elapsedMilliseconds);
    if (_diagnostic.recording &&
        (message['type'] == 'frame_received' ||
            message['type'] == 'observation_received')) {
      _diagnostic.add({
        'kind': message['type'],
        'sequence': message['sequence'],
        'timestamp_ms': message['timestamp_ms'],
        'client_received_ms': _clock.elapsedMilliseconds,
      });
    }
    if (message['type'] == 'error') {
      _fail(message['message']?.toString() ?? 'Service AI gặp lỗi.');
      return;
    }
    if (message['type'] == 'ready') {
      setState(() {
        _opening = false;
        _ready = true;
        _protocol = (message['stream_protocol'] as num?)?.toInt() ?? 1;
        _segmentControl =
            _mode == 'words' && message['segment_control'] == true;
        final camera = _camera;
        if (_segmentControl && camera is HandTrackingModeCamera) {
          (camera as HandTrackingModeCamera).setTrackingMode('gesturesign_208');
        }
        _liveObservations = message['live_glyph_observations'] == true;
        _liveWordObservations = message['live_word_observations'] == true;
      });
      if (_flow.phase == SignPhase.idle) _countDown();
      return;
    }
    if (message['type'] == 'frame_received') {
      if ((message['sequence'] as num?)?.toInt() == _sequence - 1) {
        _pending = false;
      }
      return;
    }
    if (message['type'] == 'observation_received') {
      if (message['timestamp_ms'] == _pendingObservation) {
        _pendingObservation = null;
        final waiting = _waitingObservation;
        _waitingObservation = null;
        if (waiting != null) _sendObservation(waiting);
      }
      return;
    }
    if (message['type'] == 'segment_result') {
      if (_segmentControl &&
          _flow.phase == SignPhase.recognising &&
          message['segment_id'] == _segmentId) {
        _decision = CameraRecognition.read(message);
        _results();
      }
      return;
    }
    if (message['type'] != 'result') return;
    if (_segmentControl &&
        message['segment_id'] != null &&
        message['segment_id'] != _segmentId) {
      return;
    }
    final camera = _camera;
    final anchor = message['foreground_context'];
    if (camera is ForegroundTrackingCamera && anchor is List) {
      (camera as ForegroundTrackingCamera).updateTrackingContext(
        anchor,
        (message['timestamp_ms'] as num).round(),
      );
    }
    if (_protocol < 2) _pending = false;
    _lastResult = _clock.elapsedMilliseconds;
    _streamTiming.received((message['sequence'] as num?)?.toInt(), _lastResult);
    if (!_acceptingResults || (_mode == 'words' && _windowStart == null)) {
      return;
    }
    final stamp = message['timestamp_ms'];
    if (stamp is num &&
        (_windowStart == null ||
            stamp < _windowStart! ||
            stamp > _lastSentStamp)) {
      return;
    }
    final incoming = _segmentControl ? null : CameraRecognition.read(message);
    if (incoming != null) {
      if (incoming.preferredOver(_decision)) _decision = incoming;
      if (_flow.phase == SignPhase.recognising && incoming.confirmed != null) {
        _results();
        return;
      }
    }
    final status = switch (message['status']) {
      null || 'sampling' || 'idle' => 'tracking',
      final value => value.toString(),
    };
    final hands = (message['hands'] as num?)?.toInt() ?? 0;
    if (!_localTrackingActive) {
      _landmarks.value = message['landmarks'] as List? ?? const [];
    }
    if (hands != _hands || status != _status) {
      setState(() {
        _status = status;
        _hands = hands;
      });
    }
  }

  List<String> _currentSentence(AppState? state) =>
      state?.sentence ?? _fallbackSentence;

  String _currentSentenceText(AppState? state) {
    if (state != null) return state.sentenceText;
    final text = _fallbackSentence.join(' ').trim();
    if (text.isEmpty) return '';
    return RegExp(r'[.!?…]$').hasMatch(text) ? text : '$text.';
  }

  void _addToSentence([String? word, CameraRecognition? recognition]) {
    if (recognition != null && !identical(recognition, _recognition)) return;
    final label = word ?? _confirmed;
    if (label == null || label.isEmpty) return;
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    if (state != null) {
      state.addWord(label);
    } else {
      _fallbackSentence.add(label);
    }
    _syncSentence();
    setState(() {
      _savedConversation = false;
      _speechError = null;
    });
    if (recognition != null) _countDown();
  }

  void _removeWordAt(int index) {
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    if (state != null) {
      state.update(() => state.sentence.removeAt(index));
    } else {
      _fallbackSentence.removeAt(index);
    }
    _syncSentence();
    setState(() {
      _savedConversation = false;
      _speechError = null;
    });
  }

  void _clearSentence() {
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    if (state != null) {
      state.update(() => state.sentence.clear());
    } else {
      _fallbackSentence.clear();
    }
    _syncSentence();
    setState(() {
      _savedConversation = false;
      _speechError = null;
    });
  }

  Future<void> _saveSentence() async {
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    final text = _currentSentenceText(state);
    if (text.isEmpty || state == null) return;
    if (state.guest) {
      openScreen(context, 'S06');
      return;
    }
    setState(() => _savingConversation = true);
    try {
      final ok = await state.saveConversation(
        text,
        ConversationDirection.signToSpeech,
      );
      if (!mounted) return;
      if (ok) {
        setState(() => _savedConversation = true);
        toast(context, 'Đã lưu câu vào lịch sử hội thoại.');
      } else {
        toast(context, state.error ?? 'Không lưu được hội thoại.');
      }
    } finally {
      if (mounted) setState(() => _savingConversation = false);
    }
  }

  Future<void> _toggleDiagnostic() async {
    if (!widget.diagnosticsEnabled ||
        _starting ||
        _opening ||
        _diagnosticBusy) {
      return;
    }
    if (!_diagnostic.recording && _diagnostic.messages.isEmpty) {
      var includePixels = false;
      if (_camera is PixelDiagnosticCamera) {
        final choice = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Ghi chẩn đoán camera'),
            content: const Text(
              'Kèm ảnh PNG để đối chiếu detector trên đúng ảnh đầu vào, '
              'không có nét vẽ landmark. Lưu cục bộ trong JSON, tối đa '
              '15 ảnh, khoảng 1 ảnh mỗi 2 giây; không phải video đầy đủ.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Chỉ landmark'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Kèm ảnh PNG'),
              ),
            ],
          ),
        );
        if (!mounted || choice == null) return;
        includePixels = choice;
      }
      _diagnostic.start(includePixels: includePixels);
      _diagnostic.add({
        'kind': 'session_start',
        'mode': _mode,
        'include_pixels': includePixels,
        'client_started_ms': _clock.elapsedMilliseconds,
        'observation_pacing': _phaseObservationPacing && _mode == 'words'
            ? 'phase_15hz_v1'
            : 'minimum_gap_66ms',
      });
      // A fresh connection requests the existing worker journal and identity.
      await _start();
      return;
    }
    setState(() => _diagnosticBusy = true);
    _diagnostic.add({
      'kind': 'session_stop',
      'client_stopped_ms': _clock.elapsedMilliseconds,
      'last_frame_sequence': _sequence - 1,
      'frame_awaiting_receipt': _pending,
      'observation_awaiting_receipt': _pendingObservation,
    });
    _diagnostic.recording = false;
    try {
      await _stop();
      final message = await widget.diagnosticExporter(_diagnostic.export());
      _diagnostic.clear();
      if (!mounted) return;
      setState(() {});
      toast(context, message);
    } catch (_) {
      if (!mounted) return;
      toast(context, 'Chưa xuất được chẩn đoán. Bấm xuất để thử lại.');
    } finally {
      if (mounted) setState(() => _diagnosticBusy = false);
    }
  }

  Future<void> _speak(String text) async {
    if (text.trim().isEmpty) return;
    final revision = _translation.revision;
    setState(() => _speechError = null);
    try {
      final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
      await _speech.speak(
        text,
        speed: state?.speechSpeed ?? 1,
        pitch: state?.speechPitch ?? 1,
        language: _voiceLanguage,
        allowFallback: true,
        onFallback: (language) {
          if (mounted && _voiceFallbackNotices.add(_voiceLanguage)) {
            toast(
              context,
              language == 'en'
                  ? context.l10n.commUsingEnglishVoice
                  : context.l10n.commUsingVietnameseVoice,
            );
          }
        },
      );
    } catch (error) {
      if (mounted && revision == _translation.revision) {
        final l10n = context.l10n;
        setState(() => _speechError = error is MissingVoiceException
            ? l10n.voiceMissing(l10n.voiceName(_voiceLanguage))
            : l10n.commVoiceUnavailable);
      }
    }
  }

  Future<void> _settings() async {
    final l10n = context.l10n;
    final durationKey = _durationKey!;
    var durationMs = _durationMs;
    String seconds(int ms) =>
        '${(ms / 1000).toStringAsFixed(ms % 1000 == 0 ? 0 : 1)} ${l10n.learnSeconds}';
    var mode = _mode, speak = _autoSpeak;
    var target = _translation.target, voice = _voiceLanguage;
    final initialVoice = voice;
    final owner = _sentenceState?.accountEpoch;
    final saved = await showAdaptivePanel<bool>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, update) {
          final scheme = Theme.of(context).colorScheme;
          final dark = Theme.of(context).brightness == Brightness.dark;
          final sectionBg = dark
              ? scheme.surfaceContainerHigh.withValues(alpha: 0.6)
              : scheme.surfaceContainerLow;
          Widget section(String title, List<Widget> children) => Material(
            color: sectionBg,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: scheme.outlineVariant),
            ),
            clipBehavior: Clip.antiAlias,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 10),
                  ...children,
                ],
              ),
            ),
          );
          Widget fieldLabel(String text) => Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Text(
              text,
              style: TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w600,
                color: scheme.onSurface,
              ),
            ),
          );
          final languageItems = <(String, String)>[
            ('vi', l10n.commVietnamese),
            ('en', 'English'),
          ];
          return SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 36,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 10),
                      decoration: BoxDecoration(
                        color: scheme.outlineVariant,
                        borderRadius: BorderRadius.circular(999),
                      ),
                    ),
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          l10n.restRecognitionSettings,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                      ),
                      IconButton(
                        constraints: const BoxConstraints(
                          minWidth: 48,
                          minHeight: 48,
                        ),
                        tooltip: l10n.commCloseSettings,
                        onPressed: () => Navigator.pop(sheetContext, false),
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  section(l10n.commSettingsRecognitionGroup, [
                    fieldLabel(l10n.commMode),
                    _SettingsSegmentGroup<String>(
                      key: const ValueKey('camera-settings-mode'),
                      value: mode,
                      columns: 2,
                      options: [
                        for (final (value, _) in _cameraModeOptions)
                          (value, _cameraModeLabel(context, value)),
                      ],
                      onChanged: (value) => update(() => mode = value),
                    ),
                    const SizedBox(height: 12),
                    fieldLabel(
                      '${l10n.learnRecordingDuration} · ${seconds(durationMs)}',
                    ),
                    Slider(
                      key: const ValueKey('camera-capture-duration'),
                      min: 2000,
                      max: 6000,
                      divisions: 8,
                      value: durationMs.toDouble(),
                      label: seconds(durationMs),
                      semanticFormatterCallback: (value) =>
                          seconds(value.round()),
                      onChanged: (value) =>
                          update(() => durationMs = value.round()),
                    ),
                    const SizedBox(height: 12),
                    Divider(height: 1, color: scheme.outlineVariant),
                    const SizedBox(height: 10),
                    Row(
                      key: const ValueKey('camera-settings-sign-language'),
                      children: [
                        Expanded(
                          child: Text(
                            l10n.commSignLanguage,
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                              color: scheme.onSurface,
                            ),
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: scheme.primaryContainer,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: scheme.primary.withValues(alpha: 0.45),
                            ),
                          ),
                          child: Text(
                            'VSL',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: scheme.onPrimaryContainer,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ]),
                  const SizedBox(height: 12),
                  section(l10n.commSettingsSpeechGroup, [
                    fieldLabel(l10n.commTranslationLanguage),
                    _SettingsSegmentGroup<String>(
                      key: const ValueKey('camera-settings-translation'),
                      value: target,
                      columns: 2,
                      options: languageItems,
                      onChanged: (value) => update(() => target = value),
                    ),
                    const SizedBox(height: 12),
                    fieldLabel(l10n.commVoiceLanguage),
                    _SettingsSegmentGroup<String>(
                      key: const ValueKey('camera-settings-voice'),
                      value: voice,
                      columns: 2,
                      options: languageItems,
                      onChanged: (value) => update(() => voice = value),
                    ),
                    const SizedBox(height: 8),
                    Divider(height: 1, color: scheme.outlineVariant),
                    SwitchListTile(
                      key: const ValueKey('camera-switch-auto-speak'),
                      contentPadding: EdgeInsets.zero,
                      title: Text(l10n.commAutoSpeak),
                      value: speak,
                      onChanged: (value) => update(() => speak = value),
                    ),
                  ]),
                  const SizedBox(height: 16),
                  FilledButton(
                    key: const ValueKey('camera-settings-save'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    onPressed: () => Navigator.pop(sheetContext, true),
                    child: Text(l10n.commSaveSettings),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    if (!mounted ||
        saved != true ||
        durationKey != _durationKey ||
        owner != _sentenceState?.accountEpoch) {
      return;
    }
    final changed = mode != _mode;
    final reconnect = _camera != null && changed;
    unawaited(_speech.stop());
    setState(() {
      _mode = mode;
      _durationMs = durationMs;
      _autoSpeak = speak;
      _standaloneVoice = voice;
      _syncSentence(
        to: target,
        notify: false,
      );
      if (changed) {
        _confirmed = null;
        _recognition = null;
        _showOtherCandidates = false;
      }
    });
    if (changed) await _stop();
    if (!mounted || owner != _sentenceState?.accountEpoch) return;
    if (voice != initialVoice && _sentenceState != null) {
      final stored = await _sentenceState!.setSpeechLanguage(voice);
      if (!mounted || owner != _sentenceState?.accountEpoch) return;
      if (!stored) toast(context, l10n.settingsFailed);
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('sign_ai_mode', mode);
    await prefs.setInt(durationKey, durationMs);
    await prefs.setBool('sign_camera_auto_speak', speak);
    await prefs.setString('sign_camera_translation_language', target);
    if (_sentenceState == null) {
      await prefs.setString('sign_camera_voice_language', voice);
    }
    if (reconnect && mounted) await _start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sentenceState?.removeListener(_syncSentence);
    _translation.dispose();
    _generation++;
    _aiAccess?.cancel();
    _phaseTimer?.cancel();
    _watchdog?.cancel();
    _localStale?.cancel();
    unawaited(_subscription?.cancel());
    unawaited(_localSubscription?.cancel());
    unawaited(_pixelSubscription?.cancel());
    _localHands.dispose();
    _landmarks.dispose();
    _remainingMs.dispose();
    unawaited(_channel?.sink.close());
    unawaited(_camera?.close());
    unawaited(_speech.stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final stackCompact = textScale >= 1.4;
    final stackBottomButtons = textScale >= 1.35;
    final state = context
        .dependOnInheritedWidgetOfExactType<AppScope>()
        ?.notifier;
    final sentence = _currentSentence(state);
    final phrase = _currentSentenceText(state);
    final sentenceRevision = _translation.revision;
    final recognition = _recognition;
    final candidates = recognition?.candidates ?? const <SignCandidate>[];
    final suggestions = _suggestions?.next(sentence) ?? const <String>[];
    final paused = _flow.phase == SignPhase.paused;
    final counting = _flow.phase == SignPhase.countdown;
    final live = paused || (_camera != null && _cameraReady);
    final success = _confirmed != null;
    final lost =
        _capturing &&
        _hands == 0 &&
        (_localHands.value?.landmarks.isEmpty ?? true);
    final noResult = _flow.phase == SignPhase.results && recognition == null;
    final unclear =
        _error != null ||
        lost ||
        noResult ||
        _status == 'uncertain' ||
        _status == 'vision_unavailable';
    final frameBorderColor = success
        ? _green
        : unclear
        ? _red
        : scheme.outlineVariant;
    final waiting = _opening && !_cameraReady
        ? 'Đang chờ quyền camera…'
        : _status == 'connecting'
        ? 'Camera đã mở. Đang kết nối AI…'
        : paused
        ? 'Đã tạm dừng'
        : counting
        ? 'Chạm vào camera để tạm dừng'
        : recognition != null
        ? 'Chọn từ bằng cách chạm hoặc giơ 1, 2, 3 ngón tay'
        : noResult
        ? 'Chưa nhận diện được. Chọn Thử lại.'
        : _capturing
        ? 'Đang ghi ký hiệu…'
        : _status == 'idle'
        ? 'Cho phép camera để bắt đầu'
        : _status == 'verifying'
        ? 'Đang đối chiếu ký hiệu…'
        : 'Đang nhận diện ký hiệu…';
    final statusBadge = success
        ? l10n.restRecognized
        : _error != null
        ? (_cameraError ? l10n.restCameraNotOpened : l10n.restAiNotConnected)
        : lost
        ? l10n.restUnclearRecognition
        : l10n.restWaitingResult;
    final detail =
        _error ??
        (_capturing && _status == 'vision_unavailable'
            ? 'Chưa đối chiếu được ảnh.'
            : lost
            ? 'Đưa tay vào khung hình ở nơi đủ sáng'
            : waiting);
    final viewportHeight = MediaQuery.sizeOf(context).height;
    final cameraHeight = (viewportHeight * 0.215).clamp(148.0, 200.0);
    final statusTone = success
        ? _green
        : unclear
        ? _red
        : scheme.onSurfaceVariant;
    final livePillLabel = success
        ? l10n.restRecognized
        : recognition != null
        ? 'Chọn kết quả'
        : _error != null
        ? (_cameraError ? l10n.restCameraNotOpened : l10n.restAiNotConnected)
        : paused
        ? 'Đã tạm dừng'
        : counting
        ? 'Chuẩn bị'
        : lost
        ? 'Không thấy tay'
        : _capturing
        ? 'Đang ghi ký hiệu…'
        : unclear
        ? l10n.restUnclearRecognition
        : _status == 'verifying'
        ? 'Đang đối chiếu ảnh'
        : l10n.restWaitingResult;

    final choices = Wrap(
      spacing: 6,
      children: [
        for (var i = 0; i < candidates.take(3).length; i++)
          ActionChip(
            key: ValueKey('camera-candidate-${candidates[i].label}'),
            materialTapTargetSize: MaterialTapTargetSize.padded,
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 0),
            labelPadding: const EdgeInsets.symmetric(horizontal: 4),
            avatar: ValueListenableBuilder<LocalHandObservation?>(
              valueListenable: _localHands,
              builder: (_, _, _) => Stack(
                alignment: Alignment.center,
                children: [
                  Text('${i + 1}'),
                  if (_flow.choice == i + 1)
                    SizedBox.square(
                      dimension: 22,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        value: _flow.progress,
                      ),
                    ),
                ],
              ),
            ),
            backgroundColor: i == 0 ? scheme.primaryContainer : null,
            side: BorderSide(
              color: i == 0 ? scheme.primary : scheme.outlineVariant,
            ),
            label: Text(
              '${candidates[i].label} · ${candidates[i].score == null ? '—' : '${(candidates[i].score! * 100).round()}%'}',
              style: TextStyle(
                fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w500,
              ),
            ),
            onPressed: () => _addToSentence(candidates[i].label, recognition),
          ),
        if (candidates.length > 3)
          ActionChip(
            key: const ValueKey('camera-other-candidates'),
            materialTapTargetSize: MaterialTapTargetSize.padded,
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 0),
            labelPadding: const EdgeInsets.symmetric(horizontal: 4),
            label: const Text('Khác'),
            onPressed: () =>
                setState(() => _showOtherCandidates = !_showOtherCandidates),
          ),
      ],
    );

    final addToSentenceButton = FilledButton.icon(
      key: const ValueKey('camera-add-to-sentence'),
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      onPressed: success && recognition != null
          ? () => _addToSentence(recognition.label, recognition)
          : null,
      icon: const Icon(Icons.add, size: 17),
      label: Text(
        l10n.restAddToSentence,
        maxLines: stackCompact ? 2 : 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(fontSize: 13),
      ),
    );
    final speakSentenceButton = FilledButton.icon(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: EdgeInsets.symmetric(
          horizontal: stackBottomButtons ? 12 : 8,
          vertical: 8,
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      onPressed: phrase.isEmpty
          ? null
          : () {
              if (sentenceRevision != _translation.revision) return;
              unawaited(_speak(_translation.text ?? phrase));
            },
      icon: const Icon(Icons.volume_up_outlined, size: 17),
      label: Text(
        l10n.restSpeakAloud,
        maxLines: stackBottomButtons ? 2 : 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontSize: stackBottomButtons ? 13.5 : 12.5),
      ),
    );
    final saveSentenceButton = Tooltip(
      message: l10n.restSaveConversation,
      child: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          padding: EdgeInsets.symmetric(
            horizontal: stackBottomButtons ? 12 : 6,
            vertical: 8,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
        onPressed: phrase.isEmpty || _savingConversation || state == null
            ? null
            : _saveSentence,
        icon: const Icon(Icons.bookmark_added_outlined, size: 17),
        label: Text(
          _savingConversation
              ? l10n.restSavingConversation
              : (stackBottomButtons
                    ? l10n.restSaveConversation
                    : l10n.commSaveSettings),
          maxLines: stackBottomButtons ? 2 : 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: stackBottomButtons ? 13.5 : 12.5),
        ),
      ),
    );
    final translateSentenceButton = OutlinedButton.icon(
      key: const ValueKey('camera-translate'),
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: EdgeInsets.symmetric(
          horizontal: stackBottomButtons ? 12 : 8,
          vertical: 8,
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      onPressed: sentence.isEmpty || _translation.busy
          ? null
          : _translateSentence,
      icon: const Icon(Icons.translate, size: 17),
      label: Text(
        _translation.busy ? l10n.commTranslating : l10n.commTranslateSentence,
        maxLines: stackBottomButtons ? 2 : 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontSize: stackBottomButtons ? 13.5 : 12.5),
      ),
    );

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          onPressed: () => backOrHome(context),
          tooltip: l10n.back,
          icon: const Icon(Icons.chevron_left),
        ),
        title: Text(l10n.restCommunicate),
        actions: [
          if (widget.diagnosticsEnabled)
            IconButton(
              onPressed: _opening || _diagnosticBusy ? null : _toggleDiagnostic,
              tooltip: _diagnostic.recording || _diagnostic.messages.isNotEmpty
                  ? 'Dừng và xuất chẩn đoán'
                  : 'Ghi chẩn đoán',
              icon: Icon(
                _diagnostic.recording || _diagnostic.messages.isNotEmpty
                    ? Icons.download
                    : Icons.bug_report_outlined,
                color: _diagnostic.recording ? _red : null,
              ),
            ),
          if (textScale >= 1.35 ||
              widget.diagnosticsEnabled ||
              MediaQuery.sizeOf(context).width < 360)
            IconButton(
              key: const ValueKey('camera-guide-trigger'),
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              onPressed: () => unawaited(showSignRecognitionGuideDialog(context)),
              tooltip: l10n.signGuideButtonTooltip,
              icon: const Icon(Icons.help_outline_rounded),
            )
          else
            Tooltip(
              message: l10n.signGuideButtonTooltip,
              child: TextButton.icon(
                key: const ValueKey('camera-guide-trigger'),
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  tapTargetSize: MaterialTapTargetSize.padded,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                ),
                onPressed: () =>
                    unawaited(showSignRecognitionGuideDialog(context)),
                icon: const Icon(Icons.help_outline_rounded, size: 18),
                label: Text(l10n.signGuideButtonLabel),
              ),
            ),
          IconButton(
            key: const ValueKey('camera-settings-trigger'),
            onPressed: _opening ? null : _settings,
            tooltip: l10n.restRecognitionSettings,
            icon: const Icon(Icons.tune),
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Divider(height: 1, color: scheme.outlineVariant),
        ),
      ),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 16),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 960),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  CommunicationModeSwitch(
                    active: CommunicationMode.signToSpeech,
                    onChanged: (mode) {
                      if (mode == CommunicationMode.speechToSign) {
                        unawaited(_stop());
                        openScreen(context, 'S15', replace: true);
                      }
                    },
                  ),
                  if (_diagnostic.recording && _diagnostic.includePixels)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(
                        'Chẩn đoán: ${_diagnostic.pixels.length} ảnh PNG',
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          color: scheme.onSurface,
                        ),
                      ),
                    ),
                  const SizedBox(height: 8),
                  // Compact camera launcher when idle; live viewfinder when camera is active.
                  if (live) ...[
                    Row(
                      key: const ValueKey('camera-live-actions'),
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(48, 48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 10,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onPressed: _opening ? null : _countDown,
                            icon: const Icon(Icons.refresh, size: 18),
                            label: Text(l10n.retry),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(48, 48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 10,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onPressed: _stop,
                            icon: const Icon(
                              Icons.videocam_off_outlined,
                              size: 18,
                            ),
                            label: Text(l10n.restStopCamera),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Container(
                      key: const ValueKey('camera-preview-box'),
                      height: cameraHeight,
                      decoration: BoxDecoration(
                        color: _ink,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(
                          color: frameBorderColor,
                          width: success || unclear ? 2.5 : 1,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          if (!paused)
                            Center(
                              child: AspectRatio(
                                aspectRatio: _camera!.aspectRatio,
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    _camera!.preview(),
                                    if (_showSkeleton)
                                      IgnorePointer(
                                        child: RepaintBoundary(
                                          child: CustomPaint(
                                            key: const ValueKey(
                                              'sign-hand-landmarks',
                                            ),
                                            painter: _HandPainter(
                                              _landmarks,
                                              mirror: _front,
                                            ),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          if (_capturing)
                            Positioned(
                              bottom: 0,
                              left: 0,
                              right: 0,
                              child: ValueListenableBuilder<int>(
                                valueListenable: _remainingMs,
                                builder: (_, ms, _) => Column(
                                  children: [
                                    ColoredBox(
                                      color: Colors.black54,
                                      child: Text(
                                        ' ${(ms / 1000).toStringAsFixed(1)} ${l10n.learnSeconds} ',
                                        style: const TextStyle(
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                    LinearProgressIndicator(
                                      key: const ValueKey(
                                        'camera-capture-progress',
                                      ),
                                      value: 1 - ms / _captureMs,
                                      semanticsLabel:
                                          l10n.learnRecordingDuration,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          if (counting || paused)
                            GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () {
                                if (paused) {
                                  unawaited(_start());
                                } else if (_flow.phase == SignPhase.countdown) {
                                  unawaited(_stop(pause: true));
                                }
                              },
                              child: Center(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 4,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.black54,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(
                                    paused
                                        ? 'Đã tạm dừng — chạm để tiếp tục'
                                        : '${_flow.countdown}',
                                    key: const ValueKey('camera-countdown'),
                                    semanticsLabel: counting
                                        ? 'Chuẩn bị ${_flow.countdown}, chạm để tạm dừng'
                                        : null,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: paused ? 15 : 32,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          Positioned(
                            top: 8,
                            left: 8,
                            right: 104,
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: Container(
                                key: const ValueKey('camera-status-pill'),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: success
                                      ? _green
                                      : unclear
                                      ? _red
                                      : _card.withValues(alpha: 0.88),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  livePillLabel,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          Positioned(
                            top: 4,
                            right: 4,
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                _CameraOverlayIconButton(
                                  tooltip: _showSkeleton
                                      ? 'Ẩn khung xương'
                                      : 'Hiện khung xương',
                                  icon: Icons.hub_outlined,
                                  active: _showSkeleton,
                                  onPressed: _toggleSkeleton,
                                ),
                                _CameraOverlayIconButton(
                                  tooltip: 'Đổi camera',
                                  icon: Icons.flip_camera_ios_outlined,
                                  onPressed: _opening
                                      ? null
                                      : () {
                                          setState(() => _front = !_front);
                                          if (_camera != null) {
                                            unawaited(_start());
                                          }
                                        },
                                ),
                              ],
                            ),
                          ),
                          Positioned(
                            bottom: 8,
                            left: 8,
                            right: 8,
                            child:
                                ValueListenableBuilder<LocalHandObservation?>(
                                  valueListenable: _localHands,
                                  builder: (_, observation, _) =>
                                      observation?.captureSource ==
                                          'initializing'
                                      ? Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 10,
                                            vertical: 7,
                                          ),
                                          decoration: BoxDecoration(
                                            color: const Color(0xDD202938),
                                            borderRadius: BorderRadius.circular(
                                              10,
                                            ),
                                          ),
                                          child: const Row(
                                            children: [
                                              SizedBox(
                                                width: 14,
                                                height: 14,
                                                child:
                                                    CircularProgressIndicator(
                                                      strokeWidth: 2,
                                                      color: Colors.white,
                                                    ),
                                              ),
                                              SizedBox(width: 8),
                                              Expanded(
                                                child: Text(
                                                  'Đang khởi tạo bộ dò tay…',
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                  style: TextStyle(
                                                    color: Colors.white,
                                                    fontSize: 12,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        )
                                      : const SizedBox.shrink(),
                                ),
                          ),
                        ],
                      ),
                    ),
                  ] else
                    Container(
                      key: const ValueKey('camera-preview-box'),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: dark
                            ? scheme.surface
                            : scheme.surfaceContainerLow,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: frameBorderColor,
                          width: unclear ? 2 : 1,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              Container(
                                width: 42,
                                height: 42,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: scheme.primaryContainer,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: _opening
                                    ? SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          color: scheme.primary,
                                          strokeWidth: 2.5,
                                        ),
                                      )
                                    : Icon(
                                        Icons.videocam_outlined,
                                        size: 22,
                                        color: scheme.onPrimaryContainer,
                                      ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _opening
                                          ? 'Đang chờ quyền camera…'
                                          : l10n.restAllowCameraTitle,
                                      style: TextStyle(
                                        color: scheme.onSurface,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 14.5,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      l10n.restAllowCameraHint,
                                      style: TextStyle(
                                        color: scheme.onSurfaceVariant,
                                        fontSize: 12,
                                        height: 1.35,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          FilledButton.icon(
                            key: const ValueKey('camera-allow-button'),
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(double.infinity, 48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onPressed: _opening ? null : _start,
                            icon: const Icon(Icons.videocam_outlined, size: 18),
                            label: Text(
                              _cameraError
                                  ? l10n.retry
                                  : l10n.restAllowCameraButton,
                            ),
                          ),
                        ],
                      ),
                    ),
                  if (_cameraError && _error != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      key: const ValueKey('camera-blocked-alert'),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: AppColors.red.withValues(
                          alpha: dark ? 0.16 : 0.08,
                        ),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: AppColors.red.withValues(alpha: 0.45),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            l10n.restCameraNotOpened,
                            style: const TextStyle(
                              color: AppColors.red,
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            _error!,
                            style: TextStyle(
                              fontSize: 13,
                              color: scheme.onSurface,
                              height: 1.35,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            l10n.cameraPermissionGuideTitle,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: scheme.onSurface,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            canOpenMediaAppSettings
                                ? l10n.cameraPermissionGuideNative
                                : l10n.cameraPermissionGuideWeb,
                            style: TextStyle(
                              fontSize: 12,
                              color: scheme.onSurfaceVariant,
                              height: 1.4,
                            ),
                          ),
                          if (canOpenMediaAppSettings)
                            TextButton.icon(
                              style: TextButton.styleFrom(
                                minimumSize: const Size(48, 48),
                              ),
                              onPressed: () async {
                                if (!await openMediaAppSettings() && mounted) {
                                  if (!context.mounted) return;
                                  toast(context, l10n.cameraOpenSettingsFailed);
                                }
                              },
                              icon: const Icon(Icons.settings),
                              label: Text(l10n.cameraOpenSettings),
                            ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  // Compact Result & Sentence Builder pinned beneath camera preview.
                  AppCard(
                    key: const ValueKey('camera-result-section'),
                    padding: const EdgeInsets.all(10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Semantics(
                                header: true,
                                child: Text(
                                  l10n.restResultsAndSentence,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                            if (!live && !_cameraError) ...[
                              const SizedBox(width: 8),
                              Container(
                                key: const ValueKey('camera-status-pill'),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: statusTone.withValues(
                                    alpha: dark ? 0.18 : 0.10,
                                  ),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  statusBadge,
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                    color: statusTone,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: success
                                ? AppColors.green.withValues(
                                    alpha: dark ? 0.16 : 0.08,
                                  )
                                : unclear
                                ? AppColors.red.withValues(
                                    alpha: dark ? 0.16 : 0.08,
                                  )
                                : scheme.surfaceContainerLow,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: success
                                  ? AppColors.green.withValues(alpha: 0.45)
                                  : unclear
                                  ? AppColors.red.withValues(alpha: 0.45)
                                  : scheme.outlineVariant,
                            ),
                          ),
                          child: stackCompact
                              ? Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Semantics(
                                      label: recognition != null && !success
                                          ? 'Gợi ý'
                                          : l10n.restRecognizedSign,
                                      child: Text(
                                        recognition?.label ?? '—',
                                        key: const ValueKey(
                                          'camera-recognized-label',
                                        ),
                                        style: TextStyle(
                                          fontSize: success ? 20 : 17,
                                          fontWeight: FontWeight.w800,
                                          color: scheme.onSurface,
                                        ),
                                      ),
                                    ),
                                    if (!success &&
                                        (live || _error != null)) ...[
                                      const SizedBox(height: 2),
                                      Text(
                                        detail,
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: scheme.onSurfaceVariant,
                                          height: 1.3,
                                        ),
                                      ),
                                    ],
                                    const SizedBox(height: 6),
                                    Row(
                                      children: [
                                        Expanded(child: addToSentenceButton),
                                        if (success) ...[
                                          const SizedBox(width: 6),
                                          IconButton.outlined(
                                            constraints: const BoxConstraints(
                                              minWidth: 48,
                                              minHeight: 48,
                                            ),
                                            onPressed: () =>
                                                _speak(_confirmed!),
                                            tooltip: _voiceLanguage == 'en'
                                                ? l10n.commReadEnglish
                                                : l10n.commReadVietnamese,
                                            icon: const Icon(
                                              Icons.volume_up_outlined,
                                              size: 20,
                                            ),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ],
                                )
                              : Row(
                                  crossAxisAlignment: CrossAxisAlignment.center,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Semantics(
                                            label:
                                                recognition != null && !success
                                                ? 'Gợi ý'
                                                : l10n.restRecognizedSign,
                                            child: Text(
                                              recognition?.label ?? '—',
                                              key: const ValueKey(
                                                'camera-recognized-label',
                                              ),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: success ? 20 : 17,
                                                fontWeight: FontWeight.w800,
                                                color: scheme.onSurface,
                                              ),
                                            ),
                                          ),
                                          if (!success &&
                                              (live || _error != null)) ...[
                                            const SizedBox(height: 2),
                                            Text(
                                              detail,
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                color: scheme.onSurfaceVariant,
                                                height: 1.25,
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    addToSentenceButton,
                                    if (success) ...[
                                      const SizedBox(width: 4),
                                      IconButton.outlined(
                                        constraints: const BoxConstraints(
                                          minWidth: 48,
                                          minHeight: 48,
                                        ),
                                        onPressed: () => _speak(_confirmed!),
                                        tooltip: _voiceLanguage == 'en'
                                            ? l10n.commReadEnglish
                                            : l10n.commReadVietnamese,
                                        icon: const Icon(
                                          Icons.volume_up_outlined,
                                          size: 20,
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                        ),
                        if (candidates.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          if (candidates.length > 3)
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: choices,
                            )
                          else
                            choices,
                          if (candidates.length > 3 &&
                              _showOtherCandidates) ...[
                            Wrap(
                              spacing: 6,
                              runSpacing: 0,
                              children: [
                                for (final candidate in candidates.skip(3))
                                  ActionChip(
                                    materialTapTargetSize:
                                        MaterialTapTargetSize.padded,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 6,
                                      vertical: 0,
                                    ),
                                    labelPadding: const EdgeInsets.symmetric(
                                      horizontal: 4,
                                    ),
                                    label: Text(
                                      '${candidate.label} · ${candidate.score == null ? '—' : '${(candidate.score! * 100).round()}%'}',
                                    ),
                                    onPressed: () => _addToSentence(
                                      candidate.label,
                                      recognition,
                                    ),
                                  ),
                              ],
                            ),
                          ],
                        ],
                        if (sentence.isNotEmpty) ...[
                          SingleChildScrollView(
                            key: const ValueKey('camera-suggestions'),
                            scrollDirection: Axis.horizontal,
                            child: suggestions.isEmpty
                                ? const SizedBox.shrink()
                                : Row(
                                    children: [
                                      Padding(
                                        padding: const EdgeInsets.only(
                                          right: 6,
                                        ),
                                        child: Text(
                                          l10n.commNextWordSuggestions,
                                          style: TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w700,
                                            color: scheme.onSurfaceVariant,
                                          ),
                                        ),
                                      ),
                                      for (
                                        var i = 0;
                                        i < suggestions.length;
                                        i++
                                      ) ...[
                                        if (i > 0) const SizedBox(width: 6),
                                        ActionChip(
                                          materialTapTargetSize:
                                              MaterialTapTargetSize.padded,
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 6,
                                            vertical: 0,
                                          ),
                                          labelPadding:
                                              const EdgeInsets.symmetric(
                                                horizontal: 4,
                                              ),
                                          label: Text(suggestions[i]),
                                          onPressed: () =>
                                              _addToSentence(suggestions[i]),
                                        ),
                                      ],
                                    ],
                                  ),
                          ),
                        ],
                        const SizedBox(height: 4),
                        Divider(height: 1, color: scheme.outlineVariant),
                        const SizedBox(height: 2),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                l10n.restSentenceDraftCount(sentence.length),
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            if (sentence.isNotEmpty)
                              TextButton.icon(
                                style: TextButton.styleFrom(
                                  foregroundColor: AppColors.red,
                                  minimumSize: const Size(48, 48),
                                  tapTargetSize: MaterialTapTargetSize.padded,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                  ),
                                ),
                                onPressed: _clearSentence,
                                icon: const Icon(
                                  Icons.delete_outline,
                                  size: 16,
                                ),
                                label: Text(l10n.restClearSentence),
                              ),
                          ],
                        ),
                        if (sentence.isEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Text(
                              l10n.restSentenceEmptyHint,
                              maxLines: stackCompact ? 2 : 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                color: scheme.onSurfaceVariant,
                                height: 1.3,
                              ),
                            ),
                          )
                        else if (stackCompact)
                          Wrap(
                            spacing: 6,
                            runSpacing: 0,
                            children: [
                              for (var i = 0; i < sentence.length; i++)
                                InputChip(
                                  materialTapTargetSize:
                                      MaterialTapTargetSize.padded,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 6,
                                    vertical: 0,
                                  ),
                                  labelPadding: const EdgeInsets.symmetric(
                                    horizontal: 4,
                                  ),
                                  label: Text(sentence[i]),
                                  onDeleted: () => _removeWordAt(i),
                                ),
                            ],
                          )
                        else
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                for (var i = 0; i < sentence.length; i++) ...[
                                  if (i > 0) const SizedBox(width: 6),
                                  InputChip(
                                    materialTapTargetSize:
                                        MaterialTapTargetSize.padded,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 6,
                                      vertical: 0,
                                    ),
                                    labelPadding: const EdgeInsets.symmetric(
                                      horizontal: 4,
                                    ),
                                    label: Text(sentence[i]),
                                    onDeleted: () => _removeWordAt(i),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        if (_translation.text != null) ...[
                          const SizedBox(height: 6),
                          Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: scheme.primaryContainer.withValues(
                                  alpha: 0.45,
                                ),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                _translation.text!,
                                key: const ValueKey('camera-translation'),
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w600,
                                  color: scheme.onSurface,
                                ),
                              ),
                            ),
                          ),
                        ],
                        if (_translation.error != null) ...[
                          const SizedBox(height: 6),
                          Semantics(
                            liveRegion: true,
                            child: Text(
                              switch (_translation.error!) {
                                TranslationFailure.invalid => l10n.translationInvalid,
                                TranslationFailure.network => l10n.translationNetwork,
                                TranslationFailure.auth => l10n.translationAuth,
                                TranslationFailure.limited => l10n.translationLimited,
                                TranslationFailure.unavailable => l10n.translationUnavailable,
                              },
                              style: const TextStyle(
                                fontSize: 12.5,
                                color: AppColors.red,
                              ),
                            ),
                          ),
                        ],
                        if (_savedConversation) ...[
                          const SizedBox(height: 6),
                          const Text(
                            'Đã lưu câu vào lịch sử hội thoại.',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: AppColors.green,
                            ),
                          ),
                        ],
                        if (_speechError != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            _speechError!,
                            style: const TextStyle(
                              fontSize: 12.5,
                              color: AppColors.red,
                            ),
                          ),
                        ],
                        const SizedBox(height: 4),
                        if (stackBottomButtons)
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              speakSentenceButton,
                              const SizedBox(height: 6),
                              if (textScale >= 1.75) ...[
                                saveSentenceButton,
                                const SizedBox(height: 6),
                                translateSentenceButton,
                              ] else
                                Row(
                                  children: [
                                    Expanded(child: saveSentenceButton),
                                    const SizedBox(width: 6),
                                    Expanded(child: translateSentenceButton),
                                  ],
                                ),
                            ],
                          )
                        else
                          Row(
                            children: [
                              Expanded(flex: 5, child: speakSentenceButton),
                              const SizedBox(width: 6),
                              Expanded(flex: 3, child: saveSentenceButton),
                              const SizedBox(width: 6),
                              Expanded(flex: 4, child: translateSentenceButton),
                            ],
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SettingsSegmentGroup<T> extends StatelessWidget {
  const _SettingsSegmentGroup({
    super.key,
    required this.value,
    required this.options,
    required this.onChanged,
    this.columns = 2,
  });

  final T value;
  final List<(T, String)> options;
  final ValueChanged<T> onChanged;
  final int columns;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final effectiveColumns = textScale >= 1.65 ? 1 : columns;
    final trackColor = dark
        ? scheme.surface.withValues(alpha: 0.7)
        : scheme.surface;

    Widget segment(T optionValue, String label) {
      final selected = optionValue == value;
      return Semantics(
        container: true,
        button: true,
        selected: selected,
        child: Material(
          color: selected ? scheme.primary : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => onChanged(optionValue),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 8,
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (selected) ...[
                      Icon(Icons.check, size: 16, color: scheme.onPrimary),
                      const SizedBox(width: 5),
                    ],
                    Flexible(
                      child: Text(
                        label,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: selected
                              ? FontWeight.w700
                              : FontWeight.w600,
                          color: selected ? scheme.onPrimary : scheme.onSurface,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    final rows = <Widget>[];
    for (var i = 0; i < options.length; i += effectiveColumns) {
      final slice = options.sublist(
        i,
        (i + effectiveColumns).clamp(0, options.length),
      );
      if (rows.isNotEmpty) rows.add(const SizedBox(height: 4));
      if (effectiveColumns == 1) {
        rows.add(segment(slice.first.$1, slice.first.$2));
      } else {
        rows.add(
          Row(
            children: [
              for (var j = 0; j < slice.length; j++) ...[
                if (j > 0) const SizedBox(width: 4),
                Expanded(child: segment(slice[j].$1, slice[j].$2)),
              ],
            ],
          ),
        );
      }
    }

    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: trackColor,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: rows,
      ),
    );
  }
}

class _CameraOverlayIconButton extends StatelessWidget {
  const _CameraOverlayIconButton({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
    this.active = false,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool active;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: tooltip,
    onPressed: onPressed,
    constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
    padding: EdgeInsets.zero,
    icon: Container(
      width: 36,
      height: 36,
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.56),
        shape: BoxShape.circle,
      ),
      alignment: Alignment.center,
      child: Icon(
        icon,
        size: 19,
        color: active ? _leftHandColor : Colors.white,
      ),
    ),
  );
}

class RecognitionResultCard extends StatelessWidget {
  const RecognitionResultCard({
    super.key,
    this.label,
    required this.waiting,
    required this.detail,
    required this.unclear,
    required this.vision,
    this.errorTitle,
  });
  final String? label;
  final String waiting, detail;
  final bool unclear, vision;
  final String? errorTitle;
  @override
  Widget build(BuildContext context) {
    final success = label != null;
    final tone = success
        ? _green
        : unclear
        ? _red
        : _muted;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: success
            ? const Color(0xFF19251D)
            : unclear
            ? const Color(0xFF2A2020)
            : const Color(0xFF202020),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: tone.withValues(alpha: .35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (success) ...[
            Text(
              vision ? 'Model + đối chiếu ảnh' : 'Đã nhận diện',
              style: TextStyle(color: tone, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            Text(
              label!,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 30,
                fontWeight: FontWeight.w700,
              ),
            ),
          ] else ...[
            Text(
              unclear ? (errorTitle ?? 'Chưa nhận diện rõ') : waiting,
              style: TextStyle(
                color: tone,
                fontWeight: FontWeight.w600,
                fontSize: 16,
              ),
            ),
            if (unclear) ...[
              const SizedBox(height: 8),
              Text(detail, style: const TextStyle(color: _muted, height: 1.4)),
            ],
          ],
        ],
      ),
    );
  }
}

class _HandPainter extends CustomPainter {
  _HandPainter(this.landmarks, {required this.mirror})
    : super(repaint: landmarks);
  final ValueNotifier<List<dynamic>> landmarks;
  List<dynamic> get hands => landmarks.value;
  final bool mirror;
  static const edges = [
    (0, 1),
    (1, 2),
    (2, 3),
    (3, 4),
    (0, 5),
    (5, 6),
    (6, 7),
    (7, 8),
    (5, 9),
    (9, 10),
    (10, 11),
    (11, 12),
    (9, 13),
    (13, 14),
    (14, 15),
    (15, 16),
    (13, 17),
    (0, 17),
    (17, 18),
    (18, 19),
    (19, 20),
  ];
  @override
  void paint(Canvas canvas, Size size) {
    for (var idx = 0; idx < hands.length; idx++) {
      final hand = hands[idx];
      final line = Paint()
        ..color = idx == 0 ? _leftHandColor : _rightHandColor
        ..strokeWidth = 2;
      final points = (hand as List).map((p) {
        final xy = p as List;
        final x = (xy[0] as num).toDouble();
        return Offset(
          (mirror ? 1 - x : x) * size.width,
          (xy[1] as num).toDouble() * size.height,
        );
      }).toList();
      if (points.length != 21) {
        continue;
      }
      for (final (a, b) in edges) {
        canvas.drawLine(points[a], points[b], line);
      }
      for (final p in points) {
        canvas.drawCircle(p, 3, line);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _HandPainter old) =>
      landmarks != old.landmarks || mirror != old.mirror;
}
