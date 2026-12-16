import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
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
import '../../services/sign_ai/speech_output.dart';
import '../../services/sign_ai/stream_timing.dart';
import '../../widgets/ui.dart' show AppCard, showAdaptivePanel, toast;
import '../home/communication_hub.dart';

const _ink = Color(0xFF111827);
const _card = Color(0xFF202938);
const _blue = Color(0xFF4560F0);
const _green = Color(0xFF43A047);
const _red = Color(0xFFE34B43);
const _muted = Color(0xFFAAB7CA);
const _leftHandColor = Color(0xFF22D3EE);
const _rightHandColor = Color(0xFFFB923C);

const _guideSeenPrefKey = 'sign_camera_guide_seen';
const _skeletonPrefKey = 'sign_camera_skeleton';
const _restMs = 800;

const _cameraModeOptions = <(String, String)>[
  ('words', 'Từ/cụm từ'),
  ('letters', 'Chữ cái'),
  ('digits', 'Chữ số'),
  ('all', 'Tất cả'),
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
  final _clock = Stopwatch()..start();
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
  String _landmarkSource = 'cpu';
  bool _localTrackingActive = false;
  int _lastUiUpdate = -1000;
  String _wordEngine = '';
  double _embeddingWeight = 0;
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
  bool _autoSpeak = false, _showOpenCv = false, _resume = false;
  bool _guideSeen = true, _showSkeleton = true;
  bool _savingConversation = false, _savedConversation = false;
  String? _restingLabel;
  int _restStartMs = 0, _restSeenMs = 0;
  final List<String> _fallbackSentence = [];
  int _generation = 0, _sequence = 0, _lastSend = -100, _lastResult = 0;
  int _protocol = 1, _hands = 0, _classes = 0, _dropped = 0, _lastEvent = 0;
  double _processingMs = 0, _fps = 0;
  StreamTiming _streamTiming = StreamTiming();
  List<dynamic> _landmarks = [];
  Map<String, dynamic> _opencv = {};
  Map<String, dynamic> _inference = {};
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
    if (!identical(state, _sentenceState)) {
      _sentenceState?.removeListener(_syncSentence);
      _sentenceState = state;
      state?.addListener(_syncSentence);
    }
    if (_translation.setInput(_currentSentence(state), notify: false)) {
      unawaited(_speech.stop());
    }
  }

  void _syncSentence() {
    if (_translation.setInput(_currentSentence(_sentenceState))) {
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
    } finally {
      _privacyOpening = false;
    }
  }

  Future<void> _loadPreferences() async {
    // Explicit launch configuration must take priority over old saved URLs.
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    final seen = prefs.getBool(_guideSeenPrefKey) ?? false;
    final skeleton = prefs.getBool(_skeletonPrefKey) ?? true;
    setState(() {
      _guideSeen = seen;
      _showSkeleton = skeleton;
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

  Future<void> _dismissGuide() async {
    setState(() => _guideSeen = true);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_guideSeenPrefKey, true);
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
      _resume = _camera != null;
      unawaited(_stop());
      unawaited(_speech.stop());
    } else if (state == AppLifecycleState.resumed && _resume) {
      _resume = false;
    }
  }

  Future<void> _stop() async {
    _generation++;
    _aiAccess?.cancel();
    _aiAccess = null;
    _ready = false;
    _pending = false;
    _restingLabel = null;
    _watchdog?.cancel();
    _localStale?.cancel();
    final localSubscription = _localSubscription;
    _localSubscription = null;
    _localHands.value = null;
    _localTrackingActive = false;
    await localSubscription?.cancel();
    final pixelSubscription = _pixelSubscription;
    _pixelSubscription = null;
    await pixelSubscription?.cancel();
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
        _landmarks = [];
        _opencv = {};
        _inference = {};
        _confirmed = null;
        _recognition = null;
        _hands = 0;
        _status = 'idle';
      });
    }
    await subscription?.cancel();
    try {
      await camera?.close();
    } catch (_) {
      /* Released by OS. */
    }
    try {
      await channel?.sink.close().timeout(const Duration(seconds: 2));
    } catch (_) {
      /* Transport already closed. */
    }
  }

  Future<void> _start() async {
    if (_starting) return;
    _starting = true;
    var stage = 'camera';
    var generation = _generation;
    try {
      await _stop();
      if (!mounted) return;
      generation = _generation;
      setState(() {
        _opening = true;
        _error = null;
        _cameraError = false;
        _restingLabel = null;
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
      if (!mounted || generation != _generation) {
        await camera.close();
        return;
      }
      if (camera is LocalTrackingCamera) {
        _localSubscription = (camera as LocalTrackingCamera).localTracking
            .listen((observation) {
              if (!mounted || generation != _generation) return;
              _localReceived = _clock.elapsedMilliseconds;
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
              _localTrackingActive =
                  observation.captureSource != 'unavailable' &&
                  (observation.fps > 0 || observation.processingMs > 0);
              _localHands.value = _localTrackingActive ? observation : null;
              _sendObservation(observation);
              _localStale?.cancel();
              _localStale = Timer(const Duration(milliseconds: 180), () {
                if (mounted && generation == _generation) {
                  _localHands.value = null;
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
      stage = 'service';
      if (state?.guest == true) _url = SignAiConfig.gatewayUrl;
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
      _lastEvent = 0;
      _protocol = 1;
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
          if (!mounted || generation != _generation) return;
          try {
            _message(jsonDecode(data as String) as Map<String, dynamic>);
          } catch (_) {
            _fail('Phản hồi AI không hợp lệ. Hãy kết nối lại.');
          }
        },
        onError: (_) {
          if (mounted && generation == _generation) {
            _fail('Mất kết nối service AI.');
          }
        },
        onDone: () {
          if (mounted && generation == _generation) {
            _fail('Service AI đã ngắt kết nối.');
          }
        },
      );
      _sequence = 0;
      _streamTiming = StreamTiming();
      _lastSend = -100;
      _lastResult = _clock.elapsedMilliseconds;
      stage = 'camera_stream';
      await camera.start((frame) {
        if (generation != _generation || !_canSend()) return;
        _pending = true;
        _lastSend = _clock.elapsedMilliseconds;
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
        channel.sink.add(frame.packet(_sequence++, _lastSend));
      }, () => generation == _generation && _canSend());
      if (!mounted || generation != _generation) return;
      setState(() {
        _front = camera.front;
        _opening = false;
      });
      _watchdog = Timer.periodic(const Duration(seconds: 2), (_) {
        if (_localHands.value?.captureSource != 'initializing' &&
            _clock.elapsedMilliseconds - _localReceived > 700) {
          _localHands.value = null;
        }
        if (_clock.elapsedMilliseconds - _lastResult > 15000 ||
            (_pending && _clock.elapsedMilliseconds - _lastSend > 15000)) {
          _fail('Service AI phản hồi quá chậm. Hãy thử lại.');
        }
      });
    } catch (error) {
      if (mounted && generation == _generation) {
        if (stage == 'service') {
          _fail(signAiError(error, context.l10n), sanitized: true);
        } else {
          final failure = error is MediaAccessException
              ? error
              : mediaAccessError(error.toString());
          _fail(failure.message, cameraError: true);
        }
      }
    } finally {
      _starting = false;
    }
  }

  // Camera capture owns pacing. Applying a second timer after JPEG encoding
  // would reject the next fresh frame when encoding consumes part of its period.
  bool _canSend() => mounted && _ready && !_pending;

  void _sendObservation(LocalHandObservation observation) {
    final measured = observation.handObservation;
    final now = _clock.elapsedMilliseconds;
    if (!_ready ||
        !((_mode == 'letters' || _mode == 'digits')
            ? _liveObservations
            : _liveWordObservations) ||
        measured == null) {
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
    await subscription?.cancel();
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
      // Keep the preview usable even when recognition is offline.
      _generation++;
      _ready = false;
      _pending = false;
      _watchdog?.cancel();
      final channel = _channel, subscription = _subscription;
      _channel = null;
      _subscription = null;
      unawaited(_releaseTransport(subscription, channel));
    }
    setState(() {
      _error = sanitized ? error : userError(error);
      _cameraError = cameraError;
      _opening = false;
      _status = 'error';
      _confirmed = null;
      _recognition = null;
      _restingLabel = null;
      _landmarks = [];
      _opencv = {};
      _inference = {};
      _hands = 0;
    });
  }

  bool _checkRest(String? label, int now) {
    final resting = _restingLabel;
    if (resting == null) return false;
    if (label == resting) _restSeenMs = now;
    if (now - _restStartMs < _restMs) return true;
    final holding =
        (label == null || label == resting) && now - _restSeenMs < _restMs;
    if (!holding) _restingLabel = null;
    return holding;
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
        _ready = true;
        _protocol = (message['stream_protocol'] as num?)?.toInt() ?? 1;
        _liveObservations = message['live_glyph_observations'] == true;
        _liveWordObservations = message['live_word_observations'] == true;
        _classes = (message['word_classes'] as num?)?.toInt() ?? 0;
        _wordEngine = message['word_engine']?.toString() ?? '';
        _embeddingWeight =
            ((message['word_policy'] as Map?)?['embed_weight'] as num?)
                ?.toDouble() ??
            0;
      });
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
    if (message['type'] != 'result') return;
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
    String? spoken;
    for (final event in message['events'] as List? ?? []) {
      final id = ((event as Map)['id'] as num?)?.toInt() ?? 0;
      if (id > _lastEvent) {
        _lastEvent = id;
        spoken = event['label']?.toString();
      }
    }
    final rawConfirmed = message['confirmed'] as String?;
    final incomingConfirmed =
        rawConfirmed != null && rawConfirmed.trim().isNotEmpty
        ? rawConfirmed.trim()
        : null;
    final stillResting = _checkRest(incomingConfirmed, _lastResult);
    final nextConfirmed = stillResting
        ? null
        : (incomingConfirmed ?? _confirmed);
    final incomingRecognition = CameraRecognition.read(message);
    final recognitionChanged =
        incomingRecognition != null &&
        !incomingRecognition.sameDecision(_recognition);

    void updateUi() {
      _landmarks = message['landmarks'] as List? ?? [];
      _opencv = message['opencv'] as Map<String, dynamic>? ?? {};
      _inference = message['inference'] as Map<String, dynamic>? ?? {};
      _confirmed = nextConfirmed;
      if (stillResting) {
        _recognition = null;
      } else if (recognitionChanged) {
        _recognition = incomingRecognition;
      }
      _hands = (message['hands'] as num?)?.toInt() ?? 0;
      _processingMs = (message['processing_ms'] as num?)?.toDouble() ?? 0;
      _fps = (message['detection_fps'] as num?)?.toDouble() ?? 0;
      _dropped = (message['dropped_frames'] as num?)?.toInt() ?? 0;
      _status = message['status']?.toString() ?? 'tracking';
      _landmarkSource = message['landmark_source']?.toString() ?? 'cpu';
    }

    // Joints use their own notifier. Do not rebuild the whole screen for every
    // service frame; status/confirmed-word transitions still appear immediately.
    final changed =
        recognitionChanged ||
        nextConfirmed != _confirmed ||
        (message['status']?.toString() ?? 'tracking') != _status ||
        ((message['hands'] as num?)?.toInt() ?? 0) != _hands;
    if (!_localTrackingActive ||
        changed ||
        spoken != null ||
        _lastResult - _lastUiUpdate >= 125) {
      _lastUiUpdate = _lastResult;
      setState(updateUi);
    } else {
      updateUi();
    }
    if (_autoSpeak && !stillResting && spoken != null) {
      unawaited(_speak(spoken));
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
    final recognizedLabel = _confirmed;
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    if (state != null) {
      state.addWord(label);
    } else {
      _fallbackSentence.add(label);
    }
    _syncSentence();
    final now = _clock.elapsedMilliseconds;
    setState(() {
      _restingLabel = recognizedLabel;
      _restStartMs = now;
      _restSeenMs = now;
      _confirmed = null;
      _recognition = null;
      _savedConversation = false;
      _speechError = null;
    });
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

  Future<void> _speak(String text, {String language = 'vi'}) async {
    if (text.trim().isEmpty) return;
    final revision = _translation.revision;
    setState(() => _speechError = null);
    try {
      final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
      await _speech.speak(
        text,
        speed: state?.speechSpeed ?? 1,
        pitch: state?.speechPitch ?? 1,
        language: language,
      );
    } catch (_) {
      if (mounted && revision == _translation.revision) {
        setState(
          () => _speechError =
              'Chưa phát được giọng nói đã chọn trên thiết bị này.',
        );
      }
    }
  }

  Future<void> _selectMode(String nextMode) async {
    final changed = nextMode != _mode;
    final reconnect = _camera != null && changed;
    setState(() => _mode = nextMode);
    if (changed) {
      setState(() {
        _confirmed = null;
        _recognition = null;
      });
      await _stop();
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('sign_ai_mode', nextMode);
    if (reconnect && mounted) await _start();
  }

  Future<void> _openModeSheet() async {
    final scheme = Theme.of(context).colorScheme;
    await showAdaptivePanel<void>(
      context: context,
      backgroundColor: scheme.surface,
      maxWidth: 480,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, updateSheet) => SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Chế độ nhận diện',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: scheme.onSurface,
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Đóng',
                      onPressed: () => Navigator.pop(sheetContext),
                      icon: const Icon(Icons.close, size: 20),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                for (final (value, label) in _cameraModeOptions)
                  ListTile(
                    key: ValueKey('camera-mode-option-$value'),
                    dense: true,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    selected: _mode == value,
                    selectedTileColor: scheme.primary.withValues(alpha: 0.12),
                    title: Text(
                      label,
                      style: TextStyle(
                        fontWeight: _mode == value
                            ? FontWeight.w700
                            : FontWeight.w500,
                      ),
                    ),
                    trailing: _mode == value
                        ? Icon(Icons.check, color: scheme.primary, size: 20)
                        : null,
                    onTap: () {
                      Navigator.pop(sheetContext);
                      unawaited(_selectMode(value));
                    },
                  ),
                const Divider(height: 20),
                SwitchListTile(
                  key: const ValueKey('camera-switch-auto-speak'),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                  title: const Text('Tự đọc kết quả'),
                  value: _autoSpeak,
                  onChanged: (value) {
                    setState(() => _autoSpeak = value);
                    updateSheet(() {});
                  },
                ),
                SwitchListTile(
                  key: const ValueKey('camera-switch-opencv'),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                  title: const Text('Hiện phân tích OpenCV'),
                  subtitle: const Text(
                    'OpenCV vẫn xử lý chuyển động khi ẩn lớp vẽ.',
                  ),
                  value: _showOpenCv,
                  onChanged: (value) {
                    setState(() => _showOpenCv = value);
                    updateSheet(() {});
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _settings() async {
    final controller = TextEditingController(text: _url);
    var mode = _mode, overlays = _showOpenCv, speak = _autoSpeak;
    final saved = await showAdaptivePanel<bool>(
      context: context,
      backgroundColor: _card,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, update) => SafeArea(
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(
              24,
              20,
              24,
              20 + MediaQuery.viewInsetsOf(context).bottom,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Cài đặt nhận diện',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 21,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Đóng cài đặt',
                      onPressed: () => Navigator.pop(sheetContext, false),
                      icon: const Icon(Icons.close, color: Colors.white),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  initialValue: mode,
                  dropdownColor: _card,
                  style: const TextStyle(color: Colors.white),
                  decoration: const InputDecoration(
                    labelText: 'Chế độ',
                    labelStyle: TextStyle(color: _muted),
                    fillColor: _ink,
                  ),
                  items: [
                    for (final (value, label) in _cameraModeOptions)
                      DropdownMenuItem(value: value, child: Text(label)),
                  ],
                  onChanged: (value) => update(() => mode = value ?? mode),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  activeThumbColor: _blue,
                  title: const Text(
                    'Tự đọc kết quả',
                    style: TextStyle(color: Colors.white),
                  ),
                  value: speak,
                  onChanged: (v) => update(() => speak = v),
                ),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: const Text(
                    'Nâng cao & chẩn đoán',
                    style: TextStyle(color: Colors.white),
                  ),
                  children: [
                if (kDebugMode) TextField(
                  controller: controller,
                      style: const TextStyle(color: Colors.white),
                      keyboardType: TextInputType.url,
                      decoration: const InputDecoration(
                        labelText: 'Địa chỉ service AI',
                        labelStyle: TextStyle(color: _muted),
                        fillColor: _ink,
                      ),
                    ),
                    const SizedBox(height: 12),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      activeThumbColor: _blue,
                      title: const Text(
                        'Hiện phân tích OpenCV',
                        style: TextStyle(color: Colors.white),
                      ),
                      subtitle: const Text(
                        'OpenCV vẫn xử lý chuyển động khi ẩn lớp vẽ.',
                        style: TextStyle(color: _muted),
                      ),
                      value: overlays,
                      onChanged: (v) => update(() => overlays = v),
                    ),
                    Text(
                      '$_hands tay · ${_fps.toStringAsFixed(1)} FPS dò tay · ${_processingMs.round()} ms xử lý AI\n'
                      '${_streamTiming.sendFps.toStringAsFixed(1)} ảnh/giây gửi đi · ${_streamTiming.encodeMs.round()} ms mã hóa ảnh\n'
                      '${_streamTiming.resultMs == null ? "Chưa có" : _streamTiming.resultMs.toString()} ms gửi → kết quả (gồm hàng chờ và xử lý)\n'
                      '$_classes từ trong model · $_dropped khung cũ được bỏ qua',
                      style: const TextStyle(color: _muted, fontSize: 12),
                    ),
                    if (_inference.isNotEmpty)
                      Text(
                        '${_inference["inference_ms"] ?? "—"} ms nhận diện chuỗi · '
                        '${_inference["observation_overruns"] ?? 0} quan sát bị quá tải',
                        style: const TextStyle(color: _muted, fontSize: 12),
                      ),
                    if (_wordEngine.isNotEmpty)
                      Text(
                        'Bộ nhận diện từ: ${_wordEngine.toUpperCase()} · '
                        'trọng số embedding ${(_embeddingWeight * 100).round()}%',
                        style: const TextStyle(color: _muted, fontSize: 12),
                      ),
                    const SizedBox(height: 8),
                    Text(
                      (_landmarkSource == 'browser_gpu' ||
                              _landmarkSource == 'android_gpu')
                          ? 'AI dùng landmark GPU cùng khung hình'
                          : 'AI dùng landmark CPU (dự phòng)',
                      style: const TextStyle(color: _muted),
                    ),
                    ValueListenableBuilder<LocalHandObservation?>(
                      valueListenable: _localHands,
                      builder: (_, observation, _) => Text(
                        observation?.captureSource == 'initializing'
                            ? 'Đang khởi tạo bộ dò tay…'
                            : observation == null
                            ? 'Landmark từ service AI.'
                            : '${observation.fps.toStringAsFixed(1)} FPS landmark tại thiết bị · ${observation.processingMs.round()} ms. '
                                  '${observation.captureSource.startsWith("android_")
                                      ? "MediaPipe Android ${observation.captureSource.substring(8).toUpperCase()}."
                                      : observation.captureSource == "track_processor"
                                      ? "Luồng camera trực tiếp."
                                      : "Luồng ảnh từ video."} '
                                  'Model Colab xác nhận ký hiệu. '
                                  '${observation.captureAgeMs == null ? "" : "Ảnh → mốc tay ${observation.captureAgeMs!.round()} ms. "}'
                                  '${observation.initializationMs == null ? "" : "Khởi tạo ${(observation.initializationMs! / 1000).toStringAsFixed(1)} s."}',
                        style: const TextStyle(color: _muted, fontSize: 12),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => Navigator.pop(sheetContext, true),
                  child: const Text('Lưu'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await Future<void>.delayed(const Duration(milliseconds: 300));
    final value = controller.text.trim();
    controller.dispose();
    if (!mounted || saved != true) return;
    try {
      SignAiConfig.socketUri(value);
    } on FormatException catch (error) {
      toast(context, userError(error.message));
      return;
    }
    final changed = mode != _mode || value != _url;
    final reconnect = _camera != null && changed;
    setState(() {
      _mode = mode;
      _showOpenCv = overlays;
      _autoSpeak = speak;
      _url = value;
      if (changed) {
        _confirmed = null;
        _recognition = null;
      }
    });
    if (changed) await _stop();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('sign_ai_service_url', value);
    await prefs.setString('sign_ai_mode', mode);
    if (reconnect && mounted) await _start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sentenceState?.removeListener(_syncSentence);
    _translation.dispose();
    _generation++;
    _aiAccess?.cancel();
    _watchdog?.cancel();
    _localStale?.cancel();
    unawaited(_subscription?.cancel());
    unawaited(_localSubscription?.cancel());
    unawaited(_pixelSubscription?.cancel());
    _localHands.dispose();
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
    final stackCompact =
        textScale >= 1.4 ||
        (_confirmed != null && MediaQuery.sizeOf(context).width < 400);
    final stackBottomButtons = textScale >= 1.5;
    final state = context
        .dependOnInheritedWidgetOfExactType<AppScope>()
        ?.notifier;
    final sentence = _currentSentence(state);
    final phrase = _currentSentenceText(state);
    final sentenceRevision = _translation.revision;
    final recognition = _recognition;
    final candidates = recognition?.candidates ?? const <SignCandidate>[];
    final suggestions = _suggestions?.next(sentence) ?? const <String>[];
    final live = _camera != null && _cameraReady;
    final success = _confirmed != null;
    final resting = _restingLabel != null && !success;
    final lost =
        _ready &&
        _camera != null &&
        !_opening &&
        !resting &&
        _status != 'connecting' &&
        _hands == 0 &&
        (_localHands.value?.landmarks.isEmpty ?? true);
    final unclear =
        _error != null ||
        lost ||
        _status == 'uncertain' ||
        _status == 'vision_unavailable';
    final frameBorderColor = success
        ? _green
        : unclear
        ? _red
        : scheme.outlineVariant;
    final waiting = _opening
        ? 'Đang chờ quyền camera…'
        : _status == 'connecting'
        ? 'Camera đã mở. Đang kết nối AI…'
        : resting
        ? 'Đã thêm. Hạ tay hoặc đổi sang ký hiệu kế tiếp.'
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
        (_status == 'vision_unavailable'
            ? 'Chưa đối chiếu được ảnh.'
            : lost
            ? 'Đưa một hoặc hai tay vào khung hình'
            : waiting);
    final viewportHeight = MediaQuery.sizeOf(context).height;
    final cameraHeight = (viewportHeight * 0.24).clamp(156.0, 224.0);
    final statusTone = success
        ? _green
        : unclear
        ? _red
        : scheme.onSurfaceVariant;

    final addToSentenceButton = FilledButton.icon(
      key: const ValueKey('camera-add-to-sentence'),
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.blue,
        foregroundColor: Colors.white,
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      onPressed: success && recognition != null
          ? () => _addToSentence(recognition.label, recognition)
          : null,
      icon: const Icon(Icons.add, size: 18),
      label: Text(
        l10n.restAddToSentence,
        maxLines: stackCompact ? 2 : 1,
        overflow: TextOverflow.ellipsis,
      ),
    );
    final speakSentenceButton = FilledButton.icon(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.blue,
        foregroundColor: Colors.white,
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      onPressed: phrase.isEmpty
          ? null
          : () {
              if (sentenceRevision != _translation.revision) return;
              unawaited(
                _speak(
                  _translation.text ?? phrase,
                  language: _translation.text == null
                      ? 'vi'
                      : _translation.target,
                ),
              );
            },
      icon: const Icon(Icons.volume_up_outlined, size: 18),
      label: Text(
        l10n.restSpeakAloud,
        maxLines: stackBottomButtons ? 2 : 1,
        overflow: TextOverflow.ellipsis,
      ),
    );
    final saveSentenceButton = OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      onPressed: phrase.isEmpty || _savingConversation || state == null
          ? null
          : _saveSentence,
      icon: const Icon(Icons.bookmark_added_outlined, size: 18),
      label: Text(
        _savingConversation
            ? l10n.restSavingConversation
            : l10n.restSaveConversation,
        maxLines: stackBottomButtons ? 2 : 1,
        overflow: TextOverflow.ellipsis,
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
          IconButton(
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
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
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
                  if (!_guideSeen) ...[
                    const SizedBox(height: 10),
                    _FirstTimeCameraGuide(onDismiss: _dismissGuide),
                  ],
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
                  const SizedBox(height: 10),
                  // Compact camera launcher when idle; live viewfinder when camera is active.
                  if (live) ...[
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
                          Center(
                            child: AspectRatio(
                              aspectRatio: _camera!.aspectRatio,
                              child: Stack(
                                fit: StackFit.expand,
                                children: [
                                  _camera!.preview(),
                                  if (_showOpenCv)
                                    IgnorePointer(
                                      child: CustomPaint(
                                        painter: OpenCvOverlayPainter(
                                          _opencv,
                                          mirror: _front,
                                        ),
                                      ),
                                    ),
                                  if (_showSkeleton)
                                    IgnorePointer(
                                      child:
                                          ValueListenableBuilder<
                                            LocalHandObservation?
                                          >(
                                            valueListenable: _localHands,
                                            builder: (_, observation, _) =>
                                                CustomPaint(
                                                  key: const ValueKey(
                                                    'sign-hand-landmarks',
                                                  ),
                                                  painter: _HandPainter(
                                                    observation
                                                                ?.captureSource ==
                                                            'initializing'
                                                        ? _landmarks
                                                        : observation
                                                                  ?.landmarks ??
                                                              (_localTrackingActive
                                                                  ? const []
                                                                  : _landmarks),
                                                    mirror: _front,
                                                  ),
                                                ),
                                          ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          if (success || unclear || _status == 'verifying')
                            Positioned(
                              top: 8,
                              left: 8,
                              right: 108,
                              child: Align(
                                alignment: Alignment.centerLeft,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 4,
                                  ),
                                  decoration: BoxDecoration(
                                    color: success
                                        ? _green
                                        : unclear
                                        ? _red
                                        : _card,
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  child: Text(
                                    success
                                        ? '● Nhận diện thành công'
                                        : _error != null
                                        ? (_cameraError
                                              ? l10n.restCameraNotOpened
                                              : l10n.restAiNotConnected)
                                        : lost
                                        ? 'Không thấy tay'
                                        : unclear
                                        ? l10n.restUnclearRecognition
                                        : 'Đang đối chiếu ảnh',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 12,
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
                            child: ValueListenableBuilder<LocalHandObservation?>(
                              valueListenable: _localHands,
                              builder: (_, observation, _) =>
                                  observation?.captureSource == 'initializing'
                                  ? Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 7,
                                      ),
                                      decoration: BoxDecoration(
                                        color: const Color(0xDD202938),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: const Row(
                                        children: [
                                          SizedBox(
                                            width: 14,
                                            height: 14,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                              color: Colors.white,
                                            ),
                                          ),
                                          SizedBox(width: 8),
                                          Expanded(
                                            child: Text(
                                              'Đang khởi tạo bộ dò tay…',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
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
                    const SizedBox(height: 8),
                    Row(
                      key: const ValueKey('camera-live-actions'),
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: AppColors.blue,
                              foregroundColor: Colors.white,
                              minimumSize: const Size(48, 48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 10,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onPressed: _opening ? null : _start,
                            icon: const Icon(Icons.refresh, size: 18),
                            label: Text(
                              l10n.retry,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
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
                            label: Text(
                              l10n.restStopCamera,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ] else
                    Container(
                      key: const ValueKey('camera-preview-box'),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: dark ? _ink : scheme.surfaceContainerLow,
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
                                  color: dark
                                      ? _card
                                      : scheme.primary.withValues(alpha: 0.1),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: _opening
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          color: _blue,
                                          strokeWidth: 2.5,
                                        ),
                                      )
                                    : Icon(
                                        Icons.videocam_outlined,
                                        size: 22,
                                        color: dark ? _muted : scheme.primary,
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
                                        color: dark
                                            ? Colors.white
                                            : scheme.onSurface,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 14.5,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      l10n.restAllowCameraHint,
                                      style: TextStyle(
                                        color: dark
                                            ? _muted
                                            : scheme.onSurfaceVariant,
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
                              backgroundColor: AppColors.blue,
                              foregroundColor: Colors.white,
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
                            'Hướng dẫn cấp quyền',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: scheme.onSurface,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            canOpenMediaAppSettings
                                ? 'Bật quyền Camera trong Cài đặt rồi quay lại bấm Thử lại.'
                                : '1. Bấm Cho phép camera rồi chọn Cho phép khi thiết bị hỏi.\n'
                                      '2. Nếu đã chặn: mở Cài đặt trang web → Camera → Cho phép rồi thử lại.',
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
                                  toast(
                                    context,
                                    'Chưa mở được Cài đặt. Hãy mở Cài đặt của thiết bị.',
                                  );
                                }
                              },
                              icon: const Icon(Icons.settings),
                              label: const Text('Mở Cài đặt'),
                            ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  // Compact single trigger for Mode + Auto-speak + OpenCV.
                  Semantics(
                    container: true,
                    button: true,
                    child: Material(
                      key: const ValueKey('camera-mode-trigger'),
                      color: scheme.surface,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: BorderSide(color: scheme.outlineVariant),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: _opening ? null : _openModeSheet,
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 48),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 10,
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  Icons.tune,
                                  size: 18,
                                  color: scheme.onSurfaceVariant,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text.rich(
                                    TextSpan(
                                      text: l10n.restModePrefix,
                                      style: TextStyle(
                                        fontSize: 13,
                                        color: scheme.onSurfaceVariant,
                                      ),
                                      children: [
                                        TextSpan(
                                          text: _cameraModeLabel(
                                            context,
                                            _mode,
                                          ),
                                          style: TextStyle(
                                            fontWeight: FontWeight.w700,
                                            color: scheme.onSurface,
                                          ),
                                        ),
                                      ],
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                Icon(
                                  Icons.keyboard_arrow_down,
                                  size: 20,
                                  color: scheme.onSurfaceVariant,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  // Compact Result & Sentence Builder visible without scrolling.
                  AppCard(
                    key: const ValueKey('camera-result-section'),
                    padding: const EdgeInsets.all(12),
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
                                    fontSize: 15,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Flexible(
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: statusTone.withValues(
                                    alpha: dark ? 0.18 : 0.10,
                                  ),
                                  borderRadius: BorderRadius.circular(20),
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
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 10,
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
                                    Text(
                                      l10n.restRecognizedSign,
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w600,
                                        color: scheme.onSurfaceVariant,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      _confirmed ?? '—',
                                      key: const ValueKey(
                                        'camera-recognized-label',
                                      ),
                                      style: TextStyle(
                                        fontSize: success ? 22 : 18,
                                        fontWeight: FontWeight.w800,
                                        color: scheme.onSurface,
                                      ),
                                    ),
                                    if (!success &&
                                        (live ||
                                            _error != null ||
                                            resting)) ...[
                                      const SizedBox(height: 2),
                                      Text(
                                        detail,
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: scheme.onSurfaceVariant,
                                          height: 1.35,
                                        ),
                                      ),
                                    ],
                                    const SizedBox(height: 8),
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
                                            tooltip: 'Đọc tiếng Việt',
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
                                          Text(
                                            l10n.restRecognizedSign,
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w600,
                                              color: scheme.onSurfaceVariant,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            _confirmed ?? '—',
                                            key: const ValueKey(
                                              'camera-recognized-label',
                                            ),
                                            style: TextStyle(
                                              fontSize: success ? 22 : 18,
                                              fontWeight: FontWeight.w800,
                                              color: scheme.onSurface,
                                            ),
                                          ),
                                          if (!success &&
                                              (live ||
                                                  _error != null ||
                                                  resting)) ...[
                                            const SizedBox(height: 2),
                                            Text(
                                              detail,
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: scheme.onSurfaceVariant,
                                                height: 1.3,
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    addToSentenceButton,
                                    if (success) ...[
                                      const SizedBox(width: 6),
                                      IconButton.outlined(
                                        constraints: const BoxConstraints(
                                          minWidth: 48,
                                          minHeight: 48,
                                        ),
                                        onPressed: () => _speak(_confirmed!),
                                        tooltip: 'Đọc tiếng Việt',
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
                          const SizedBox(height: 10),
                          const Text(
                            'Chọn kết quả nhận diện',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                          Wrap(
                            spacing: 8,
                            runSpacing: 4,
                            children: [
                              for (final candidate in candidates.take(3))
                                ActionChip(
                                  key: ValueKey(
                                    'camera-candidate-${candidate.label}',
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
                          if (candidates.length > 3)
                            ExpansionTile(
                              key: const ValueKey('camera-other-candidates'),
                              title: const Text('Khác'),
                              children: [
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 4,
                                  children: [
                                    for (final candidate in candidates.skip(3))
                                      ActionChip(
                                        label: Text(
                                          '${candidate.label} · ${(candidate.score! * 100).round()}%',
                                        ),
                                        onPressed: () => _addToSentence(
                                          candidate.label,
                                          recognition,
                                        ),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                        ],
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                l10n.restSentenceDraftCount(sentence.length),
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            if (sentence.isNotEmpty)
                              TextButton.icon(
                                style: TextButton.styleFrom(
                                  foregroundColor: AppColors.red,
                                  minimumSize: const Size(48, 48),
                                  visualDensity: VisualDensity.compact,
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
                        const SizedBox(height: 4),
                        if (sentence.isEmpty)
                          Text(
                            l10n.restSentenceEmptyHint,
                            style: TextStyle(
                              fontSize: 12.5,
                              color: scheme.onSurfaceVariant,
                              height: 1.35,
                            ),
                          )
                        else
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (var i = 0; i < sentence.length; i++)
                                InputChip(
                                  label: Text(sentence[i]),
                                  onDeleted: () => _removeWordAt(i),
                                ),
                            ],
                          ),
                        if (_savedConversation) ...[
                          const SizedBox(height: 8),
                          const Text(
                            'Đã lưu câu vào lịch sử hội thoại.',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.green,
                            ),
                          ),
                        ],
                        if (_speechError != null) ...[
                          const SizedBox(height: 8),
                          Text(
                            _speechError!,
                            style: const TextStyle(
                              fontSize: 13,
                              color: AppColors.red,
                            ),
                          ),
                        ],
                        const SizedBox(height: 10),
                        if (stackBottomButtons)
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              speakSentenceButton,
                              const SizedBox(height: 8),
                              saveSentenceButton,
                            ],
                          )
                        else
                          Row(
                            children: [
                              Expanded(child: speakSentenceButton),
                              const SizedBox(width: 8),
                              Expanded(child: saveSentenceButton),
                            ],
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  AppCard(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const SizedBox(height: 10),
                        const Text(
                          'Gợi ý từ tiếp theo',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const Text(
                          'Gợi ý từ dữ liệu có sẵn trên máy. Chạm để thêm vào câu.',
                        ),
                        Wrap(
                          key: const ValueKey('camera-suggestions'),
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            for (final word in suggestions)
                              ActionChip(
                                label: Text(word),
                                onPressed: () => _addToSentence(word),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: _translation.target,
                          isExpanded: true,
                          itemHeight: null,
                          decoration: const InputDecoration(
                            labelText: 'Ngôn ngữ dịch câu',
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: 'vi',
                              child: Text('Tiếng Việt'),
                            ),
                            DropdownMenuItem(
                              value: 'en',
                              child: Text('Tiếng Anh'),
                            ),
                          ],
                          onChanged: (target) {
                            if (target == null) return;
                            _translation.setInput(sentence, to: target);
                            unawaited(_speech.stop());
                          },
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          key: const ValueKey('camera-translate'),
                          onPressed:
                              sentence.isEmpty ||
                                  sentence.length > 40 ||
                                  _translation.busy
                              ? null
                              : _translateSentence,
                          icon: const Icon(Icons.translate),
                          label: Text(
                            _translation.busy ? 'Đang dịch…' : 'Dịch câu',
                          ),
                        ),
                        if (_translation.text != null)
                          Semantics(
                            liveRegion: true,
                            child: Text(
                              _translation.text!,
                              key: const ValueKey('camera-translation'),
                            ),
                          ),
                        if (_translation.error != null)
                          Semantics(
                            liveRegion: true,
                            child: Text(_translation.error!),
                          ),
                        const SizedBox(height: 8),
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

class _FirstTimeCameraGuide extends StatelessWidget {
  const _FirstTimeCameraGuide({required this.onDismiss});
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      key: const ValueKey('camera-first-guide'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: dark ? const Color(0xFF17203A) : const Color(0xFFEFF6FF),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: AppColors.blue.withValues(alpha: dark ? 0.45 : 0.28),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.shield_outlined, size: 18, color: scheme.primary),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'Hướng dẫn nhanh lần đầu',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: scheme.onSurface,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                key: const ValueKey('camera-guide-dismiss'),
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.blue,
                  foregroundColor: Colors.white,
                  minimumSize: const Size(0, 34),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
                onPressed: onDismiss,
                child: const Text(
                  'Đã hiểu',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '• Giữ mặt và cả hai tay trong khung hình, đủ sáng; thực hiện trọn ký hiệu rồi nghỉ nhẹ.',
            style: TextStyle(
              fontSize: 12,
              height: 1.35,
              color: scheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 4),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 6,
            runSpacing: 2,
            children: [
              Text(
                '• Khung xương:',
                style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
              ),
              const _LegendDot(color: _leftHandColor, label: 'tay trái'),
              const _LegendDot(color: _rightHandColor, label: 'tay phải'),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            '• Quyền riêng tư: khung hình được gửi tới dịch vụ AI, không lưu lại.',
            style: TextStyle(
              fontSize: 12,
              height: 1.35,
              color: scheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

class _LegendDot extends StatelessWidget {
  const _LegendDot({required this.color, required this.label});
  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Container(
        width: 8,
        height: 8,
        decoration: BoxDecoration(color: color, shape: BoxShape.circle),
      ),
      const SizedBox(width: 4),
      Text(
        label,
        style: TextStyle(
          fontSize: 12,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
    ],
  );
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
      child: Icon(icon, size: 19, color: active ? _leftHandColor : Colors.white),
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

class OpenCvOverlayPainter extends CustomPainter {
  OpenCvOverlayPainter(this.analysis, {required this.mirror});
  final Map<String, dynamic> analysis;
  final bool mirror;

  Offset point(List<dynamic> xy, Size size) {
    final x = (xy[0] as num).toDouble();
    return Offset(
      (mirror ? 1 - x : x) * size.width,
      (xy[1] as num).toDouble() * size.height,
    );
  }

  @override
  void paint(Canvas canvas, Size size) {
    final regionPaint = Paint()
      ..color = Colors.cyanAccent
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    final flowPaint = Paint()
      ..color = Colors.amberAccent
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    for (final value in analysis['regions'] as List? ?? []) {
      final region = value as Map;
      final box = region['box'] as List;
      final x = (box[0] as num).toDouble(), y = (box[1] as num).toDouble();
      final w = (box[2] as num).toDouble(), h = (box[3] as num).toDouble();
      final a = point([x, y], size), b = point([x + w, y + h], size);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromPoints(a, b),
          const Radius.circular(6),
        ),
        regionPaint,
      );
      final hull = region['hull'] as List;
      if (hull.length >= 3) {
        final first = point(hull.first as List, size);
        final path = Path()..moveTo(first.dx, first.dy);
        for (final p in hull.skip(1)) {
          final next = point(p as List, size);
          path.lineTo(next.dx, next.dy);
        }
        path.close();
        canvas.drawPath(path, regionPaint);
      }
    }
    for (final vector in analysis['flow_vectors'] as List? ?? []) {
      final ends = vector as List;
      final a = point(ends[0] as List, size), b = point(ends[1] as List, size);
      final delta = b - a;
      if (delta.distance < .5) {
        continue;
      }
      canvas.drawLine(a, b, flowPaint);
      final unit = delta / delta.distance;
      final normal = Offset(-unit.dy, unit.dx);
      canvas.drawLine(b, b - unit * 6 + normal * 3, flowPaint);
      canvas.drawLine(b, b - unit * 6 - normal * 3, flowPaint);
    }
  }

  @override
  bool shouldRepaint(covariant OpenCvOverlayPainter old) =>
      analysis != old.analysis || mirror != old.mirror;
}

class _HandPainter extends CustomPainter {
  _HandPainter(this.hands, {required this.mirror});
  final List<dynamic> hands;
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
      hands != old.hands || mirror != old.mirror;
}
