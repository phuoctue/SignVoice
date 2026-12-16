import '../../l10n/l10n.dart';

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
    this.assignmentId,
  });

  final String topicId;
  final int page;
  final LearningService service;
  final SentenceService? sentenceService;
  final String? storageKey;
  final void Function(PracticeCompleteSummary)? onCompleted;
  final PracticeSession? initialSession;
  final List<String>? mistakesEntryIds;
  final String? assignmentId;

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
            assignmentId: widget.assignmentId,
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
          if (!mounted) return;
          notice = context.l10n.learnTheSessionChangedReloadedTheServerS;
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
          ? context.l10n.learnYourTrialSessionExpiredSignInTo
          : api?.message ?? context.l10n.learnYourAccountChangedReopenTheLesson;
    } else if (api?.code == 'CAMERA_REQUIRED') {
      needsNew = false;
      error = context.l10n.learnReturnToTheLessonAndCompleteCamera;
    } else if (needsNew) {
      error = context.l10n.learnThePracticeSessionExpiredOrIsUnavailable;
    } else if (api?.code == 'PRACTICE_UNAVAILABLE') {
      error = context.l10n.learnFourDistinctVideosAndAnswersAreNeeded;
    } else if (api?.code == 'NOT_ENROLLED') {
      error = context.l10n.learnEnrolInThisTopicBeforePractising;
    } else if (api?.statusCode == 429) {
      error = context.l10n.learnYouAreActingALittleQuicklyWait;
      waiting = true;
      cooldown?.cancel();
      cooldown = Timer(const Duration(seconds: 2), () {
        if (mounted) setState(() => waiting = false);
      });
    } else {
      error = context.l10n.learnUnableToConnectToTheServerYour;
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
      assignmentId: widget.assignmentId,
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
      assignmentId: widget.assignmentId,
    );
    summary = value;
    widget.onCompleted?.call(value);
    await remember(null);
    if (widget.assignmentId == null) {
      await _maybeStartSentenceStage();
    }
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
      assignmentId: widget.assignmentId,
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
    Heading(
      context.l10n.learnCameraPracticeP0(q.prompt.label.toString()),
      size: 24,
    ),
    BodyText(context.l10n.learnYouCanRetryWithoutLimitTheQuiz),
    if (q.lastCorrect == false)
      Notice(context.l10n.learnThePreviousAttemptDidNotPassPerform),
    if (pendingCamera != null)
      AppButton(
        context.l10n.learnResendCameraResult,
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
              child: Text(context.l10n.learnReloadCameraPolicy),
            );
          }
          final policy = snapshot.data;
          if (policy == null) {
            return Notice(context.l10n.learnLoadingCameraPolicy);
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
        child: Text(context.l10n.learnSkipOptionalCamera),
      ),
  ];

  List<Widget> questionView(PracticeQuestion q) {
    if (q.locked) {
      return [Notice(context.l10n.learnAnswerTheQuizToUnlockCameraContent)];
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
          context.l10n.learnP0QuestionsStillNotAnsweredCorrectly(
            session!.remaining,
          ),
          size: 18,
        ),
      ),
      if (q.attempts > 0)
        BodyText(context.l10n.learnAttemptedP05Times(q.attempts)),
      const SizedBox(height: 8),
      LinearProgressIndicator(
        value: session!.questions.isEmpty
            ? 0
            : (session!.questions.length - session!.remaining) /
                  session!.questions.length,
      ),
      const SizedBox(height: 16),
      if (wordToVideo) ...[
        BodyText(context.l10n.learnChooseTheVideoForThisVietnameseWord),
        const SizedBox(height: 4),
        Heading(q.prompt.label!, size: 24),
      ] else ...[
        Heading(context.l10n.learnWhatDoesThisSignMean, size: 24),
        const SizedBox(height: 12),
        video(q.prompt, context.l10n.learnQuestion, 'prompt'),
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
          context.l10n.learnChoiceP0(String.fromCharCode(65 + selection!)),
          q.options[selection!].optionId,
        ),
      ],
      const SizedBox(height: 12),
      if (!checked)
        AppButton(
          context.l10n.learnCheck,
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
                ? context.l10n.learnCorrect
                : canRetry
                ? context.l10n.learnNotCorrectYetObserveTheSignAnd
                : context.l10n.learnNotCorrectAfter5AttemptsYouCan,
          ),
        ),
        if (correctIndex >= 0) ...[
          const SizedBox(height: 8),
          BodyText(
            context.l10n.learnCorrectAnswerVietnameseP0(
              wordToVideo
                  ? 'Video ${String.fromCharCode(65 + correctIndex)}'
                  : q.options[correctIndex].content.label.toString(),
            ),
          ),
          if (wordToVideo && (q.exhausted || verdict?.correct == false))
            video(
              q.options[correctIndex].content,
              context.l10n.learnCorrectAnswer,
              'answer-${q.options[correctIndex].optionId}',
            ),
        ],
        const SizedBox(height: 12),
        if (verdict?.correct == true)
          AppButton(
            queue.length == 1
                ? context.l10n.learnViewResults
                : context.l10n.learnNextSentence,
            onPressed: busy || error != null ? null : () => run(advance),
          )
        else ...[
          if (canRetry) ...[
            AppButton(
              context.l10n.learnRetryThisQuestion,
              onPressed: busy || error != null ? null : retryQuestion,
            ),
            if (queue.length > 1)
              TextButton(
                onPressed: busy || error != null
                    ? null
                    : () => retryQuestion(atEnd: true),
                child: Text(context.l10n.learnMoveToEnd),
              ),
          ],
          TextButton(
            onPressed: busy || error != null ? null : () => run(advance),
            child: Text(context.l10n.learnSkipThisQuestion),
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
                SignVoiceBadge(context.l10n.learnPart22SignsInSentences),
                Text(
                  context.l10n.learnQuestionP0P1(
                    _sentenceIndex + 1,
                    _sentenceUnits.length,
                  ),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Semantics(header: true, child: Heading(unit.title, size: 20)),
            const SizedBox(height: 4),
            BodyText(context.l10n.learnWatchARealSignerAndChooseThe),
            const SizedBox(height: 12),
            if (_sentenceLoading)
              Notice(context.l10n.learnLoadingQuestionVideo)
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
                  context.l10n.learnCheckAnswer,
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
                    context.l10n.learnP0P1(
                      _sentenceVerdict!.correct
                          ? context.l10n.learnCorrect
                          : context.l10n.learnNotCorrectYet3,
                      _sentenceVerdict!.vietnameseMeaning != null
                          ? context.l10n.learnVietnameseMeaningP0(
                              _sentenceVerdict!.vietnameseMeaning!,
                            )
                          : '',
                    ),
                    key: const ValueKey('practice-sentence-feedback'),
                  ),
                ),
                const SizedBox(height: 10),
                AppButton(
                  hasMore
                      ? context.l10n.learnNextSentence
                      : context.l10n.learnViewSummary,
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
                  child: Text(context.l10n.retry),
                )
              else if (_sentenceErrorRetryable || _sentenceErrorRestart)
                TextButton(
                  key: const ValueKey('practice-sentence-retry-btn'),
                  onPressed: _sentenceLoading
                      ? null
                      : () => unawaited(_loadSentenceExercise(_sentenceIndex)),
                  child: Text(context.l10n.retry),
                ),
            ],
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: [
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => setState(() => _inSentenceStage = false),
                  child: Text(context.l10n.learnSkipSentences),
                ),
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => pushAppRoute(
                    context,
                    topicSentencesRoute(widget.topicId),
                  ),
                  child: Text(context.l10n.learnOpenSentenceList),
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
        child: Heading(context.l10n.learnPracticeResults, size: 24),
      ),
      const SizedBox(height: 12),
      AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Heading(
              session?.cameraRequired == true
                  ? context.l10n.learnP0P1WordsQualifiedInThisSession(
                      value.score,
                      value.total,
                    )
                  : context.l10n.learnP0P1WordsCorrectOnFirstAttempt(
                      value.score,
                      value.total,
                    ),
              size: 20,
            ),
            const SizedBox(height: 8),
            BodyText(
              session?.cameraRequired == true
                  ? context.l10n.learnAWordQualifiesWhenAllQuizzesAre
                  : context
                        .l10n
                        .learnLearningWordsBecomeRememberedWhenAnsweredCorrectly,
            ),
            if (promoted > 0)
              BodyText(context.l10n.learnP0WordsMovedToRemembered(promoted)),
            if (needsReview > 0)
              BodyText(context.l10n.learnP0WordsStillNeedReview(needsReview)),
            if (_sentenceAnswered > 0) ...[
              const SizedBox(height: 6),
              BodyText(
                context.l10n.learnSignsInSentencesP0P1Correct(
                  _sentenceCorrect,
                  _sentenceAnswered,
                ),
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: 12),
      Semantics(
        liveRegion: true,
        child: Notice(context.l10n.learnPracticeResultsSaved),
      ),
      const SizedBox(height: 12),
      AppButton(
        context.l10n.learnContinueLearning,
        onPressed: () => Navigator.pop(context, true),
      ),
      if (_sentenceTotalAvailable > 0)
        TextButton(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: () =>
              pushAppRoute(context, topicSentencesRoute(widget.topicId)),
          child: Text(context.l10n.learnPractiseMoreSentences),
        ),
    ];
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AppPage(
      title: context.l10n.learnPractice,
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
              Notice(
                context.l10n.learnSomeQuestionsAreStillNotAnsweredCorrectly,
              ),
              AppButton(
                context.l10n.learnReturnToUnansweredQuestions,
                onPressed: () => run(refresh),
              ),
              TextButton(
                onPressed: () => run(() => complete(skipRemaining: true)),
                child: Text(context.l10n.learnSkipRemainingQuestionsAndFinish),
              ),
            ],
            if (notice case final text?)
              Semantics(liveRegion: true, child: Notice(text)),
            if (busy)
              Semantics(
                liveRegion: true,
                child: Notice(context.l10n.learnSyncingPractice),
              ),
            if (error case final text?) ...[
              Semantics(liveRegion: true, child: Notice(text)),
              const SizedBox(height: 12),
              if (needsNew)
                AppButton(
                  context.l10n.learnCreateNewSession,
                  onPressed: busy ? null : () => run(newSession),
                )
              else if (!forbidden && retryOperation != null)
                AppButton(
                  context.l10n.learnRetryConnection,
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
