import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/navigation.dart';
import 'learning_localizations.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/media/sign_video_prefetch.dart';
import '../../services/media/managed_media.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'learning_widgets.dart';
import 'learning_copy.dart';
import 'quiz_practice_sheet.dart';

class ReviewQuizScreen extends StatefulWidget {
  const ReviewQuizScreen({
    super.key,
    required this.quizId,
    this.mirrorFactory = createQuizMirror,
    this.todayReview = false,
    this.assignmentId,
  });
  final String quizId;
  final bool todayReview;
  final QuizMirror Function() mirrorFactory;
  final String? assignmentId;
  @override
  State<ReviewQuizScreen> createState() => _ReviewQuizScreenState();
}

class _ReviewQuizScreenState extends State<ReviewQuizScreen> {
  LearningRecord? quiz, advice;
  List<String> answers = [], saved = [];
  final input = TextEditingController(),
      focus = FocusNode(),
      scroll = ScrollController();
  final form = GlobalKey<FormState>(),
      field = GlobalKey(),
      feedback = GlobalKey();
  final prefetch = SignVideoPrefetch();
  int index = 0;
  String? pending, error, adviceError;
  bool loading = true,
      adviceBusy = false,
      leaving = false,
      submitFailed = false;
  bool showFrames = false, practiceOpen = false, exitConfirmed = false;
  bool dailyLimit = false;
  ReviewQueue? todayQueueAfter;
  bool todayQueueLoading = false, todayQueueFailed = false;
  LearningService get service => context.read<LearningService>();
  String? get _assignmentId =>
      widget.assignmentId ??
      (quiz?['assignmentId'] is String ? quiz!['assignmentId'] as String : null);
  bool get busy => pending != null;
  bool get dirty => !listEquals(answers, saved);
  bool get completed => quiz?['status'] == 'COMPLETED';
  bool get unfinished => quiz?['status'] == 'DRAFT';
  List<LearningRecord> get questions => (quiz?['questions'] as List? ?? [])
      .map((q) => LearningRecord.from(q as Map))
      .toList();
  LearningRecord? get question => questions.isEmpty
      ? null
      : questions[index.clamp(0, questions.length - 1)];
  LearningRecord? get response => question?['response'] is Map
      ? LearningRecord.from(question!['response'] as Map)
      : null;
  bool done(LearningRecord q) {
    final r = q['response'];
    return r is Map &&
        (r['match'] == 'EXACT' ||
            r['match'] == 'SKIPPED' ||
            r['assessment'] != null);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => load());
  }

  @override
  void dispose() {
    input.dispose();
    focus.dispose();
    scroll.dispose();
    prefetch.dispose();
    super.dispose();
  }

  String message(Object e, String fallback) {
    return learningError(context, e, fallback: fallback);
  }

  void apply(
    LearningRecord value, {
    bool keepDraft = false,
    bool warmMedia = true,
  }) {
    final local = [...answers];
    quiz = value;
    final restored = value['answers'] as List? ?? [];
    saved = List.generate(
      questions.length,
      (i) => i < restored.length ? '${restored[i]}' : '',
    );
    answers = keepDraft && local.length == saved.length ? local : [...saved];
    syncInput();
    primeImagePreviews(questions);
    if (warmMedia) warm();
  }

  void syncInput() {
    final value = index < answers.length ? answers[index] : '';
    if (input.text != value) {
      input.value = TextEditingValue(
        text: value,
        selection: TextSelection.collapsed(offset: value.length),
      );
    }
  }

  void warm() {
    final list = questions;
    prefetch.warm(
      completed
          ? []
          : [
              if (index < list.length) '${list[index]['videoUrl'] ?? ''}',
              if (index + 1 < list.length)
                '${list[index + 1]['videoUrl'] ?? ''}',
            ],
    );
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
      apply(value, warmMedia: false);
      final first = questions.indexWhere((q) => !done(q));
      index = first < 0 ? 0 : first;
      syncInput();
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

  void reveal(GlobalKey target) =>
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final context = target.currentContext;
        if (mounted && context != null) {
          Scrollable.ensureVisible(
            context,
            duration: MediaQuery.disableAnimationsOf(context)
                ? Duration.zero
                : const Duration(milliseconds: 180),
            alignment: .15,
          );
        }
      });
  void top() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) scroll.jumpTo(0);
  });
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

  Future<void> hint() async {
    if (busy || question == null || response != null) return;
    setState(() {
      pending = 'hint';
      error = null;
    });
    try {
      final value = await service.quizHint(
        widget.quizId,
        '${question!['entryId']}',
        assignmentId: _assignmentId,
      );
      if (mounted) setState(() => apply(value, keepDraft: true));
    } catch (e) {
      if (mounted) {
        setState(
          () => error = message(e, context.l10n.learnUnableToGetAHintYouCan),
        );
      }
    } finally {
      if (mounted) {
        setState(() => pending = null);
        reveal(field);
      }
    }
  }

  Future<void> check({bool skip = false}) async {
    if (busy || question == null || response != null) return;
    if (!skip && form.currentState?.validate() != true) {
      focus.requestFocus();
      reveal(field);
      return;
    }
    focus.unfocus();
    setState(() {
      pending = 'check';
      error = null;
    });
    try {
      final value = await service.checkQuizAnswer(
        widget.quizId,
        '${question!['entryId']}',
        input.text,
        skip: skip,
        assignmentId: _assignmentId,
      );
      if (mounted) setState(() => apply(value));
    } catch (e) {
      if (mounted) {
        setState(
          () => error = message(
            e,
            context.l10n.learnUnableToCheckYourAnswerIsKept,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => pending = null);
        reveal(response == null ? field : feedback);
      }
    }
  }

  Future<void> assess(String value) async {
    if (busy || response == null) return;
    setState(() {
      pending = 'assessment:$value';
      error = null;
    });
    try {
      final updated = await service.assessQuizAnswer(
        widget.quizId,
        '${question!['entryId']}',
        value,
        assignmentId: _assignmentId,
      );
      if (mounted) setState(() => apply(updated));
    } catch (e) {
      if (mounted) {
        setState(
          () => error = message(
            e,
            context.l10n.learnUnableToSaveYourSelfAssessmentPlease,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => pending = null);
    }
  }

  Future<void> move(int next) async {
    if (busy) return;
    focus.unfocus();
    setState(() {
      pending = 'save';
      error = null;
    });
    try {
      await persist();
      if (mounted) {
        setState(() {
          index = next;
          showFrames = false;
          syncInput();
          warm();
        });
      }
      top();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = message(
            e,
            context.l10n.learnUnableToSaveYourCurrentInputIs,
          ),
        );
        reveal(field);
      }
    } finally {
      if (mounted) setState(() => pending = null);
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
    final missing = questions.indexWhere((q) => !done(q));
    if (missing >= 0) {
      await move(missing);
      return;
    }
    setState(() {
      pending = 'submit';
      error = null;
      submitFailed = false;
    });
    try {
      await persist();
      final value = await service.submitQuiz(
        widget.quizId,
        assignmentId: _assignmentId,
      );
      if (mounted) setState(() => apply(value));
      prefetch.warm([]);
      top();
      if (widget.todayReview && mounted && completed) {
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
            context.l10n.learnUnableToFinishCheckedWordResultsAre,
          );
        });
        top();
      }
    } finally {
      if (mounted) setState(() => pending = null);
    }
  }

  Future<void> restartAfterLibraryUpdate() async {
    if (busy) return;
    if (widget.todayReview) {
      await returnToday();
      return;
    }
    setState(() {
      pending = 'restart';
      error = null;
    });
    try {
      final fresh = quiz?['collectionId'] != null
          ? await service.startCollectionQuiz('${quiz!['collectionId']}')
          : await service.startQuiz(
              '${quiz!['topicId']}',
              assignmentId: _assignmentId,
            );
      if (!mounted) return;
      setState(() => exitConfirmed = true);
      await WidgetsBinding.instance.endOfFrame;
      if (mounted) {
        final suffix = _assignmentId != null ? '?assignmentId=$_assignmentId' : '';
        replaceAppRoute(context, '/learn/quiz/${fresh['_id']}$suffix');
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => error = message(e, context.l10n.learnUnableToStartANewReview),
        );
      }
    } finally {
      if (mounted) setState(() => pending = null);
    }
  }

  Future<void> leave() async {
    if (await prepareExit() && mounted) backOrHome(context);
  }

  Future<void> returnToday([String? nextAction]) async {
    setState(() => exitConfirmed = true);
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted) return;
    if (Navigator.of(context).canPop()) {
      Navigator.pop(context, nextAction);
    } else {
      replaceAppRoute(context, '/learn');
    }
  }

  Future<bool> prepareExit() async {
    if (busy || leaving) return false;
    focus.unfocus();
    if (exitConfirmed || !unfinished && !dirty) return true;
    leaving = true;
    final action = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text(context.l10n.learnLeaveReview),
        content: Text(
          unfinished
              ? context.l10n.learnYouHaveNotFinishedThisReviewChecked
              : context.l10n.learnYourCurrentInputHasNotBeenSaved,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(context.l10n.learnContinueReview),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, 'save'),
            child: Text(context.l10n.learnSaveExit),
          ),
        ],
      ),
    );
    leaving = false;
    if (!mounted || action == null) return false;
    if (action == 'save') {
      setState(() {
        pending = 'save';
        error = null;
      });
      try {
        await persist();
      } catch (e) {
        if (mounted) {
          setState(() {
            pending = null;
            error = message(
              e,
              context.l10n.learnUnableToSaveReviewPleaseTryAgain,
            );
          });
          reveal(field);
        }
        return false;
      }
    }
    if (!mounted) return false;
    setState(() {
      saved = [...answers];
      pending = null;
      exitConfirmed = true;
    });
    await WidgetsBinding.instance.endOfFrame;
    return mounted;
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
            context.l10n.learnUnableToGetAISuggestionsReviewResults,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => adviceBusy = false);
    }
  }

  Future<void> practice(LearningRecord q, String word) async {
    if (practiceOpen) return;
    focus.unfocus();
    setState(() => practiceOpen = true);
    try {
      await showAdaptivePanel<void>(
        context: context,
        builder: (_) => QuizPracticeSheet(
          word: {...q, 'word': word},
          mirrorFactory: widget.mirrorFactory,
        ),
      );
    } finally {
      if (mounted) setState(() => practiceOpen = false);
    }
  }

  Widget feedbackCard(LearningRecord r) {
    final colors = Theme.of(context).colorScheme;
    final exact = r['match'] == 'EXACT', skipped = r['match'] == 'SKIPPED';
    final independent = exact && r['usedHint'] != true;
    final label = independent
        ? context.l10n.learnYouRecalledItYourself
        : exact
        ? context.l10n.learnYouFoundTheMeaning
        : skipped
        ? context.l10n.learnLetSRelearnThisWord
        : context.l10n.learnLetSCompare;
    return Semantics(
      container: true,
      liveRegion: true,
      child: AppCard(
        key: feedback,
        color: colors.primaryContainer,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                ExcludeSemantics(
                  child: Icon(
                    independent
                        ? Icons.check_circle_outline
                        : Icons.menu_book_outlined,
                    color: colors.onPrimaryContainer,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    label,
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w700,
                      color: colors.onPrimaryContainer,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if ('${r['answer']}'.isNotEmpty)
              Text(
                context.l10n.learnYouEnteredP0(r['answer']),
                style: TextStyle(color: colors.onPrimaryContainer),
              ),
            const SizedBox(height: 8),
            Text(
              '${r['correctAnswer']}',
              style: TextStyle(
                fontSize: 24,
                fontWeight: FontWeight.w700,
                color: colors.onPrimaryContainer,
              ),
            ),
            if (context.l10n.localeName == 'en' ||
                hasLearningDefinition('${r['definition'] ?? ''}')) ...[
              const SizedBox(height: 8),
              LearningMeaning(r),
            ],
            if ('${r['usageExample'] ?? ''}'.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                context.l10n.learnExampleVietnameseP0(r['usageExample']),
                style: TextStyle(color: colors.onPrimaryContainer),
              ),
            ],
            if (hasLearningDefinition('${r['definition'] ?? ''}') ||
                '${r['usageExample'] ?? ''}'.trim().isNotEmpty)
              AiDraftBadge(r['contentSource'] as String?),
            const SizedBox(height: 12),
            Text(
              independent
                  ? context.l10n.learnYourAnswerMatchesTheWordOrA
                  : r['usedHint'] == true && exact
                  ? context.l10n.learnYouUsedAHintThisWordWill
                  : r['match'] == 'CLOSE'
                  ? context.l10n.learnYourAnswerIsCloseCheckAccentsSpelling
                  : skipped
                  ? context.l10n.learnThatSOkayReviewTheSampleTry
                  : context.l10n.learnThisWordingIsNotInTheAnswer,
              style: TextStyle(color: colors.onPrimaryContainer),
            ),
            if (!exact && !skipped) ...[
              const SizedBox(height: 16),
              Text(
                context.l10n.learnHowDoesYourAnswerCompare,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: colors.onPrimaryContainer,
                ),
              ),
              const SizedBox(height: 8),
              AppButton(
                context.l10n.learnIExpressedTheSameMeaning,
                fill: true,
                busy: pending == 'assessment:SAME_MEANING',
                color: colors.onPrimaryContainer,
                outlined: r['assessment'] != 'SAME_MEANING',
                icon: r['assessment'] == 'SAME_MEANING'
                    ? Icons.check
                    : Icons.compare_arrows,
                onPressed: busy ? null : () => assess('SAME_MEANING'),
              ),
              const SizedBox(height: 8),
              AppButton(
                context.l10n.learnINeedMoreReview,
                fill: true,
                busy: pending == 'assessment:REVIEW',
                color: colors.onPrimaryContainer,
                outlined: r['assessment'] != 'REVIEW',
                icon: r['assessment'] == 'REVIEW' ? Icons.check : Icons.refresh,
                onPressed: busy ? null : () => assess('REVIEW'),
              ),
              const SizedBox(height: 8),
              Text(
                context.l10n.learnThisIsASelfAssessmentTheWord,
                style: TextStyle(color: colors.onPrimaryContainer),
              ),
            ],
            const SizedBox(height: 12),
            TextButton.icon(
              style: TextButton.styleFrom(
                foregroundColor: colors.onPrimaryContainer,
                minimumSize: const Size(48, 48),
              ),
              onPressed: busy
                  ? null
                  : () => practice(question!, '${r['correctAnswer']}'),
              icon: const Icon(Icons.videocam_outlined),
              label: Text(context.l10n.learnPractiseWithTheSample),
            ),
          ],
        ),
      ),
    );
  }

  Widget adviceCard() => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (context.l10n.localeName == 'en')
          Text(context.l10n.learnVietnameseContent),
        Heading(context.l10n.learnFiveMinuteReviewSuggestions, size: 19),
        const SizedBox(height: 8),
        if (advice == null && !adviceBusy)
          BodyText(context.l10n.learnGetAShortPlanFocusedOnWords),
        if (adviceBusy) ...[
          const LinearProgressIndicator(),
          const SizedBox(height: 8),
          BodyText(context.l10n.learnPreparingSuggestionsYouCanViewYourResults),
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
            context.l10n.learnGetReviewSuggestions,
            busy: adviceBusy,
            icon: Icons.auto_awesome_outlined,
            onPressed: adviceBusy ? null : getAdvice,
          ),
        ],
      ],
    ),
  );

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

  Widget results() {
    final result = LearningRecord.from(quiz!['result'] as Map);
    final items = (result['items'] as List? ?? [])
        .map((r) => LearningRecord.from(r as Map))
        .toList();
    final summary = result['summary'] as Map?;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Heading(context.l10n.learnYouFinishedThisReview, size: 24),
        const SizedBox(height: 8),
        BodyText(context.l10n.learnRecallResultsSavedYouCanReviewEach),
        if (widget.todayReview) ...[
          const SizedBox(height: 12),
          _todayQueueStatusCard(),
        ],
        const SizedBox(height: 16),
        if (summary != null)
          AppCard(
            child: Wrap(
              spacing: 24,
              runSpacing: 16,
              children: [
                for (final (key, label) in [
                  ('independent', context.l10n.learnIndependentRecall),
                  ('assisted', context.l10n.learnWithSupport),
                  ('review', context.l10n.learnNeedsMoreReview),
                ])
                  SizedBox(
                    width: 96,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Heading('${summary[key] ?? 0}', size: 28),
                        Text(label),
                      ],
                    ),
                  ),
              ],
            ),
          )
        else
          AppCard(
            child: Text(
              context.l10n.learnSavedResultP010Points(result['score']),
            ),
          ),
        const SizedBox(height: 12),
        BodyText(context.l10n.learnWordsUsingHintsOrSelfAssessmentStay),
        const SizedBox(height: 20),
        adviceCard(),
        const SizedBox(height: 24),
        Heading(context.l10n.learnWordsJustReviewed, size: 20),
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
                      ExcludeSemantics(
                        child: Icon(
                          item['score'] == 10
                              ? Icons.check_circle_outline
                              : Icons.history,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(child: Heading('${item['word']}', size: 19)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  BodyText(
                    item['score'] == 10
                        ? context.l10n.learnRecalledCorrectly
                        : item['selfAssessment'] == 'SAME_MEANING'
                        ? context
                              .l10n
                              .learnYouConfirmedTheSameMeaningReviewAgain
                        : item['matchStatus'] == 'EXACT'
                        ? context.l10n.learnRecalledWithAHintReviewAgain
                        : context.l10n.learnNeedsMoreReview,
                  ),
                  const SizedBox(height: 6),
                  BodyText(
                    context.l10n.learnYouEnteredP0(
                      '${item['selectedAnswer'] ?? item['recognizedLabel'] ?? ''}'
                              .isEmpty
                          ? context.l10n.learnNotYetRecalled
                          : item['selectedAnswer'] ?? item['recognizedLabel'],
                    ),
                  ),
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
                      title: Text(context.l10n.learnViewSampleAndMeaning),
                      children: [
                        LearningWordContent(
                          {...questions[i], ...item},
                          quizControls: true,
                          pauseVideo: practiceOpen,
                        ),
                        TextButton.icon(
                          onPressed: () =>
                              practice(questions[i], '${item['word']}'),
                          icon: const Icon(Icons.videocam_outlined),
                          label: Text(context.l10n.learnSelfPractice),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget questionView(bool keyboard) {
    final q = question!, r = response;
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 16,
          runSpacing: 8,
          children: [
            Heading(
              context.l10n.learnWordP0P1(index + 1, questions.length),
              size: 20,
            ),
            Text(
              context.l10n.learnCheckedP0P1(
                questions.where(done).length,
                questions.length,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        LinearProgressIndicator(
          value: questions.where(done).length / questions.length,
        ),
        const SizedBox(height: 16),
        Heading(context.l10n.learnWhatDoesThisSignMean, size: 22),
        const SizedBox(height: 8),
        if (!keyboard)
          BodyText(context.l10n.learnWatchTheSampleTryToRecallThen),
        const SizedBox(height: 12),
        LayoutBuilder(
          builder: (context, box) {
            final wide =
                box.maxWidth >= 880 &&
                MediaQuery.textScalerOf(context).scale(1) < 1.5;
            final media = Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 560),
                    child: LearningWordContent(
                      {
                        ...q,
                        'word':
                            r?['correctAnswer'] ??
                            context.l10n.learnSignUnderReview,
                      },
                      key: ValueKey('recall-media-${q['entryId']}'),
                      showMeaning: false,
                      hideQuizLabels: true,
                      quizControls: true,
                      previewHeight: keyboard ? 128 : 208,
                      showFrames: !keyboard && showFrames,
                      pauseVideo: keyboard || practiceOpen,
                    ),
                  ),
                ),
                if (!keyboard && (q['imageUrls'] as List? ?? []).length > 1)
                  Semantics(
                    expanded: showFrames,
                    child: TextButton.icon(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: () => setState(() => showFrames = !showFrames),
                      icon: Icon(
                        showFrames
                            ? Icons.expand_less
                            : Icons.photo_library_outlined,
                      ),
                      label: Text(
                        showFrames
                            ? context.l10n.learnHideImageSequence
                            : context.l10n.learnViewStepsAsImages,
                      ),
                    ),
                  ),
              ],
            );
            final answer = r != null
                ? feedbackCard(r)
                : Form(
                    key: form,
                    child: Column(
                      key: field,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (q['hint'] != null) ...[
                          AppCard(
                            color: colors.secondaryContainer,
                            child: Text(
                              '${q['hint']}',
                              style: TextStyle(
                                color: colors.onSecondaryContainer,
                              ),
                            ),
                          ),
                          const SizedBox(height: 12),
                        ],
                        TextFormField(
                          key: const ValueKey('quiz-recall-answer'),
                          controller: input,
                          focusNode: focus,
                          textInputAction: TextInputAction.done,
                          maxLength: 200,
                          minLines: 1,
                          maxLines: 3,
                          readOnly:
                              pending == 'check' ||
                              pending == 'submit' ||
                              pending == 'save',
                          autocorrect: false,
                          enableSuggestions: false,
                          decoration: InputDecoration(
                            labelText:
                                context.l10n.learnMeaningYouRecallVietnamese,
                            hintText:
                                context.l10n.learnEnterAVietnameseWordOrPhrase,
                            counterText: '',
                          ),
                          onChanged: (value) => setState(() {
                            answers[index] = value;
                            error = null;
                          }),
                          validator: (value) =>
                              value == null || value.trim().isEmpty
                              ? context
                                    .l10n
                                    .learnEnterTheMeaningYouRecallOrChoose
                              : null,
                          onFieldSubmitted: (_) => check(),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            TextButton.icon(
                              onPressed: busy || q['hint'] != null
                                  ? null
                                  : hint,
                              style: TextButton.styleFrom(
                                minimumSize: const Size(48, 48),
                              ),
                              icon: const Icon(Icons.lightbulb_outline),
                              label: Text(
                                pending == 'hint'
                                    ? context.l10n.learnGettingHint
                                    : q['hint'] != null
                                    ? context.l10n.learnHintUsed
                                    : context.l10n.learnHint,
                              ),
                            ),
                            TextButton(
                              onPressed: busy ? null : () => check(skip: true),
                              style: TextButton.styleFrom(
                                minimumSize: const Size(48, 48),
                              ),
                              child: Text(context.l10n.learnNotYetRecalled),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
            if (wide) {
              return Row(
                key: const ValueKey('recall-desktop-columns'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: media),
                  const SizedBox(width: 24),
                  Expanded(child: answer),
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [media, const SizedBox(height: 16), answer],
            );
          },
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          Semantics(liveRegion: true, child: Notice(error!)),
          if (submitFailed && !dailyLimit)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                onPressed: busy ? null : submit,
                child: Text(context.l10n.retry),
              ),
            ),
        ],
        const SizedBox(height: 20),
      ],
    );
  }

  Widget? footer() {
    if (loading || quiz == null) return null;
    if (widget.todayReview && (dailyLimit || completed)) {
      final canContinueSentences =
          completed &&
          !dailyLimit &&
          todayQueueAfter?.canStartSentenceSession == true;
      if (canContinueSentences) {
        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppButton(
              context.l10n.learnContinueWithDueSentencesP0(
                todayQueueAfter!.sentenceBatchCount,
              ),
              key: const ValueKey('review-continue-sentences-btn'),
              icon: Icons.arrow_forward,
              onPressed: busy ? null : () => returnToday('continue_sentences'),
            ),
            const SizedBox(height: 8),
            AppButton(
              context.l10n.learnBackToTodaySReview,
              outlined: true,
              onPressed: busy ? null : () => returnToday(),
            ),
          ],
        );
      }
      return AppButton(
        context.l10n.learnBackToTodaySReview,
        onPressed: busy ? null : () => returnToday(),
      );
    }
    if (quiz!['libraryChanged'] == true && quiz!['status'] == 'ABANDONED') {
      return AppButton(
        context.l10n.learnStartANewReview,
        busy: busy,
        onPressed: busy ? null : restartAfterLibraryUpdate,
      );
    }
    if (completed || quiz!['kind'] != 'VIDEO_RECALL' || question == null) {
      return AppButton(
        quiz?['collectionId'] != null
            ? context.l10n.learnBackToCollection
            : context.l10n.learnBackToTopic,
        icon: Icons.arrow_back,
        onPressed: () {
          if (Navigator.of(context).canPop()) {
            Navigator.pop(context);
            return;
          }
          replaceAppRoute(
            context,
            quiz?['collectionId'] != null
                ? '/collections/${quiz!['collectionId']}'
                : '/learn/topic/${quiz!['topicId']}?stage=REVIEW${_assignmentId != null ? '&assignmentId=$_assignmentId' : ''}',
          );
        },
      );
    }
    final checked = response != null, ready = done(question!);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (checked && !ready) ...[
          Text(context.l10n.learnChooseASelfAssessmentInTheResult),
          const SizedBox(height: 8),
        ],
        Row(
          children: [
            IconButton(
              tooltip: context.l10n.learnPreviousWord,
              onPressed: busy || index == 0 ? null : () => move(index - 1),
              icon: const Icon(Icons.arrow_back),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: AppButton(
                pending == 'check'
                    ? context.l10n.learnChecking
                    : pending == 'submit'
                    ? context.l10n.learnSavingResult
                    : pending == 'save'
                    ? context.l10n.learnSavingReview
                    : !checked
                    ? context.l10n.learnCheckMeaning
                    : index == questions.length - 1
                    ? context.l10n.learnFinishReview
                    : context.l10n.learnNextWordVariant2,
                busy: const ['check', 'submit', 'save'].contains(pending),
                icon: !checked
                    ? Icons.check
                    : index == questions.length - 1
                    ? Icons.done_all
                    : Icons.arrow_forward,
                onPressed: busy || checked && !ready
                    ? null
                    : () {
                        if (!checked) {
                          check();
                        } else if (index == questions.length - 1) {
                          submit();
                        } else {
                          move(index + 1);
                        }
                      },
              ),
            ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    final colors = Theme.of(context).colorScheme;
    final action = footer();
    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (loading) const LinearProgressIndicator(),
        if (quiz == null && error != null) ...[
          Notice(error!),
          TextButton(onPressed: load, child: Text(context.l10n.retry)),
        ],
        if (!loading && quiz != null)
          if (completed && quiz!['result'] is Map)
            results()
          else if (quiz!['libraryChanged'] == true &&
              quiz!['status'] == 'ABANDONED')
            Notice(context.l10n.learnTheSignLibraryWasUpdatedStartA)
          else if (quiz!['kind'] != 'VIDEO_RECALL')
            Notice(context.l10n.learnThisReviewUsesAnEarlierVersionReturn)
          else if (question == null)
            Notice(context.l10n.learnNoWordsToReviewReturnToThe)
          else
            questionView(keyboard),
      ],
    );
    return PopScope<Object?>(
      canPop: !busy && (exitConfirmed || !unfinished && !dirty),
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !busy && (unfinished || dirty)) leave();
      },
      child: AppPage(
        title: context.l10n.learnReviewSigns,
        contentMaxWidth: 1000,
        scroll: false,
        padding: EdgeInsets.zero,
        onBack: leave,
        backEnabled: !busy,
        child: SafeArea(
          top: false,
          child: LayoutBuilder(
            builder: (context, constraints) {
              final textScale = MediaQuery.textScalerOf(context).scale(16) / 16;
              final inlineAction =
                  constraints.maxHeight < 240 * textScale ||
                  (constraints.maxWidth < 600 && textScale >= 1.6);
              final gutter = constraints.maxWidth < 360 ? 16.0 : 20.0;
              final body = SingleChildScrollView(
                controller: scroll,
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: EdgeInsets.fromLTRB(gutter, 16, gutter, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    content,
                    if (inlineAction && action != null) action,
                  ],
                ),
              );
              return Column(
                children: [
                  Expanded(child: body),
                  if (!inlineAction && action != null)
                    Container(
                      decoration: BoxDecoration(
                        color: colors.surface,
                        border: Border(
                          top: BorderSide(color: colors.outlineVariant),
                        ),
                      ),
                      padding: EdgeInsets.fromLTRB(gutter, 12, gutter, 12),
                      child: action,
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}
