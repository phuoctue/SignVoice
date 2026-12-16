import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/navigation.dart';
import 'learning_localizations.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/media/sign_video_prefetch.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'learning_widgets.dart';
import 'learning_copy.dart';

/// Video comprehension quiz. Camera recognition remains a separate feature.
class ReviewQuizScreen extends StatefulWidget {
  const ReviewQuizScreen({
    super.key,
    required this.quizId,
    this.todayReview = false,
    this.assignmentId,
  });
  final String quizId;
  final bool todayReview;
  final String? assignmentId;
  @override
  State<ReviewQuizScreen> createState() => _ReviewQuizScreenState();
}

class _ReviewQuizScreenState extends State<ReviewQuizScreen> {
  LearningRecord? quiz, advice;
  List<String> answers = [], saved = [];
  int index = 0;
  bool loading = true, busy = false, adviceBusy = false, submitFailed = false;
  String? error, adviceError;
  bool dailyLimit = false;
  ReviewQueue? todayQueueAfter;
  bool todayQueueLoading = false, todayQueueFailed = false;
  final prefetch = SignVideoPrefetch();
  final scroll = ScrollController();
  LearningService get service => context.read<LearningService>();
  String? get _assignmentId =>
      widget.assignmentId ??
      (quiz?['assignmentId'] is String ? quiz!['assignmentId'] as String : null);
  List<LearningRecord> get questions => (quiz?['questions'] as List? ?? [])
      .map((value) => LearningRecord.from(value as Map))
      .toList();
  bool get dirty => answers.join('|') != saved.join('|');
  bool get completed => quiz?['status'] == 'COMPLETED';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => load());
  }

  @override
  void dispose() {
    prefetch.dispose();
    scroll.dispose();
    super.dispose();
  }

  String message(Object exception, String fallback) {
    return learningError(context, exception, fallback: fallback);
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
      final restored = value['answers'] as List? ?? [];
      answers = List.generate(
        questions.length,
        (i) => i < restored.length ? '${restored[i]}' : '',
      );
      saved = [...answers];
      final unanswered = answers.indexOf('');
      index = unanswered < 0 ? 0 : unanswered;
      warm();
      if (widget.todayReview && completed) {
        unawaited(_refreshTodayQueueAfter());
      }
    } catch (e) {
      if (mounted) {
        error = message(e, context.l10n.learnUnableToLoadReviewPleaseTryAgain);
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  void warm() {
    final list = questions;
    prefetch.warm(
      index + 1 < list.length ? ['${list[index + 1]['videoUrl'] ?? ''}'] : [],
    );
  }

  Future<void> persist() async {
    if (!dirty) return;
    final snapshot = [...answers];
    await service.saveQuizAnswers(
      widget.quizId,
      snapshot,
      assignmentId: _assignmentId,
    );
    if (mounted) saved = snapshot;
  }

  void top() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) scroll.jumpTo(0);
  });

  Future<void> move(int next) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await persist();
      if (!mounted) return;
      setState(() => index = next);
      warm();
      top();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = message(
            e,
            context.l10n.learnUnableToSaveYourChoiceTheAnswer,
          ),
        );
        top();
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _refreshTodayQueueAfter() async {
    if (!widget.todayReview || !mounted) return;
    setState(() {
      todayQueueLoading = true;
      todayQueueFailed = false;
    });
    try {
      final queue = await service.reviewQueue();
      if (mounted) setState(() => todayQueueAfter = queue);
    } catch (_) {
      if (mounted) setState(() => todayQueueFailed = true);
    } finally {
      if (mounted) setState(() => todayQueueLoading = false);
    }
  }

  Future<void> submit() async {
    if (busy || completed) return;
    final missing = answers.indexOf('');
    if (missing >= 0) {
      setState(() {
        index = missing;
        error = context.l10n.learnChooseAnAnswerForQuestionP0Before(
          missing + 1,
        );
      });
      top();
      return;
    }
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(context.l10n.learnSubmitReview),
        content: Text(
          context.l10n.learnYouAnsweredP0P1QuestionsAfterSubmitting(
            answers.length,
            answers.length,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(context.l10n.learnWatchAgain),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(context.l10n.learnSubmit),
          ),
        ],
      ),
    );
    if (accepted != true || !mounted || busy || completed) return;
    setState(() {
      busy = true;
      error = null;
      submitFailed = false;
    });
    try {
      await persist();
      final result = await service.submitQuiz(
        widget.quizId,
        assignmentId: _assignmentId,
      );
      if (!mounted) return;
      setState(() => quiz = result);
      prefetch.warm([]);
      top();
      if (widget.todayReview && completed) {
        unawaited(_refreshTodayQueueAfter());
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          submitFailed = true;
          dailyLimit =
              widget.todayReview &&
              e is ApiException &&
              e.code == 'REVIEW_DAILY_LIMIT';
          error = message(
            e,
            context.l10n.learnUnableToSubmitYourChoicesAreKept,
          );
        });
        top();
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> leave() async {
    if (busy) return;
    final action = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(context.l10n.learnSaveChoicesBeforeLeaving),
        content: Text(context.l10n.learnSomeChoicesAreNotSavedSavedReviews),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(context.l10n.learnStay),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, 'discard'),
            child: Text(context.l10n.learnExitWithoutSaving),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, 'save'),
            child: Text(context.l10n.learnSaveExit),
          ),
        ],
      ),
    );
    if (action == null || !mounted) return;
    if (action == 'save') {
      setState(() => busy = true);
      try {
        await persist();
      } catch (e) {
        if (mounted) {
          setState(() {
            busy = false;
            error = message(
              e,
              context.l10n.learnUnableToSaveReviewPleaseTryAgain,
            );
          });
          top();
        }
        return;
      }
    }
    if (!mounted) return;
    setState(() {
      saved = [...answers];
      busy = false;
    });
    await WidgetsBinding.instance.endOfFrame;
    if (mounted) backOrHome(context);
  }

  Future<void> getAdvice() async {
    if (adviceBusy) return;
    setState(() {
      adviceBusy = true;
      adviceError = null;
    });
    try {
      final value = await service.quizAdvice(widget.quizId);
      if (mounted) setState(() => advice = value);
    } catch (e) {
      if (mounted) {
        setState(
          () => adviceError = message(
            e,
            context.l10n.learnUnableToGetAIFeedbackYourScore,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => adviceBusy = false);
    }
  }

  Widget option(LearningRecord value, int position) {
    final selected = answers[index] == value['value'];
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Semantics(
        button: true,
        selected: selected,
        child: Material(
          color: selected
              ? colors.primaryContainer
              : colors.surfaceContainerLow,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(
              color: selected ? colors.primary : colors.outlineVariant,
              width: selected ? 2 : 1,
            ),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: busy
                ? null
                : () => setState(() {
                    answers[index] = '${value['value']}';
                    error = null;
                  }),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  Text(
                    String.fromCharCode(65 + position),
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      color: selected
                          ? colors.onPrimaryContainer
                          : colors.onSurface,
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Text(
                      '${value['label']}',
                      style: TextStyle(
                        fontWeight: selected
                            ? FontWeight.w700
                            : FontWeight.w500,
                        color: selected
                            ? colors.onPrimaryContainer
                            : colors.onSurface,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Icon(
                    selected
                        ? Icons.check_circle
                        : Icons.radio_button_unchecked,
                    color: selected ? colors.primary : colors.onSurfaceVariant,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  String? cameraTopicId(LearningRecord item, int index) {
    LearningRecord? matchedQuestion;
    final entryId = item['entryId'];
    if (entryId != null) {
      for (final q in questions) {
        if (q['entryId'] == entryId) {
          matchedQuestion = q;
          break;
        }
      }
    }
    matchedQuestion ??= index < questions.length ? questions[index] : null;
    for (final candidate in [
      item['topicId'],
      matchedQuestion?['topicId'],
      quiz?['topicId'],
    ]) {
      if (candidate != null) {
        final value = '$candidate'.trim();
        if (value.isNotEmpty) return value;
      }
    }
    return null;
  }

  Widget _todayQueueStatusCard() {
    final queue = todayQueueAfter;
    final scheme = Theme.of(context).colorScheme;
    final capReached = queue?.remaining == 0;
    return Semantics(
      liveRegion: true,
      child: AppCard(
        key: const ValueKey('review-today-queue-status'),
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (todayQueueLoading && queue == null)
              BodyText(context.l10n.learnUpdatingTodaySReviewQueue)
            else if (queue != null) ...[
              Text(
                capReached
                    ? context.l10n.learnYouReachedTodaySGoalP0P1(
                        queue.reviewedToday ?? 0,
                        queue.dailyLimit ?? 0,
                      )
                    : queue.reviewedToday != null && queue.dailyLimit != null
                    ? context.l10n.learnTodaySProgressP0P1P2Attempts(
                        queue.reviewedToday!,
                        queue.dailyLimit!,
                        queue.remaining ?? 0,
                      )
                    : context
                          .l10n
                          .learnTodaySReviewQueueIsTemporarilyIncomplete,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: capReached ? scheme.error : scheme.onSurface,
                ),
              ),
              const SizedBox(height: 6),
              BodyText(
                queue.canStartSentenceSession
                    ? context.l10n.learnNextP0SentencesDueP1P2(
                        queue.sentenceBatchCount,
                        queue.totalDueSentences > queue.sentenceBatchCount
                            ? context.l10n.learnP0SentencesInTotal(
                                queue.totalDueSentences,
                              )
                            : '',
                        queue.canStartWordSession
                            ? context.l10n.learnAndP0Words(queue.wordItemCount)
                            : '',
                      )
                    : queue.canStartWordSession
                    ? context.l10n.learnP0WordsDueWithinTodaySGoal(
                        queue.wordItemCount,
                      )
                    : context.l10n.localeName == 'en'
                    ? context.l10n.learnTodaySReviewQueueIsTemporarilyIncomplete
                    : queue.message,
              ),
            ] else
              BodyText(context.l10n.learnResultsSavedReturnToTodaySReview),
            if (todayQueueFailed || queue?.degraded == true) ...[
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  onPressed: todayQueueLoading ? null : _refreshTodayQueueAfter,
                  child: Text(context.l10n.learnUpdateQueue),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget resultView() {
    final result = LearningRecord.from(quiz!['result'] as Map);
    final items = (result['items'] as List? ?? [])
        .map((v) => LearningRecord.from(v as Map))
        .toList();
    final correct = items.where((item) => item['score'] == 10).length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (context.l10n.localeName == 'en')
          Text(context.l10n.learnVietnameseContent),
        Heading(context.l10n.learnReviewResults, size: 24),
        if (widget.todayReview) ...[
          const SizedBox(height: 12),
          _todayQueueStatusCard(),
        ],
        const SizedBox(height: 12),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Heading(context.l10n.learnP010Points(result['score']), size: 28),
              const SizedBox(height: 8),
              BodyText(
                context.l10n.learnCorrectP0P1Questions(correct, items.length),
              ),
              const SizedBox(height: 8),
              BodyText(context.l10n.learnTheScoreAssessesRecallOfSignMeanings),
            ],
          ),
        ),
        const SizedBox(height: 20),
        Heading(context.l10n.learnReviewAnswers, size: 19),
        const SizedBox(height: 12),
        for (final (i, item) in items.indexed)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        item['score'] == 10
                            ? Icons.check_circle_outline
                            : Icons.info_outline,
                        color: item['score'] == 10
                            ? const Color(0xFF15803D)
                            : Theme.of(context).colorScheme.error,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Heading(
                          context.l10n.learnQuestionP0P1Variant2(
                            i + 1,
                            item['score'] == 10
                                ? context.l10n.learnCorrect2
                                : context.l10n.learnNotCorrectYet,
                          ),
                          size: 17,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  BodyText(
                    context.l10n.learnYouChoseVietnameseP0(
                      item['selectedAnswer'] ?? item['recognizedLabel'] ?? '',
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    context.l10n.learnAnswerVietnameseP0(
                      item['correctAnswer'] ?? item['word'],
                    ),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  if (context.l10n.localeName == 'en' ||
                      hasLearningDefinition('${item['definition'] ?? ''}')) ...[
                    const SizedBox(height: 8),
                    LearningMeaning(item),
                  ],
                  if ('${item['usageExample'] ?? ''}'.trim().isNotEmpty) ...[
                    const SizedBox(height: 8),
                    BodyText('${item['usageExample']}'),
                  ],
                  if (hasLearningDefinition('${item['definition'] ?? ''}') ||
                      '${item['usageExample'] ?? ''}'.trim().isNotEmpty)
                    AiDraftBadge(item['contentSource'] as String?),
                  if (item['cameraRequired'] == true ||
                      item['applied'] == false) ...[
                    const SizedBox(height: 8),
                    Container(
                      key: ValueKey('review-camera-note-${item['entryId']}'),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: Theme.of(context)
                            .colorScheme
                            .surfaceContainerLow,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: Theme.of(context).colorScheme.outlineVariant,
                        ),
                      ),
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            context.l10n.learnPractiseThisWordWithTheCameraTo,
                          ),
                          if (cameraTopicId(item, i) case final targetTopicId?)
                            TextButton.icon(
                              onPressed: () => pushAppRoute(
                                context,
                                '/learn/topic/$targetTopicId?study=1${_assignmentId != null ? '&assignmentId=$_assignmentId' : ''}',
                              ),
                              icon: const Icon(
                                Icons.videocam_outlined,
                                size: 18,
                              ),
                              label: Text(context.l10n.learnCameraPractice),
                            ),
                        ],
                      ),
                    ),
                  ],
                  if (i < questions.length)
                    ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      title: Text(context.l10n.learnReviewSign),
                      children: [
                        LearningWordContent(
                          {...questions[i], 'word': item['word']},
                          showMeaning: false,
                          hideQuizLabels: true,
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
        const SizedBox(height: 12),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Heading(context.l10n.learnFeedbackReviewSuggestions, size: 19),
              const SizedBox(height: 8),
              if (advice == null && !adviceBusy)
                BodyText(context.l10n.learnViewFeedbackAndAShortReviewPlan),
              if (adviceBusy) ...[
                const LinearProgressIndicator(),
                const SizedBox(height: 10),
                BodyText(context.l10n.learnAIIsWritingFeedbackScoresAndAnswers),
              ],
              if (advice != null) ...[
                Text(
                  advice!['source'] == 'lm-studio'
                      ? context.l10n.learnAIAssistantSuggestions
                      : context.l10n.learnBasicReviewSuggestions,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                SelectableText('${advice!['advice']}'),
              ],
              if (adviceError != null) ...[
                const SizedBox(height: 8),
                Notice(adviceError!),
              ],
              if (advice == null) ...[
                const SizedBox(height: 12),
                AppButton(
                  adviceBusy
                      ? context.l10n.learnWritingFeedback
                      : context.l10n.learnGetReviewSuggestions,
                  icon: Icons.auto_awesome,
                  busy: adviceBusy,
                  onPressed: adviceBusy ? null : getAdvice,
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final list = questions;
    final ready = !loading && quiz != null;
    final supported = quiz?['kind'] == 'VIDEO_CHOICE';
    final question = list.isEmpty
        ? null
        : list[index.clamp(0, list.length - 1)];
    final options = (question?['options'] as List? ?? [])
        .map((v) => LearningRecord.from(v as Map))
        .toList();
    return PopScope<Object?>(
      canPop: !dirty && !busy,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !busy && dirty) leave();
      },
      child: _QuizPage(
        title: context.l10n.learnReviewQuiz,
        onBack: busy
            ? null
            : () {
                if (dirty) {
                  leave();
                } else {
                  backOrHome(context);
                }
              },
        footer: ready
            ? (completed || !supported || question == null || dailyLimit
                  ? (widget.todayReview &&
                            completed &&
                            !dailyLimit &&
                            todayQueueAfter?.canStartSentenceSession == true
                        ? Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              AppButton(
                                context.l10n.learnContinueWithDueSentencesP0(
                                  todayQueueAfter!.sentenceBatchCount,
                                ),
                                key: const ValueKey(
                                  'review-continue-sentences-btn',
                                ),
                                icon: Icons.arrow_forward,
                                onPressed: () {
                                  if (Navigator.of(context).canPop()) {
                                    Navigator.pop(
                                      context,
                                      'continue_sentences',
                                    );
                                  } else {
                                    replaceAppRoute(context, '/learn');
                                  }
                                },
                              ),
                              const SizedBox(height: 8),
                              AppButton(
                                context.l10n.learnBackToTodaySReview,
                                outlined: true,
                                icon: Icons.arrow_back,
                                onPressed: () {
                                  if (Navigator.of(context).canPop()) {
                                    Navigator.pop(context);
                                  } else {
                                    replaceAppRoute(context, '/learn');
                                  }
                                },
                              ),
                            ],
                          )
                        : AppButton(
                            widget.todayReview
                                ? context.l10n.learnBackToTodaySReview
                                : context.l10n.learnBackToTopic,
                            icon: Icons.arrow_back,
                            onPressed: () {
                              if (Navigator.of(context).canPop()) {
                                Navigator.pop(context);
                              } else {
                                replaceAppRoute(
                                  context,
                                  widget.todayReview
                                      ? '/learn'
                                      : '/learn/topic/${quiz!['topicId']}?stage=REVIEW${_assignmentId != null ? '&assignmentId=$_assignmentId' : ''}',
                                );
                              }
                            },
                          ))
                  : Row(
                      children: [
                        IconButton(
                          tooltip: context.l10n.learnPreviousQuestion,
                          icon: const Icon(Icons.arrow_back),
                          onPressed: busy || index == 0
                              ? null
                              : () => move(index - 1),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: AppButton(
                            index == list.length - 1
                                ? context.l10n.learnSubmit
                                : context.l10n.learnNextQuestion,
                            busy: busy,
                            icon: index == list.length - 1
                                ? Icons.check
                                : Icons.arrow_forward,
                            onPressed: busy || answers[index].isEmpty
                                ? null
                                : () {
                                    if (index == list.length - 1) {
                                      submit();
                                    } else {
                                      move(index + 1);
                                    }
                                  },
                          ),
                        ),
                      ],
                    ))
            : null,
        child: SingleChildScrollView(
          controller: scroll,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (loading) const LinearProgressIndicator(),
              if (error != null) ...[
                Notice(error!),
                if (quiz == null)
                  TextButton(onPressed: load, child: Text(context.l10n.retry))
                else if (submitFailed && !dailyLimit)
                  TextButton(
                    onPressed: busy ? null : submit,
                    child: Text(context.l10n.retry),
                  ),
                const SizedBox(height: 12),
              ],
              if (ready && completed && quiz!['result'] is Map)
                resultView()
              else if (ready && !supported)
                Notice(
                  context
                      .l10n
                      .learnThisReviewUsesAnEarlierVersionReturnVariant2,
                )
              else if (ready && question == null)
                Notice(context.l10n.learnThisQuizHasNoQuestionsReturnTo)
              else if (ready && question != null) ...[
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: 16,
                  runSpacing: 6,
                  children: [
                    Heading(
                      context.l10n.learnQuestionP0P1(index + 1, list.length),
                      size: 21,
                    ),
                    Text(
                      context.l10n.learnSelectedP0P1(
                        answers.where((v) => v.isNotEmpty).length,
                        list.length,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                LinearProgressIndicator(value: (index + 1) / list.length),
                const SizedBox(height: 18),
                Heading(context.l10n.learnWhatDoesThisSignMean, size: 23),
                const SizedBox(height: 8),
                BodyText(context.l10n.learnWatchTheVideoOrImageSequenceThen),
                const SizedBox(height: 14),
                LearningWordContent(
                  {
                    ...question,
                    'word': context.l10n.learnSignForQuestionP0(index + 1),
                  },
                  key: ValueKey('quiz-media-${question['entryId']}'),
                  showMeaning: false,
                  hideQuizLabels: true,
                ),
                const SizedBox(height: 18),
                for (final (position, value) in options.indexed)
                  option(value, position),
                const SizedBox(height: 4),
                BodyText(
                  context.l10n.learnChoicesAreSavedWhenChangingQuestionsOr,
                ),
                const SizedBox(height: 8),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// The quiz handles back navigation itself so an unsaved choice is never lost
/// through the shared page's immediate programmatic pop.
class _QuizPage extends StatelessWidget {
  const _QuizPage({
    required this.title,
    required this.onBack,
    required this.child,
    this.footer,
  });
  final String title;
  final VoidCallback? onBack;
  final Widget child;
  final Widget? footer;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(title),
      leading: IconButton(
        tooltip: context.l10n.back,
        onPressed: onBack,
        icon: const Icon(Icons.chevron_left),
      ),
      bottom: PreferredSize(
        preferredSize: const Size.fromHeight(1),
        child: Divider(
          height: 1,
          color: Theme.of(context).colorScheme.outlineVariant,
        ),
      ),
    ),
    body: SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
        child: child,
      ),
    ),
    bottomNavigationBar: footer == null
        ? null
        : SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
              child: footer,
            ),
          ),
  );
}
