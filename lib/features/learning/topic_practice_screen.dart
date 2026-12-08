import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/navigation.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'learning_widgets.dart';
import 'practice_model.dart';
import 'sentence_widgets.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/camera_practice_panel.dart';

typedef _PendingAnswer = ({String questionId, String optionId, int attempt});

class TopicPracticeScreen extends StatefulWidget {
  const TopicPracticeScreen({
    super.key,
    required this.topicId,
    required this.page,
    required this.service,
    this.sentenceService,
    this.storageKey,
    this.onCompleted,
    this.initialSession,
    this.mistakesEntryIds,
  });

  final String topicId;
  final int page;
  final LearningService service;
  final SentenceService? sentenceService;
  final String? storageKey;
  final void Function(PracticeCompleteSummary)? onCompleted;
  final PracticeSession? initialSession;
  final List<String>? mistakesEntryIds;

  @override
  State<TopicPracticeScreen> createState() => _TopicPracticeScreenState();
}

class _TopicPracticeScreenState extends State<TopicPracticeScreen>
    with WidgetsBindingObserver {
  final scroll = ScrollController();
  final queue = <String>[];
  final skippedCameras = <String>{};
  SharedPreferences? prefs;
  String? sessionId, error, notice;
  PracticeSession? session;
  PracticeAnswerResult? verdict;
  PracticeCompleteSummary? summary;
  _PendingAnswer? pendingAnswer;
  ({String questionId, String attemptId})? pendingCamera;
  Future<CameraPolicy>? cameraPolicy;
  Future<void> Function()? retryOperation;
  Timer? cooldown;
  int? selection;
  bool busy = false, needsNew = false, forbidden = false, waiting = false;

  List<SentenceUnitItem> _sentenceUnits = const [];
  int _sentenceTotalAvailable = 0;
  int _sentenceIndex = 0;
  bool _inSentenceStage = false;
  bool _sentenceLoading = false;
  bool _sentenceSubmitting = false;
  SentenceExerciseData? _sentenceExercise;
  String? _sentenceChoiceId;
  ({String unitId, String exerciseId, String choiceId})? _pendingSentenceAnswer;
  SentenceAnswerVerdict? _sentenceVerdict;
  String? _sentenceError;
  bool _sentenceErrorRetryable = false;
  bool _sentenceErrorRestart = false;
  final _countedSentenceResults = <String, bool>{};
  int get _sentenceAnswered => _countedSentenceResults.length;
  int get _sentenceCorrect =>
      _countedSentenceResults.values.where((v) => v).length;

  SentenceService? get _effectiveSentenceService {
    if (widget.sentenceService != null) return widget.sentenceService;
    try {
      return context.read<SentenceService>();
    } catch (_) {
      return null;
    }
  }

  PracticeQuestion? get question => queue.isEmpty
      ? null
      : session?.questions
            .where((q) => q.questionId == queue.first)
            .firstOrNull;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(run(open));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    cooldown?.cancel();
    scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        !busy &&
        summary == null &&
        sessionId != null &&
        !forbidden) {
      unawaited(run(refresh));
    }
  }

  Future<void> remember(String? id) async {
    final key = widget.storageKey;
    if (key == null) return;
    try {
      final store = prefs ??= await SharedPreferences.getInstance();
      if (id == null) {
        await store.remove(key);
      } else {
        await store.setString(key, id);
      }
    } catch (_) {
      // POST also resumes the server's open session if device storage fails.
    }
  }

  Future<void> open() async {
    if (widget.initialSession != null) {
      sessionId = widget.initialSession!.sessionId;
      adopt(widget.initialSession!);
      return;
    }
    if (widget.storageKey != null) {
      try {
        prefs = await SharedPreferences.getInstance();
        sessionId = prefs?.getString(widget.storageKey!);
      } catch (_) {
        /* Server can still resume via POST. */
      }
    }
    if (sessionId == null) {
      await create();
    } else {
      await refresh();
    }
  }

  Future<void> create() async {
    pendingCamera = null;
    final value = widget.mistakesEntryIds != null
        ? await widget.service.startMistakesPractice(
            entryIds: widget.mistakesEntryIds,
            limit: widget.mistakesEntryIds!.length,
          )
        : await widget.service.createPracticeSession(
            widget.topicId,
            page: widget.page,
          );
    sessionId = value.sessionId;
    await remember(sessionId);
    adopt(value);
    if (value.status == 'COMPLETED' ||
        (value.remaining == 0 && queue.isEmpty)) {
      await complete();
    }
  }

  void adopt(PracticeSession value) {
    if (session?.sessionId != value.sessionId) skippedCameras.clear();
    session = value;
    // Only presentation order lives here; attempt counts and verdicts are GET data.
    queue
      ..clear()
      ..addAll(
        [
          ...value.questions.where(
            (q) => !q.locked && !q.solved && !q.exhausted && q.attempts == 0,
          ),
          ...value.questions.where(
            (q) => !q.locked && !q.solved && !q.exhausted && q.attempts > 0,
          ),
          ...value.questions.where((q) => q.exhausted),
        ].map((q) => q.questionId).where((id) => !skippedCameras.contains(id)),
      );
    pendingAnswer = null;
    verdict = null;
    selection = null;
  }

  Future<void> refresh() async {
    final value = await widget.service.getPracticeSession(sessionId!);
    adopt(value);
    if (value.status == 'COMPLETED' ||
        (value.remaining == 0 && queue.isEmpty)) {
      await complete();
    }
  }

  Future<void> run(Future<void> Function() operation) async {
    if (busy || waiting || !mounted) return;
    setState(() {
      busy = true;
      error = null;
      needsNew = false;
      notice = null;
    });
    retryOperation = operation;
    try {
      await operation();
      retryOperation = null;
    } catch (e) {
      if (!mounted) return;
      if (e is ApiException &&
          e.statusCode == 409 &&
          (e.code == 'PRACTICE_ATTEMPT_CONFLICT' ||
              e.code == 'PRACTICE_SESSION_COMPLETED' ||
              e.code == 'PRACTICE_INCOMPLETE')) {
        try {
          await refresh();
          notice = 'Phiên đã thay đổi. Đã tải lại trạng thái từ máy chủ.';
          retryOperation = null;
        } catch (refreshError) {
          retryOperation = refresh;
          handleError(refreshError);
        }
      } else {
        handleError(e);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void handleError(Object e) {
    final api = e is ApiException ? e : null;
    forbidden = api?.statusCode == 403 || api?.code == 'SESSION_CHANGED';
    needsNew =
        api?.statusCode == 410 ||
        api?.statusCode == 404 ||
        (api?.statusCode == 409 &&
            api?.code != 'PRACTICE_UNAVAILABLE' &&
            api?.code != 'NOT_ENROLLED');
    if (forbidden) {
      error = api?.code == 'GUEST_TRIAL_EXPIRED'
          ? 'Phiên dùng thử đã hết hạn. Hãy đăng nhập để tiếp tục.'
          : api?.message ?? 'Tài khoản đã thay đổi. Hãy mở lại bài học.';
    } else if (api?.code == 'CAMERA_REQUIRED') {
      needsNew = false;
      error = 'Hãy quay lại bài học và hoàn thành thực hành camera trước khi xác nhận kết quả.';
    } else if (needsNew) {
      error = 'Phiên luyện tập đã hết hạn hoặc không còn khả dụng. Hãy tạo phiên mới.';
    } else if (api?.code == 'PRACTICE_UNAVAILABLE') {
      error = 'Chưa đủ bốn video và đáp án khác nhau để luyện tập.';
    } else if (api?.code == 'NOT_ENROLLED') {
      error = 'Hãy ghi danh chủ đề trước khi luyện tập.';
    } else if (api?.statusCode == 429) {
      error = 'Bạn thao tác hơi nhanh. Hãy chờ một chút rồi thử lại.';
      waiting = true;
      cooldown?.cancel();
      cooldown = Timer(const Duration(seconds: 2), () {
        if (mounted) setState(() => waiting = false);
      });
    } else {
      error =
          'Chưa kết nối được máy chủ. Bài luyện tập được giữ để bạn thử lại.';
    }
  }

  Future<void> newSession() async {
    sessionId = null;
    session = null;
    queue.clear();
    pendingAnswer = null;
    verdict = null;
    selection = null;
    _pendingSentenceAnswer = null;
    _countedSentenceResults.clear();
    await remember(null);
    await create();
  }

  Future<void> answer() async {
    final q = question;
    if (q == null || selection == null || verdict != null || q.exhausted) {
      return;
    }
    pendingAnswer ??= (
      questionId: q.questionId,
      optionId: q.options[selection!].optionId,
      attempt: q.attempts + 1,
    );
    await sendAnswer();
  }

  Future<void> sendAnswer() async {
    final payload = pendingAnswer!;
    final result = await widget.service.answerPractice(
      sessionId!,
      questionId: payload.questionId,
      optionId: payload.optionId,
      attempt: payload.attempt,
    );
    // A replay's remaining count is historical: always reconcile through GET.
    final value = await widget.service.getPracticeSession(sessionId!);
    final previouslyLocked = session!.questions
        .where((q) => q.locked)
        .map((q) => q.questionId)
        .toSet();
    session = value;
    // Preserve deliberate skips/requeue order while adding only camera items unlocked by this answer.
    queue.addAll(
      value.questions
          .where(
            (q) =>
                previouslyLocked.contains(q.questionId) &&
                !q.locked &&
                !q.solved,
          )
          .map((q) => q.questionId),
    );
    pendingAnswer = null;
    verdict = result;
    if (value.status == 'COMPLETED') {
      await complete();
    }
  }

  void retryQuestion({bool atEnd = false}) {
    setState(() {
      if (atEnd && verdict?.requeue == true) queue.add(queue.removeAt(0));
      verdict = null;
      selection = null;
    });
    top();
  }

  Future<void> advance() async {
    if (queue.isNotEmpty) queue.removeAt(0);
    verdict = null;
    selection = null;
    if (queue.isEmpty && session!.remaining == 0) await complete();
    top();
  }

  Future<void> complete({bool skipRemaining = false}) async {
    final value = await widget.service.completePractice(
      sessionId!,
      skipRemaining: skipRemaining,
    );
    summary = value;
    widget.onCompleted?.call(value);
    await remember(null);
    await _maybeStartSentenceStage();
    top();
  }

  Future<void> _maybeStartSentenceStage() async {
    if (widget.mistakesEntryIds != null) return;
    final svc = _effectiveSentenceService;
    if (svc == null || !mounted) return;
    try {
      final data = await svc.listTopicSentences(widget.topicId);
      if (!mounted) return;
      final picked = pickPracticeSentenceUnits(data.units, maxCount: 5);
      _sentenceTotalAvailable = data.summary.unlocked;
      if (picked.isEmpty) return;
      _sentenceUnits = picked;
      _sentenceIndex = 0;
      _pendingSentenceAnswer = null;
      _sentenceErrorRetryable = false;
      _sentenceErrorRestart = false;
      _countedSentenceResults.clear();
      _inSentenceStage = true;
      unawaited(_loadSentenceExercise(0));
    } catch (_) {
      // Silently skip Stage 2 when sentence service is unavailable or empty.
    }
  }

  Future<void> _loadSentenceExercise(int idx) async {
    final svc = _effectiveSentenceService;
    if (svc == null || idx >= _sentenceUnits.length) {
      if (mounted) setState(() => _inSentenceStage = false);
      return;
    }
    if (mounted) {
      setState(() {
        _sentenceLoading = true;
        _sentenceExercise = null;
        _sentenceChoiceId = null;
        _pendingSentenceAnswer = null;
        _sentenceVerdict = null;
        _sentenceError = null;
        _sentenceErrorRetryable = false;
        _sentenceErrorRestart = false;
      });
    }
    try {
      final ex = await svc.startExercise(
        _sentenceUnits[idx].id,
        SentenceExerciseType.watchAndPickMeaning,
      );
      if (!mounted) return;
      setState(() {
        _sentenceExercise = ex;
        _sentenceLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      final info = classifySentenceError(e, exerciseContext: true);
      if (!info.retryable) {
        if (idx + 1 < _sentenceUnits.length) {
          setState(() => _sentenceIndex = idx + 1);
          unawaited(_loadSentenceExercise(idx + 1));
        } else {
          setState(() {
            _sentenceLoading = false;
            _inSentenceStage = false;
          });
        }
        return;
      }
      setState(() {
        _sentenceError = info.message;
        _sentenceErrorRetryable = info.retryable;
        _sentenceErrorRestart = true;
        _sentenceLoading = false;
      });
    }
  }

  Future<void> _submitSentenceChoice() async {
    final svc = _effectiveSentenceService;
    if (svc == null || _sentenceSubmitting || _sentenceVerdict != null) {
      return;
    }
    final payload =
        _pendingSentenceAnswer ??
        (_sentenceExercise != null && _sentenceChoiceId != null
            ? (
                unitId: _sentenceUnits[_sentenceIndex].id,
                exerciseId: _sentenceExercise!.exerciseId,
                choiceId: _sentenceChoiceId!,
              )
            : null);
    if (payload == null) return;
    setState(() {
      _pendingSentenceAnswer = payload;
      _sentenceSubmitting = true;
      _sentenceError = null;
      _sentenceErrorRetryable = false;
      _sentenceErrorRestart = false;
    });
    try {
      final result = await svc.submitAnswer(
        payload.unitId,
        WatchSentenceAnswer(
          exerciseId: payload.exerciseId,
          choiceId: payload.choiceId,
        ),
      );
      if (!mounted) return;
      setState(() {
        _pendingSentenceAnswer = null;
        _sentenceVerdict = result;
        _countedSentenceResults.putIfAbsent(
          payload.exerciseId,
          () => result.correct,
        );
      });
    } catch (e) {
      if (!mounted) return;
      final info = classifySentenceError(e, exerciseContext: true);
      setState(() {
        if (!info.retryable || info.restartExercise) {
          _pendingSentenceAnswer = null;
        }
        _sentenceError = info.message;
        _sentenceErrorRetryable = info.retryable;
        _sentenceErrorRestart = info.restartExercise;
      });
    } finally {
      if (mounted) setState(() => _sentenceSubmitting = false);
    }
  }

  void _advanceSentence() {
    if (_sentenceIndex + 1 < _sentenceUnits.length) {
      final next = _sentenceIndex + 1;
      setState(() => _sentenceIndex = next);
      unawaited(_loadSentenceExercise(next));
      top();
    } else {
      setState(() => _inSentenceStage = false);
      top();
    }
  }

  void top() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) scroll.jumpTo(0);
  });

  Widget video(PracticeContent content, String label, String id) =>
      LearningWordContent(
        {...content.toMediaRecord(), 'word': label},
        key: ValueKey('practice-video-${question?.questionId}-$id'),
        showMeaning: false,
        hideQuizLabels: true,
        showFrames: false,
        previewHeight: 176,
      );

  Future<void> attachCamera() async {
    final payload = pendingCamera!;
    await widget.service.answerCameraPractice(
      sessionId!,
      questionId: payload.questionId,
      attemptId: payload.attemptId,
    );
    final fresh = await widget.service.getPracticeSession(sessionId!);
    pendingCamera = null;
    adopt(fresh);
    if (fresh.status == 'COMPLETED' ||
        (fresh.remaining == 0 && queue.isEmpty)) {
      await complete();
    }
  }

  List<Widget> cameraView(PracticeQuestion q) => [
    Heading('Thực hành camera · ${q.prompt.label}', size: 24),
    const BodyText(
      'Có thể thử lại không giới hạn. Quiz chỉ ghi nhớ khi đúng lần đầu.',
    ),
    if (q.lastCorrect == false)
      const Notice('Lần trước chưa đạt. Hãy thực hiện lại ký hiệu theo mẫu.'),
    if (pendingCamera != null)
      AppButton(
        'Gửi lại kết quả camera',
        busy: busy,
        onPressed: busy ? null : () => run(attachCamera),
      )
    else
      FutureBuilder<CameraPolicy>(
        future: cameraPolicy ??= widget.service.getCameraPolicy(),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return TextButton(
              onPressed: () => setState(() => cameraPolicy = null),
              child: const Text('Tải lại chính sách camera'),
            );
          }
          final policy = snapshot.data;
          if (policy == null) {
            return const Notice('Đang tải chính sách camera…');
          }
          return CameraPracticePanel(
            key: ValueKey('session-camera-${q.questionId}'),
            onReload: () => run(() async {
              cameraPolicy = null;
              await refresh();
            }),
            topicId: widget.topicId,
            word: {
              '_id': q.entryId,
              'word': q.prompt.label,
              'stage': 'LEARNING',
              'cameraStatus': 'NONE',
              'signTemplate': q.signTemplate,
              'cameraExempt': q.cameraExempt,
              if (q.sample?.videoUrl?.isNotEmpty == true)
                'videoUrl': q.sample!.videoUrl,
            },
            service: widget.service,
            policy: CameraPolicy(
              enabled: policy.enabled,
              requiredForProgress: q.requiredCamera,
              scoreThreshold: policy.scoreThreshold,
              qualityThreshold: policy.qualityThreshold,
              scorerVersion: policy.scorerVersion,
              bypassReasons: policy.bypassReasons,
              allowedTemplateStatuses: policy.allowedTemplateStatuses,
            ),
            active:
                !busy &&
                !waiting &&
                !forbidden &&
                ModalRoute.isCurrentOf(context) != false,
            onConfirmed: (receipt) {
              if (receipt.attemptId == null ||
                  !mounted ||
                  busy ||
                  pendingCamera != null) {
                return;
              }
              pendingCamera = (
                questionId: q.questionId,
                attemptId: receipt.attemptId!,
              );
              unawaited(run(attachCamera));
            },
          );
        },
      ),
    if (!q.requiredCamera)
      TextButton(
        onPressed: busy
            ? null
            : () => run(() async {
                skippedCameras.add(q.questionId);
                queue.remove(q.questionId);
                if (queue.isEmpty && session!.remaining == 0) await complete();
              }),
        child: const Text('Bỏ qua camera tùy chọn'),
      ),
  ];

  List<Widget> questionView(PracticeQuestion q) {
    if (q.locked) {
      return [const Notice('Hãy trả lời quiz để mở nội dung camera.')];
    }
    if (q.direction == PracticeDirection.camera) return cameraView(q);
    final wordToVideo = q.direction == PracticeDirection.wordToVideo;
    final checked = verdict != null || q.exhausted;
    final canRetry = verdict?.requeue == true && !q.exhausted;
    final correctId = verdict?.correctOptionId ?? q.correctOptionId;
    final correctIndex = q.options.indexWhere((o) => o.optionId == correctId);
    final colors = Theme.of(context).colorScheme;
    return [
      Semantics(
        header: true,
        child: Heading(
          'Còn ${session!.remaining} câu chưa giải đúng',
          size: 18,
        ),
      ),
      if (q.attempts > 0) BodyText('Đã thử ${q.attempts} / 5 lần'),
      const SizedBox(height: 8),
      LinearProgressIndicator(
        value: session!.questions.isEmpty
            ? 0
            : (session!.questions.length - session!.remaining) /
                  session!.questions.length,
      ),
      const SizedBox(height: 16),
      if (wordToVideo) ...[
        const BodyText('Chọn video thể hiện từ sau'),
        const SizedBox(height: 4),
        Heading(q.prompt.label!, size: 24),
      ] else ...[
        const Heading('Ký hiệu này có nghĩa là gì?', size: 24),
        const SizedBox(height: 12),
        video(q.prompt, 'câu hỏi', 'prompt'),
      ],
      const SizedBox(height: 12),
      for (final (index, option) in q.options.indexed)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Semantics(
            selected: selection == index,
            child: OutlinedButton(
              key: ValueKey('practice-choice-$index'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                alignment: Alignment.centerLeft,
                backgroundColor: selection == index
                    ? colors.primaryContainer
                    : null,
                foregroundColor: selection == index
                    ? colors.onPrimaryContainer
                    : null,
                disabledBackgroundColor: selection == index
                    ? colors.primaryContainer
                    : null,
                disabledForegroundColor: selection == index
                    ? colors.onPrimaryContainer
                    : null,
              ),
              onPressed:
                  checked || busy || error != null || pendingAnswer != null
                  ? null
                  : () => setState(() => selection = index),
              child: Text(
                wordToVideo
                    ? 'Video ${String.fromCharCode(65 + index)}'
                    : option.content.label!,
              ),
            ),
          ),
        ),
      if (wordToVideo && selection != null) ...[
        const SizedBox(height: 8),
        video(
          q.options[selection!].content,
          'lựa chọn ${String.fromCharCode(65 + selection!)}',
          q.options[selection!].optionId,
        ),
      ],
      const SizedBox(height: 12),
      if (!checked)
        AppButton(
          'Kiểm tra',
          onPressed:
              selection == null ||
                  busy ||
                  error != null ||
                  pendingAnswer != null
              ? null
              : () => run(answer),
        )
      else ...[
        Semantics(
          liveRegion: true,
          child: Notice(
            verdict?.correct == true
                ? 'Chính xác!'
                : canRetry
                ? 'Chưa đúng. Hãy quan sát ký hiệu và thử lại.'
                : 'Chưa đúng sau 5 lần thử. Bạn có thể chuyển sang câu khác.',
          ),
        ),
        if (correctIndex >= 0) ...[
          const SizedBox(height: 8),
          BodyText(
            'Đáp án đúng: ${wordToVideo ? 'Video ${String.fromCharCode(65 + correctIndex)}' : q.options[correctIndex].content.label}',
          ),
          if (wordToVideo && (q.exhausted || verdict?.correct == false))
            video(
              q.options[correctIndex].content,
              'đáp án đúng',
              'answer-${q.options[correctIndex].optionId}',
            ),
        ],
        const SizedBox(height: 12),
        if (verdict?.correct == true)
          AppButton(
            queue.length == 1 ? 'Xem kết quả' : 'Câu tiếp theo',
            onPressed: busy || error != null ? null : () => run(advance),
          )
        else ...[
          if (canRetry) ...[
            AppButton(
              'Thử lại câu này',
              onPressed: busy || error != null ? null : retryQuestion,
            ),
            if (queue.length > 1)
              TextButton(
                onPressed: busy || error != null
                    ? null
                    : () => retryQuestion(atEnd: true),
                child: const Text('Xếp cuối lượt'),
              ),
          ],
          TextButton(
            onPressed: busy || error != null ? null : () => run(advance),
            child: const Text('Bỏ qua câu này'),
          ),
        ],
      ],
    ];
  }

  List<Widget> _sentenceStageView() {
    final unit = _sentenceUnits[_sentenceIndex];
    final ex = _sentenceExercise;
    final hasMore = _sentenceIndex + 1 < _sentenceUnits.length;
    final scheme = Theme.of(context).colorScheme;
    return [
      KeyedSubtree(
        key: const ValueKey('practice-sentence-stage'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 6,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                const SignVoiceBadge('Phần 2/2 · Ký hiệu trong câu'),
                Text(
                  'Câu ${_sentenceIndex + 1} / ${_sentenceUnits.length}',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Semantics(
              header: true,
              child: Heading(unit.title, size: 20),
            ),
            const SizedBox(height: 4),
            const BodyText('Xem video người ký thật và chọn nghĩa đúng của câu.'),
            const SizedBox(height: 12),
            if (_sentenceLoading)
              const Notice('Đang tải video câu hỏi…')
            else if (ex != null) ...[
              SentenceVideoPlayer(
                key: ValueKey('practice-sentence-video-${ex.exerciseId}'),
                videoUrl: ex.videoUrl,
                title: unit.title,
                pauseVideo: ModalRoute.isCurrentOf(context) == false,
              ),
              const SizedBox(height: 12),
              for (var i = 0; i < ex.options.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Semantics(
                    selected:
                        (_pendingSentenceAnswer?.choiceId ??
                            _sentenceChoiceId) ==
                        ex.options[i].id,
                    child: OutlinedButton(
                      key: ValueKey('practice-sentence-option-$i'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(double.infinity, 48),
                        alignment: Alignment.centerLeft,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        backgroundColor:
                            (_pendingSentenceAnswer?.choiceId ??
                                    _sentenceChoiceId) ==
                                ex.options[i].id
                            ? scheme.primaryContainer
                            : null,
                        foregroundColor:
                            (_pendingSentenceAnswer?.choiceId ??
                                    _sentenceChoiceId) ==
                                ex.options[i].id
                            ? scheme.onPrimaryContainer
                            : null,
                      ),
                      onPressed:
                          _sentenceVerdict != null ||
                              _sentenceSubmitting ||
                              _pendingSentenceAnswer != null
                          ? null
                          : () => setState(
                              () => _sentenceChoiceId = ex.options[i].id,
                            ),
                      child: Text(
                        '${String.fromCharCode(65 + i)}. ${ex.options[i].text}',
                      ),
                    ),
                  ),
                ),
              const SizedBox(height: 8),
              if (_sentenceVerdict == null)
                AppButton(
                  'Kiểm tra đáp án',
                  key: const ValueKey('practice-sentence-submit-btn'),
                  busy: _sentenceSubmitting,
                  onPressed:
                      (_sentenceChoiceId == null &&
                              _pendingSentenceAnswer == null) ||
                          _sentenceSubmitting
                      ? null
                      : _submitSentenceChoice,
                )
              else ...[
                Semantics(
                  liveRegion: true,
                  child: Notice(
                    '${_sentenceVerdict!.correct ? 'Chính xác!' : 'Chưa đúng.'}${_sentenceVerdict!.vietnameseMeaning != null ? ' Nghĩa: “${_sentenceVerdict!.vietnameseMeaning}”.' : ''}',
                    key: const ValueKey('practice-sentence-feedback'),
                  ),
                ),
                const SizedBox(height: 10),
                AppButton(
                  hasMore ? 'Câu tiếp theo' : 'Xem tổng kết',
                  key: const ValueKey('practice-sentence-next-btn'),
                  onPressed: _advanceSentence,
                ),
              ],
            ],
            if (_sentenceError case final err?) ...[
              const SizedBox(height: 10),
              Semantics(liveRegion: true, child: Notice(err)),
              if (_pendingSentenceAnswer != null && _sentenceErrorRetryable)
                TextButton(
                  key: const ValueKey('practice-sentence-retry-btn'),
                  onPressed: _sentenceSubmitting ? null : _submitSentenceChoice,
                  child: const Text('Thử lại'),
                )
              else if (_sentenceErrorRetryable || _sentenceErrorRestart)
                TextButton(
                  key: const ValueKey('practice-sentence-retry-btn'),
                  onPressed: _sentenceLoading
                      ? null
                      : () => unawaited(_loadSentenceExercise(_sentenceIndex)),
                  child: const Text('Thử lại'),
                ),
            ],
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: [
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => setState(() => _inSentenceStage = false),
                  child: const Text('Bỏ qua phần câu'),
                ),
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => pushAppRoute(
                    context,
                    topicSentencesRoute(widget.topicId),
                  ),
                  child: const Text('Mở danh sách câu'),
                ),
              ],
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> resultView(PracticeCompleteSummary value) {
    final promoted = value.updated
        .where((row) => row['promoted'] == true)
        .length;
    final needsReview = value.updated
        .where((row) => row['stage'] == 'REVIEW')
        .length;
    return [
      Semantics(
        header: true,
        child: const Heading('Kết quả luyện tập', size: 24),
      ),
      const SizedBox(height: 12),
      AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Heading(
              session?.cameraRequired == true
                  ? '${value.score} / ${value.total} từ đạt điều kiện trong phiên'
                  : '${value.score} / ${value.total} từ đúng ngay lần đầu',
              size: 20,
            ),
            const SizedBox(height: 8),
            BodyText(
              session?.cameraRequired == true
                  ? 'Một từ đạt điều kiện khi mọi quiz đúng lần đầu và camera bắt buộc đã đạt hoặc được miễn.'
                  : 'Từ đang học được ghi nhớ khi trả lời đúng ngay lần đầu.',
            ),
            if (promoted > 0) BodyText('$promoted từ chuyển sang Đã nhớ.'),
            if (needsReview > 0) BodyText('$needsReview từ vẫn Cần ôn.'),
            if (_sentenceAnswered > 0) ...[
              const SizedBox(height: 6),
              BodyText(
                'Ký hiệu trong câu: đúng $_sentenceCorrect/$_sentenceAnswered câu.',
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: 12),
      Semantics(
        liveRegion: true,
        child: const Notice('Đã lưu kết quả luyện tập.'),
      ),
      const SizedBox(height: 12),
      AppButton('Tiếp tục học', onPressed: () => Navigator.pop(context, true)),
      if (_sentenceTotalAvailable > 0)
        TextButton(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: () => pushAppRoute(
            context,
            topicSentencesRoute(widget.topicId),
          ),
          child: const Text('Luyện thêm câu'),
        ),
    ];
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AppPage(
      title: 'Luyện tập',
      contentMaxWidth: 650,
      onBack: () {
        if (!busy) Navigator.pop(context);
      },
      scroll: false,
      padding: EdgeInsets.zero,
      child: SingleChildScrollView(
        controller: scroll,
        padding: pageInsets(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_inSentenceStage && _sentenceUnits.isNotEmpty)
              ..._sentenceStageView()
            else if (summary != null)
              ...resultView(summary!)
            else if (question case final q?)
              ...questionView(q)
            else if (session != null && error == null && !busy) ...[
              const Notice(
                'Vẫn còn câu chưa giải đúng. Bạn có thể quay lại hoặc chủ động bỏ qua để hoàn tất.',
              ),
              AppButton(
                'Quay lại câu chưa giải',
                onPressed: () => run(refresh),
              ),
              TextButton(
                onPressed: () => run(() => complete(skipRemaining: true)),
                child: const Text('Bỏ qua câu còn lại và hoàn tất'),
              ),
            ],
            if (notice case final text?)
              Semantics(liveRegion: true, child: Notice(text)),
            if (busy)
              Semantics(
                liveRegion: true,
                child: const Notice('Đang đồng bộ luyện tập…'),
              ),
            if (error case final text?) ...[
              Semantics(liveRegion: true, child: Notice(text)),
              const SizedBox(height: 12),
              if (needsNew)
                AppButton(
                  'Tạo phiên mới',
                  onPressed: busy ? null : () => run(newSession),
                )
              else if (!forbidden && retryOperation != null)
                AppButton(
                  'Thử lại kết nối',
                  onPressed: busy || waiting
                      ? null
                      : () => run(retryOperation!),
                ),
            ],
          ],
        ),
      ),
    ),
  );
}
