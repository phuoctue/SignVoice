import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/navigation.dart';
import '../../providers/auth_provider.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import '../learning/learning_retention.dart';
import '../onboarding/first_run.dart';

/// The last successful reads stay in this account-keyed widget's memory only.
class TodayReviewCard extends StatefulWidget {
  const TodayReviewCard({
    super.key,
    required this.service,
    this.enabled = true,
    this.queueUnknown = false,
    this.onNewLearnerChanged,
  });
  final LearningService service;
  final bool enabled;
  final bool queueUnknown;
  final ValueChanged<bool>? onNewLearnerChanged;

  @override
  State<TodayReviewCard> createState() => _TodayReviewCardState();
}

class _TodayReviewCardState extends State<TodayReviewCard>
    with WidgetsBindingObserver {
  LearningPage? progress;
  LearningRecord? continuation, insights;
  StarterTopicSuggestion? starterTopic;
  bool loading = false, refreshing = false, busy = false;
  String? error, insightError, quizError;
  int request = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.enabled) load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    request++;
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.enabled) load();
  }

  Future<void> load() async {
    if (refreshing) return;
    final current = ++request;
    setState(() {
      loading = true;
      refreshing = true;
      error = insightError = quizError = null;
    });
    await Future.wait([
      () async {
        try {
          // Server summary includes REMEMBERED words whose review date is due.
          final result = await widget.service.progress(stage: 'REVIEW');
          if (!mounted || current != request) return;
          setState(() {
            progress = result;
            loading = false;
          });
          LearningRecord? next;
          StarterTopicSuggestion? starter;
          if (count(result.summary, 'review') == 0 &&
              count(result.summary, 'total') > 0) {
            try {
              final learning = await widget.service.progress(stage: 'LEARNING');
              if (learning.items.isNotEmpty) next = learning.items.first;
            } catch (_) {
              // Optional continuation must not hide a ready review summary.
            }
          } else if (count(result.summary, 'total') == 0 &&
              count(result.summary, 'sentenceReview') == 0) {
            try {
              final topicsPage = await widget.service.topics(page: 1);
              starter = pickStarterTopicRecord(topicsPage.items);
            } catch (_) {
              // Optional starter topic must not block learning entry.
            }
          }
          if (!mounted || current != request) return;
          final isNewLearner =
              !result.degraded &&
              result.summary['sentenceReview'] != null &&
              count(result.summary, 'total') == 0 &&
              count(result.summary, 'sentenceReview') == 0;
          setState(() {
            progress = result;
            continuation = next;
            starterTopic = starter;
            loading = false;
          });
          widget.onNewLearnerChanged?.call(isNewLearner);
        } catch (_) {
          if (mounted && current == request) {
            setState(() {
              loading = false;
              error = context.l10n.restUnableToLoadReviewsRetryWhenConnected;
            });
            widget.onNewLearnerChanged?.call(false);
          }
        }
      }(),
      () async {
        try {
          final result = await widget.service.insights(days: 30);
          if (mounted && current == request) setState(() => insights = result);
        } catch (_) {
          if (mounted && current == request) {
            setState(
              () => insightError =
                  context.l10n.restUnableToUpdateYourGoalsAndLearningStreak,
            );
          }
        }
      }(),
    ]);
    if (mounted && current == request) setState(() => refreshing = false);
  }

  int count(Map value, String key) => (value[key] as num? ?? 0).toInt();
  Map topic(LearningRecord row) => row['topic'] as Map? ?? {};

  Future<void> navigate(String route) async {
    await pushAppRoute(context, route);
    if (mounted && widget.enabled) {
      // A read started before practice must not replace the updated progress.
      request++;
      refreshing = false;
      await load();
    }
  }

  Future<void> review(LearningRecord row) async {
    if (busy) return;
    setState(() {
      busy = true;
      quizError = null;
    });
    try {
      final quiz = await widget.service.startQuiz('${topic(row)['_id']}');
      if (!mounted) return;
      await navigate('/learn/quiz/${quiz['_id']}');
    } catch (_) {
      if (mounted) {
        setState(
          () => quizError = context.l10n.restUnableToOpenTheReviewPleaseRetry,
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _loadingSkeleton(ColorScheme scheme) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        FractionallySizedBox(
          widthFactor: 0.62,
          child: Container(
            height: 18,
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(8),
            ),
          ),
        ),
        const SizedBox(height: 10),
        FractionallySizedBox(
          widthFactor: 0.88,
          child: Container(
            height: 13,
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHigh,
              borderRadius: BorderRadius.circular(6),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Text(
          context.l10n.restLoadingReviews,
          style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
        ),
      ],
    );
  }

  Widget dailyProgress(String label, int done, int target) {
    final ratio = target > 0 ? (done / target).clamp(0.0, 1.0) : 0.0;
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '$done/$target $label',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          LinearProgressIndicator(
            value: ratio,
            minHeight: 5,
            borderRadius: BorderRadius.circular(8),
            semanticsLabel: context.l10n.restTodaySGoalP0P1P2(
              done,
              target,
              label,
            ),
            semanticsValue: '${(ratio * 100).round()}%',
          ),
        ],
      ),
    );
  }

  Widget shortcuts() => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final item in [
          (
            Icons.menu_book_outlined,
            context.l10n.learnDictionary,
            '/dictionary/browse',
          ),
          (Icons.history_rounded, context.l10n.history, '/history'),
          (
            Icons.bar_chart_rounded,
            context.l10n.restStatsGoals,
            '/learn/insights',
          ),
        ])
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3),
              child: TextButton(
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 76),
                  backgroundColor: Theme.of(context)
                      .colorScheme
                      .surfaceContainerLow,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 10,
                  ),
                ),
                onPressed: () => navigate(item.$3),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(item.$1, size: 22),
                    const SizedBox(height: 6),
                    Text(
                      item.$2,
                      textAlign: TextAlign.center,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      softWrap: true,
                      style: const TextStyle(fontSize: 13, height: 1.25),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    ),
  );

  Widget _continueSection(
    ColorScheme scheme, {
    required bool primary,
    required ButtonStyle style,
  }) {
    final row = continuation!;
    final info = topic(row);
    final topicName = '${info['name'] ?? ''}'.trim();
    final stats = row['summary'] as Map? ?? {};
    final remembered = count(stats, 'remembered');
    final learning = count(stats, 'learning');
    final total = count(stats, 'total');
    final subtitle = total > 0
        ? context.l10n.restP0P1WordsRemembered(remembered, total)
        : learning > 0
        ? context.l10n.restP0WordsInProgress(learning)
        : null;
    final semanticLabel = topicName.isEmpty
        ? context.l10n.learnContinueLearningVariant2
        : context.l10n.restContinueP0(topicName);
    final buttonChild = Semantics(
      label: semanticLabel,
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Flexible(
            child: Text(
              context.l10n.learnContinueLearningVariant2,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          SizedBox(width: 6),
          Icon(Icons.arrow_forward_rounded, size: 18),
        ],
      ),
    );
    void openTopic() => navigate('/learn/topic/${info['_id']}?study=1');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (topicName.isNotEmpty) ...[
          Container(
            key: const ValueKey('home-continue-context'),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: Row(
              children: [
                ExcludeSemantics(
                  child: Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      color: scheme.primaryContainer,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    alignment: Alignment.center,
                    child: Icon(
                      Icons.menu_book_outlined,
                      size: 18,
                      color: scheme.onPrimaryContainer,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        topicName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w600,
                          height: 1.35,
                          color: scheme.onSurface,
                        ),
                      ),
                      if (subtitle != null) ...[
                        const SizedBox(height: 2),
                        Text(
                          subtitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12.5,
                            height: 1.35,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
        primary
            ? FilledButton(
                key: const ValueKey('home-continue-cta'),
                style: style,
                onPressed: openTopic,
                child: buttonChild,
              )
            : OutlinedButton(
                key: const ValueKey('home-continue-cta'),
                style: style,
                onPressed: openTopic,
                child: buttonChild,
              ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final today = insights?['today'] as Map? ?? {};
    final goals = insights?['goals'] as Map? ?? {};
    final data = progress;
    final due = data == null ? 0 : count(data.summary, 'review');
    final sentenceDue = data == null
        ? 0
        : count(data.summary, 'sentenceReview');
    final reviewUnknown =
        data != null &&
        (widget.queueUnknown ||
            data.degraded ||
            data.summary['sentenceReview'] == null ||
            error != null);
    final totalEnrolled = data == null ? 0 : count(data.summary, 'total');
    final firstDue = data == null || data.items.isEmpty
        ? null
        : data.items.first;
    final batch = firstDue == null
        ? 0
        : count(firstDue['summary'] as Map? ?? {}, 'review').clamp(0, 10);
    final buttonStyle = FilledButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
    );
    final secondaryButtonStyle = OutlinedButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    );

    final reviewCard = AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  label: context.l10n.restTodaySReview,
                  child: Heading(context.l10n.restToday, size: 18),
                ),
              ),
              if (widget.enabled)
                IconButton(
                  tooltip: context.l10n.restRefreshReviews,
                  onPressed: refreshing || busy ? null : load,
                  icon: const Icon(Icons.refresh),
                ),
            ],
          ),
          if (insights != null) ...[
            Row(
              children: [
                dailyProgress(
                  context.l10n.learnNewWords,
                  count(today, 'newWords'),
                  count(goals, 'newWords'),
                ),
                const SizedBox(width: 20),
                dailyProgress(
                  context.l10n.restWordSentenceReviews,
                  count(today, 'reviewed'),
                  count(goals, 'reviewWords'),
                ),
              ],
            ),
            const SizedBox(height: 12),
          ],
          if (loading && data == null)
            _loadingSkeleton(scheme)
          else if (!widget.enabled ||
              (data != null &&
                  !reviewUnknown &&
                  totalEnrolled == 0 &&
                  sentenceDue == 0)) ...[
            const SizedBox(height: 6),
            Text(
              context.l10n.restStartWithAFewFamiliarSigns,
              style: TextStyle(
                fontSize: 14,
                height: 1.45,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              context.l10n.restChooseAPublishedTopicToWatchExampleVideos,
              style: TextStyle(
                fontSize: 13,
                height: 1.4,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              style: buttonStyle,
              onPressed: () => navigate('/learn'),
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text(context.l10n.learnStartLearning),
            ),
            if (widget.enabled && starterTopic != null) ...[
              const SizedBox(height: 10),
              OutlinedButton.icon(
                key: const ValueKey('home-first-lesson-direct'),
                style: secondaryButtonStyle,
                onPressed: () => navigate('/learn/topic/${starterTopic!.id}'),
                icon: const Icon(Icons.menu_book_outlined, size: 18),
                label: Text(
                  context.l10n.restLearnNowP0P1Words(
                    starterTopic!.name,
                    starterTopic!.wordCount,
                  ),
                ),
              ),
            ],
            if (widget.enabled && context.read<AuthProvider?>() != null) ...[
              const SizedBox(height: 6),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: const ValueKey('home-open-first-run'),
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => openFirstRun(context),
                  icon: const Icon(Icons.explore_outlined, size: 18),
                  label: Text(context.l10n.restViewTheQuickGuide),
                ),
              ),
            ],
          ] else if (data != null && due > 0) ...[
            const SizedBox(height: 6),
            Text(
              context.l10n.restP0WordsDueForReview(due),
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
            ),
            if (firstDue != null) ...[
              const SizedBox(height: 6),
              Text(
                context.l10n.restP0P1WordsPerSessionUpTo10(
                  topic(firstDue)['name'],
                  batch,
                ),
                style: TextStyle(
                  fontSize: 13.5,
                  height: 1.45,
                  color: scheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 14),
              FilledButton.icon(
                style: buttonStyle,
                onPressed: busy || loading ? null : () => review(firstDue),
                icon: const Icon(Icons.play_arrow_rounded, size: 20),
                label: Text(
                  busy
                      ? context.l10n.restOpeningReview
                      : context.l10n.learnReviewVariant2,
                ),
              ),
            ],
            if (sentenceDue > 0) ...[
              const SizedBox(height: 10),
              OutlinedButton.icon(
                key: const ValueKey('home-review-sentence-cta'),
                style: secondaryButtonStyle,
                onPressed: busy || loading
                    ? null
                    : () => navigate(sentenceReviewRoute()),
                icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                label: Text(
                  context.l10n.learnReviewP0DueSentences(sentenceDue),
                ),
              ),
            ],
          ] else if (data != null && sentenceDue > 0) ...[
            const SizedBox(height: 6),
            Text(
              context.l10n.restP0SentencesDueForReview(sentenceDue),
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              context.l10n.restWatchTheVideoAndChooseTheCorrectMeaning,
              style: TextStyle(
                fontSize: 13.5,
                height: 1.45,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              key: const ValueKey('home-review-sentence-cta'),
              style: buttonStyle,
              onPressed: busy || loading
                  ? null
                  : () => navigate(sentenceReviewRoute()),
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text(context.l10n.restReviewP0Sentences(sentenceDue)),
            ),
            if (continuation != null) ...[
              const SizedBox(height: 10),
              _continueSection(
                scheme,
                primary: false,
                style: secondaryButtonStyle,
              ),
            ],
          ] else if (data != null && !reviewUnknown) ...[
            const SizedBox(height: 6),
            Text(
              context.l10n.restYouReAllCaughtUp,
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 14),
            if (continuation == null)
              FilledButton.icon(
                style: buttonStyle,
                onPressed: () => navigate('/learn'),
                icon: const Icon(Icons.play_arrow_rounded, size: 20),
                label: Text(context.l10n.restExploreANewTopic),
              )
            else
              _continueSection(scheme, primary: true, style: buttonStyle),
          ],
          if (reviewUnknown) ...[
            const SizedBox(height: 12),
            Semantics(
              liveRegion: true,
              child: Text(context.l10n.restSomeReviewsCouldNotBeLoaded),
            ),
            if (error == null && insightError == null)
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: refreshing ? null : load,
                child: Text(context.l10n.retry),
              ),
          ],
          if (error != null || insightError != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    error ?? insightError!,
                    style: TextStyle(fontSize: 13, color: scheme.onSurface),
                  ),
                  if (data != null || insights != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      context.l10n.restPreviouslyLoadedDataMayBeOutOfDate,
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                  const SizedBox(height: 6),
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    ),
                    onPressed: refreshing ? null : load,
                    child: Text(context.l10n.retry),
                  ),
                ],
              ),
            ),
          ],
          if (quizError != null) ...[
            const SizedBox(height: 10),
            Semantics(liveRegion: true, child: Notice(quizError!)),
          ],
        ],
      ),
    );
    final retention = insights?['retention'] as Map?;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (retention != null) ...[
          RetentionSummary(
            data: retention,
            onEdit: () => navigate('/study-reminder'),
          ),
          const SizedBox(height: 8),
        ],
        reviewCard,
        const SizedBox(height: 8),
        Text(
          context.l10n.restEveryLearningSessionIsAStepForward,
          style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 8),
        shortcuts(),
      ],
    );
  }
}
