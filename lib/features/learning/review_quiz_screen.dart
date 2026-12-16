import '../../l10n/l10n.dart';
import 'learning_localizations.dart';
import '../../core/navigation.dart';

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/sign_ai/camera_capture.dart';
import '../../services/sign_ai/media_access_error.dart';
import '../../services/sign_ai/sign_ai_access.dart';
import '../../services/sign_ai/sign_ai_config.dart';
import '../../widgets/ui.dart';
import 'learning_widgets.dart';
import 'quiz_camera_connection.dart';

class ReviewQuizScreen extends StatefulWidget {
  const ReviewQuizScreen({
    super.key,
    required this.quizId,
    this.cameraFactory = createSignCamera,
    this.ticketLoader,
    this.channelFactory = WebSocketChannel.connect,
  });
  final String quizId;
  final SignCamera Function({required bool front}) cameraFactory;
  final Future<String> Function()? ticketLoader;
  final WebSocketChannel Function(Uri) channelFactory;
  @override
  State<ReviewQuizScreen> createState() => _ReviewQuizScreenState();
}

class _ReviewQuizScreenState extends State<ReviewQuizScreen>
    with WidgetsBindingObserver {
  AiAccessRequest? _aiAccess;
  LearningRecord? quiz;
  SignCamera? camera;
  WebSocketChannel? channel;
  StreamSubscription<dynamic>? subscription;
  StreamSubscription<LocalHandObservation>? localSubscription;
  Timer? watchdog;
  final clock = Stopwatch()..start();
  int lastResponse = 0, lastObservationSend = -1000;
  num lastObservationStamp = -1000, pendingObservation = -1;
  LocalHandObservation? waitingObservation;
  bool liveObservations = false;
  int? hands;
  int index = 0, sequence = 0, cameraGeneration = 0, streamProtocol = 1;
  bool loading = true, busy = false, startingCamera = false;
  bool stoppingCamera = false;
  bool cameraReady = false, framePending = false, previewReady = false;
  bool attempted = false;
  String? error, cameraError, confirmed;
  LearningService get service => context.read<LearningService>();
  List<LearningRecord> get questions => (quiz?['questions'] as List? ?? [])
      .map((q) => LearningRecord.from(q as Map))
      .toList();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => load());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_stopCamera());
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      unawaited(_stopByUser());
    }
  }

  Future<void> load() async {
    if (!mounted) return;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final value = await service.quiz(widget.quizId);
      if (!mounted) return;
      quiz = value;
      final list = questions;
      final unanswered = list.indexWhere(
        (q) => '${q['recognizedLabel'] ?? ''}'.isEmpty,
      );
      index = unanswered >= 0
          ? unanswered
          : (list.isEmpty ? 0 : list.length - 1);
      final saved = list.isEmpty
          ? ''
          : '${list[index]['recognizedLabel'] ?? ''}';
      confirmed = saved.isEmpty ? null : saved;
    } catch (e) {
      if (mounted) {
        error = e is ApiException
            ? learningError(context, e)
            : context.l10n.learnUnableToLoadReview;
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _startCamera() async {
    if (startingCamera || stoppingCamera || camera != null) return;
    final generation = ++cameraGeneration;
    var stage = 'camera';
    setState(() {
      startingCamera = true;
      cameraError = null;
      confirmed = null;
      attempted = false;
      hands = null;
    });
    SignCamera? created;
    try {
      created = widget.cameraFactory(front: true);
      camera = created;
      await created.initialize();
      if (!mounted || generation != cameraGeneration) {
        await created.close();
        return;
      }
      setState(() => previewReady = true);
      if (created is LocalTrackingCamera) {
        localSubscription = (created as LocalTrackingCamera).localTracking
            .listen((observation) {
              if (mounted && generation == cameraGeneration) {
                _sendObservation(observation);
              }
            });
      }
      stage = 'service';
      final access = AiAccessRequest();
      _aiAccess = access;
      final uri = await quizCameraSocketUri(
        serviceUrl: SignAiConfig.defaultUrl,
        gatewayUrl: SignAiConfig.gatewayUrl,
        ticketLoader: () => access.wait(
          widget.ticketLoader?.call() ?? loadAiStreamTicket(request: access),
        ),
      );
      if (!mounted || generation != cameraGeneration) return;
      final socket = widget.channelFactory(uri);
      channel = socket;
      await socket.ready.timeout(const Duration(seconds: 15));
      if (!mounted || generation != cameraGeneration) {
        await socket.sink.close();
        return;
      }
      final copy = context.l10n;
      subscription = socket.stream.listen(
        (data) {
          if (mounted && generation == cameraGeneration) _onMessage(data);
        },
        onError: (_) =>
            _cameraFailure(copy.learnRecognitionServiceConnectionLost),
        onDone: () {
          if (cameraReady) {
            _cameraFailure(copy.learnTheRecognitionServiceDisconnected);
          }
        },
      );
      socket.sink.add(
        jsonEncode({
          'mode': 'words',
          'vision': false,
          'token': SignAiConfig.token,
        }),
      );
      sequence = 0;
      framePending = false;
      lastObservationStamp = -1000;
      pendingObservation = -1;
      waitingObservation = null;
      lastResponse = clock.elapsedMilliseconds;
      await created.start((frame) {
        if (!mounted || !cameraReady || framePending) return;
        framePending = true;
        socket.sink.add(
          frame.packet(sequence++, DateTime.now().millisecondsSinceEpoch),
        );
      }, () => mounted && cameraReady && !framePending);
      if (!mounted || generation != cameraGeneration) return;
      watchdog = Timer.periodic(const Duration(seconds: 2), (_) {
        if (clock.elapsedMilliseconds - lastResponse > 15000) {
          _cameraFailure(context.l10n.learnAIDidNotReturnACameraResult);
        }
      });
      if (mounted) setState(() => startingCamera = false);
    } catch (e) {
      if (!mounted || generation != cameraGeneration) return;
      await _stopCamera();
      if (mounted) {
        setState(() {
          startingCamera = false;
          cameraError = stage == 'camera'
              ? (e is MediaAccessException
                    ? e.message
                    : mediaAccessError(e.toString()).message)
              : (e is ApiException
                    ? learningError(context, e)
                    : context.l10n.learnTheCameraIsOpenButRecognitionIs);
        });
      }
    }
  }

  void _sendObservation(LocalHandObservation observation) {
    final measured = observation.handObservation;
    final stamp = measured?['timestamp_ms'];
    if (!cameraReady ||
        !liveObservations ||
        measured == null ||
        stamp is! num) {
      return;
    }
    final now = clock.elapsedMilliseconds;
    if (pendingObservation >= 0 && now - lastObservationSend < 1000) {
      waitingObservation = observation;
      return;
    }
    if (stamp - lastObservationStamp < 66) return;
    waitingObservation = null;
    pendingObservation = stamp;
    lastObservationStamp = stamp;
    lastObservationSend = now;
    channel?.sink.add(
      jsonEncode({'type': 'hand_observation', 'observation': measured}),
    );
  }

  void _onMessage(dynamic data) {
    if (!mounted) return;
    try {
      final message = jsonDecode(data as String) as Map<String, dynamic>;
      if (message['type'] == 'error') {
        _cameraFailure(
          message['message']?.toString() ??
              context.l10n.learnTheRecognitionServiceEncounteredAnError,
        );
      } else if (message['type'] == 'ready') {
        liveObservations = message['live_word_observations'] == true;
        streamProtocol = (message['stream_protocol'] as num?)?.toInt() ?? 1;
        setState(() {
          cameraReady = true;
          startingCamera = false;
          cameraError = null;
        });
      } else if (message['type'] == 'frame_received') {
        if (message['sequence'] == sequence - 1) framePending = false;
      } else if (message['type'] == 'observation_received') {
        if (message['timestamp_ms'] == pendingObservation) {
          pendingObservation = -1;
          final waiting = waitingObservation;
          waitingObservation = null;
          if (waiting != null) _sendObservation(waiting);
        }
      } else if (message['type'] == 'result') {
        lastResponse = clock.elapsedMilliseconds;
        final activeCamera = camera;
        if (activeCamera is ForegroundTrackingCamera &&
            message['foreground_context'] is List &&
            message['timestamp_ms'] is num) {
          (activeCamera as ForegroundTrackingCamera).updateTrackingContext(
            message['foreground_context'] as List,
            (message['timestamp_ms'] as num).round(),
          );
        }
        if (streamProtocol < 2) {
          framePending = false;
        }
        final value = message['confirmed'] as String?;
        final count = (message['hands'] as num?)?.toInt() ?? 0;
        if (!attempted ||
            count != hands ||
            (confirmed == null && value != null)) {
          setState(() {
            attempted = true;
            hands = count;
            if (confirmed == null && value != null && value.trim().isNotEmpty) {
              confirmed = value;
            }
          });
        }
      }
    } catch (_) {
      _cameraFailure(
        context.l10n.learnInvalidRecognitionResponseReconnectTheCamera,
      );
    }
  }

  void _cameraFailure(String message) {
    if (!mounted) return;
    unawaited(_stopCamera());
    setState(() {
      cameraError = message;
      cameraReady = false;
    });
  }

  Future<void> _stopCamera() async {
    _aiAccess?.cancel();
    _aiAccess = null;
    watchdog?.cancel();
    watchdog = null;
    final local = localSubscription;
    localSubscription = null;
    cameraGeneration++;
    cameraReady = false;
    previewReady = false;
    startingCamera = false;
    framePending = false;
    liveObservations = false;
    final sub = subscription, socket = channel, activeCamera = camera;
    subscription = null;
    channel = null;
    camera = null;
    await local?.cancel();
    await sub?.cancel();
    try {
      await activeCamera?.close();
    } catch (_) {}
    try {
      await socket?.sink.close().timeout(const Duration(seconds: 2));
    } catch (_) {}
  }

  Future<void> _retrySign() async {
    if (busy || startingCamera || stoppingCamera) return;
    setState(() => busy = true);
    await _restartForQuestion();
    if (mounted) setState(() => busy = false);
  }

  Future<void> _restartForQuestion() async {
    await _stopCamera();
    if (!mounted) return;
    setState(() {
      confirmed = null;
      hands = null;
    });
    // A fresh inference session cannot reuse the previous question's held sign.
    await _startCamera();
  }

  Future<void> _stopByUser() async {
    if (stoppingCamera) return;
    setState(() {
      stoppingCamera = true;
      cameraError = null;
    });
    await _stopCamera();
    if (mounted) setState(() => stoppingCamera = false);
  }

  Future<void> _recordAndAdvance({bool skip = false}) async {
    final list = questions;
    if (busy ||
        stoppingCamera ||
        list.isEmpty ||
        (confirmed == null && !(skip && attempted))) {
      return;
    }
    final isLastQuestion = index == list.length - 1;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final current = list[index];
      final value = await service.saveQuizCapture(
        widget.quizId,
        entryId: '${current['entryId']}',
        recognizedLabel: skip ? '' : confirmed!,
      );
      if (!mounted) return;
      setState(() {
        quiz = value;
        if (!isLastQuestion) {
          index++;
          confirmed = null;
        }
      });
      if (isLastQuestion) {
        await _submit();
      } else {
        await _restartForQuestion();
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToSaveTheCameraResult,
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _submit() async {
    try {
      final value = await service.submitQuiz(widget.quizId);
      if (mounted) setState(() => quiz = value);
      await _stopCamera();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToFinishReview,
        );
      }
    }
  }

  Widget _cameraPanel(LearningRecord question) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: AspectRatio(
            aspectRatio: previewReady ? camera!.aspectRatio : 2,
            child: previewReady
                ? camera!.preview()
                : Container(
                    color: const Color(0xFF111827),
                    child: _CameraPlaceholder(
                      message: confirmed == null
                          ? context.l10n.learnTurnOnTheCameraAndWaitFor
                          : context.l10n.learnRecognizedP0YouCanSaveTheResult(
                              confirmed!,
                            ),
                    ),
                  ),
          ),
        ),
        const SizedBox(height: 12),
        if (!previewReady)
          AppButton(
            context.l10n.learnOpenRecognitionCamera,
            icon: Icons.camera_alt_outlined,
            busy: startingCamera || stoppingCamera,
            onPressed: startingCamera || stoppingCamera ? null : _startCamera,
          )
        else
          AppCard(
            child: Row(
              children: [
                Icon(
                  cameraReady ? Icons.wifi_tethering : Icons.hourglass_top,
                  color: cameraReady ? const Color(0xFF008F7A) : Colors.orange,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        cameraReady
                            ? context.l10n.learnAIConnected
                            : context.l10n.learnConnectingToAI,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      BodyText(
                        cameraReady
                            ? (confirmed == null
                                  ? (hands == null
                                        ? context
                                              .l10n
                                              .learnWaitingForTheFirstCameraFrame
                                        : hands == 0
                                        ? context
                                              .l10n
                                              .learnNoHandsDetectedKeepYourFullHands
                                        : context.l10n
                                              .learnDetectedP0HandsCompleteTheSignP1(
                                                hands!,
                                                question['word'],
                                              ))
                                  : context.l10n.learnRecognizedP0(confirmed!))
                            : context.l10n.learnCameraIsOnWaitingForRecognition,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        if (camera != null || startingCamera || stoppingCamera) ...[
          const SizedBox(height: 10),
          AppButton(
            context.l10n.learnStopCamera,
            icon: Icons.stop_circle_outlined,
            outlined: true,
            busy: stoppingCamera,
            onPressed: stoppingCamera ? null : _stopByUser,
          ),
        ],
        if (cameraError != null) ...[
          const SizedBox(height: 8),
          Notice(cameraError!),
          TextButton.icon(
            onPressed: _startCamera,
            icon: const Icon(Icons.refresh),
            label: Text(context.l10n.learnReconnect),
          ),
        ],
      ],
    );
  }

  Widget resultView(LearningRecord result) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Heading(context.l10n.learnReviewResults, size: 24),
      const SizedBox(height: 12),
      SignVoiceBadge(context.l10n.learnAssessedBySignRecognition),
      const SizedBox(height: 16),
      Heading(context.l10n.learnP010Points(result['score']), size: 28),
      const SizedBox(height: 12),
      BodyText('${result['feedback']}'),
      const SizedBox(height: 12),
      Notice(context.l10n.learnEachCorrectlyRecognizedSignEarns10Points),
      const SizedBox(height: 16),
      for (final item in (result['items'] as List? ?? []))
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Heading('${item['word']} · ${item['score']}/10', size: 18),
                const SizedBox(height: 8),
                BodyText(
                  context.l10n.learnCameraRecognizedP0(
                    '${item['recognizedLabel'] ?? ''}'.isEmpty
                        ? context.l10n.learnNotRecognizedSkipped
                        : item['recognizedLabel'],
                  ),
                ),
                const SizedBox(height: 8),
                BodyText('${item['feedback']}'),
                const SizedBox(height: 10),
                Text(
                  item['applied'] == true
                      ? context.l10n.learnStatusP0(
                          learningLabelsFor(context)[item['stage']] ?? '',
                        )
                      : context
                            .l10n
                            .learnProgressChangedDuringTheReviewTheLatest,
                ),
              ],
            ),
          ),
        ),
      AppButton(
        context.l10n.learnBackToTopic,
        icon: Icons.arrow_back,
        onPressed: () {
          replaceAppRoute(context, '/learn/topic/${quiz!['topicId']}?study=1');
        },
      ),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final result = quiz?['result'];
    final list = questions;
    final question = list.isEmpty
        ? null
        : list[index.clamp(0, list.length - 1).toInt()];
    final recognized = confirmed;
    String normalize(String value) => value
        .trim()
        .toLowerCase()
        .replaceAll('_', ' ')
        .replaceAll(RegExp(r'\s+'), ' ');
    final matches =
        question != null &&
        recognized != null &&
        [
          question['word'],
          ...question['aliases'] as List? ?? [],
        ].any((word) => normalize('$word') == normalize(recognized));
    return AppPage(
      title: context.l10n.learnReviewQuiz,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (loading) const LinearProgressIndicator(),
          if (error != null) ...[
            Notice(error!),
            if (!loading && quiz == null)
              TextButton.icon(
                onPressed: load,
                icon: const Icon(Icons.refresh),
                label: Text(context.l10n.retry),
              ),
            const SizedBox(height: 12),
          ],
          if (!loading && result is Map)
            resultView(LearningRecord.from(result))
          else if (!loading && question != null) ...[
            Heading(
              context.l10n.learnQuestionP0P1(index + 1, list.length),
              size: 21,
            ),
            const SizedBox(height: 12),
            LinearProgressIndicator(value: (index + 1) / list.length),
            const SizedBox(height: 20),
            Heading('${question['word']}', size: 28),
            const SizedBox(height: 8),
            BodyText('${question['prompt']}'),
            const SizedBox(height: 8),
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: Text(context.l10n.learnViewSampleVideoOrImages),
              children: [
                LearningWordContent(
                  question,
                  showMeaning: false,
                  hideQuizLabels: true,
                ),
              ],
            ),
            const SizedBox(height: 16),
            _cameraPanel(question),
            const SizedBox(height: 14),
            if (recognized != null) ...[
              SignVoiceBadge(
                matches
                    ? context.l10n.learnMatchedSignP0(question['word'])
                    : context.l10n.learnNotMatchedAIRecognizedP0(recognized),
                color: matches
                    ? const Color(0xFF15803D)
                    : const Color(0xFFB45309),
              ),
              TextButton.icon(
                onPressed: busy ? null : _retrySign,
                icon: const Icon(Icons.replay),
                label: Text(context.l10n.learnTryTheSignAgain),
              ),
              const SizedBox(height: 12),
            ],
            BodyText(context.l10n.learnWatchTheSampleThenSignWithThe),
            const SizedBox(height: 16),
            AppButton(
              index == list.length - 1
                  ? context.l10n.learnSaveFinish
                  : context.l10n.learnSaveNextQuestion,
              icon: index == list.length - 1
                  ? Icons.check
                  : Icons.arrow_forward,
              busy: busy,
              onPressed: busy || stoppingCamera || recognized == null
                  ? null
                  : () => _recordAndAdvance(),
            ),
            if (attempted && recognized == null)
              TextButton(
                onPressed: busy || stoppingCamera
                    ? null
                    : () => _recordAndAdvance(skip: true),
                child: Text(context.l10n.learnSkipKeepThisWordInNeedsReview),
              ),
            if (index > 0)
              TextButton.icon(
                onPressed: busy
                    ? null
                    : () async {
                        setState(() {
                          busy = true;
                          index--;
                        });
                        await _restartForQuestion();
                        if (mounted) setState(() => busy = false);
                      },
                icon: const Icon(Icons.arrow_back),
                label: Text(context.l10n.learnPreviousQuestion),
              ),
          ],
        ],
      ),
    );
  }
}

class _CameraPlaceholder extends StatelessWidget {
  const _CameraPlaceholder({required this.message});
  final String message;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            Icons.front_hand_outlined,
            size: 48,
            color: Colors.white70,
          ),
          const SizedBox(height: 10),
          Flexible(
            child: Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white70),
            ),
          ),
        ],
      ),
    ),
  );
}
