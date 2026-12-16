import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'camera_practice/landmark_frame.dart';
import 'camera_review_model.dart';
import 'camera_review_screen.dart';
import 'learning_localizations.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';

class TodayReviewScreen extends StatefulWidget {
  const TodayReviewScreen({
    super.key,
    required this.service,
    this.landmarkSourceFactory,
  });

  final LearningService service;
  final LandmarkSource Function()? landmarkSourceFactory;

  @override
  State<TodayReviewScreen> createState() => _TodayReviewScreenState();
}

class _TodayReviewScreenState extends State<TodayReviewScreen> {
  ReviewQueue? queue;
  bool loading = true, starting = false;
  String? error;
  int minutes = 5, request = 0;
  CombinedReviewMode mode = CombinedReviewMode.combined;
  bool _userChangedMode = false;

  @override
  void initState() {
    super.initState();
    unawaited(_loadPreferredMode());
    load();
  }

  Future<void> _loadPreferredMode() async {
    final pref = await readPreferredTodayReviewMode();
    if (!mounted || _userChangedMode) return;
    setState(() {
      mode = parseCombinedReviewMode(pref.mode);
    });
  }

  void _selectMode(CombinedReviewMode nextMode) {
    _userChangedMode = true;
    setState(() => mode = nextMode);
    unawaited(
      writePreferredTodayReviewMode(combinedReviewModeApiValue(nextMode)),
    );
  }

  Future<void> load() async {
    final ticket = ++request;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final data = await widget.service.reviewQueue();
      if (!mounted || ticket != request) return;
      if (data.words == null || data.remaining == null) {
        throw const FormatException();
      }
      setState(() => queue = data);
    } catch (_) {
      if (mounted && ticket == request) {
        setState(
          () => error = context.l10n.learnUnableToLoadTheReviewSchedulePlease,
        );
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  CombinedReviewMode _effectiveMode(ReviewQueue data) {
    if (data.isWordsOnly) return CombinedReviewMode.wordCamera;
    if (data.isSentencesOnly) return CombinedReviewMode.sentenceCamera;
    return mode;
  }

  Future<void> _openReviewSession({
    CombinedReviewMode? overrideMode,
    String? initialUnitId,
  }) async {
    final data = queue;
    if (starting || data == null) return;
    final resolvedMode = overrideMode ?? _effectiveMode(data);
    setState(() => starting = true);
    try {
      await Navigator.of(context).push<void>(
        MaterialPageRoute<void>(
          builder: (_) => CombinedCameraReviewScreen(
            service: widget.service,
            queue: data,
            minutes: minutes,
            mode: resolvedMode,
            initialUnitId: initialUnitId,
            landmarkSourceFactory: widget.landmarkSourceFactory,
          ),
        ),
      );
      if (mounted) await load();
    } finally {
      if (mounted) setState(() => starting = false);
    }
  }

  Widget _buildStatTile(
    BuildContext context, {
    required String label,
    required String value,
    bool highlightWarn = false,
  }) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: highlightWarn ? scheme.error : scheme.onSurface,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCapAndPlanCard(BuildContext context, ReviewQueue data) {
    final scheme = Theme.of(context).colorScheme;
    final reviewed = data.reviewedToday;
    final limit = data.dailyLimit;
    final remaining = data.remaining;
    final progressText = reviewed != null && limit != null
        ? '$reviewed/$limit'
        : '—';
    final remainingText = remaining != null
        ? context.l10n.learnP0Attempts(remaining)
        : '—';
    final capReached = remaining == 0;

    final stepWords = data.estimateWordQuestions(minutes);
    final stepSentences = data.sentenceStepCount(minutes);

    return AppCard(
      key: const ValueKey('today-review-cap-card'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(reviewQueueMessage(context, data)),
          const SizedBox(height: 12),
          LayoutBuilder(
            builder: (context, constraints) {
              final twoCols = constraints.maxWidth >= 260;
              final tiles = [
                _buildStatTile(
                  context,
                  label: context.l10n.learnWordsDue,
                  value: data.words == null ? '—' : '${data.words}',
                ),
                _buildStatTile(
                  context,
                  label: context.l10n.learnSentencesDue,
                  value: data.sentences == null ? '—' : '${data.sentences}',
                ),
                _buildStatTile(
                  context,
                  label: context.l10n.learnDailyProgress,
                  value: progressText,
                  highlightWarn: capReached,
                ),
                _buildStatTile(
                  context,
                  label: context.l10n.learnRemainingToday,
                  value: remainingText,
                  highlightWarn: capReached,
                ),
              ];
              if (!twoCols) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var i = 0; i < tiles.length; i++) ...[
                      if (i > 0) const SizedBox(height: 8),
                      tiles[i],
                    ],
                  ],
                );
              }
              return Column(
                children: [
                  Row(
                    children: [
                      Expanded(child: tiles[0]),
                      const SizedBox(width: 8),
                      Expanded(child: tiles[1]),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(child: tiles[2]),
                      const SizedBox(width: 8),
                      Expanded(child: tiles[3]),
                    ],
                  ),
                ],
              );
            },
          ),
          if (data.stubborn > 0) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: scheme.secondaryContainer,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Text(
                context.l10n.learnP0FrequentlyMissedWordsArePrioritisedFor(
                  data.stubborn,
                ),
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSecondaryContainer,
                ),
              ),
            ),
          ],
          if (remaining == 0 && data.totalDueSentences > 0) ...[
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: starting
                  ? null
                  : () => _openReviewSession(
                      overrideMode: CombinedReviewMode.sentenceCamera,
                    ),
              child: Text(context.l10n.learnContinueSentenceReviewFlexibleGoal),
            ),
          ],
          if (data.isMixed || data.isWordsOnly || data.isSentencesOnly) ...[
            const SizedBox(height: 12),
            Container(
              key: const ValueKey('today-review-plan-card'),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.primaryContainer.withValues(alpha: .45),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: scheme.primary.withValues(alpha: .35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    data.isMixed
                        ? context.l10n.learnCombinedPlanDetailP0P1(
                            stepWords,
                            stepSentences > 0
                                ? stepSentences
                                : data.sentenceBatchCount,
                          )
                        : data.isSentencesOnly
                        ? context.l10n.learnTodaySPlanReviewP0DueSentences(
                            data.sentenceBatchCount,
                          )
                        : context.l10n.learnTodaySPlanReviewP0DueWords(
                            stepWords,
                          ),
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    context.l10n.learnCameraDefaultCombinedNote,
                    style: TextStyle(
                      fontSize: 12.5,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  if (data.hasSentenceOverflowBeyondBatch ||
                      data.sentenceCappedByDailyGoal) ...[
                    const SizedBox(height: 4),
                    Text(
                      key: const ValueKey('today-review-sentence-cap-note'),
                      context.l10n.learnThereAreP0SentencesDueEachBatch(
                        data.totalDueSentences,
                        ReviewQueue.sentenceBatchLimit,
                      ),
                      style: TextStyle(
                        fontSize: 12.5,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = queue;
    final scheme = Theme.of(context).colorScheme;
    final sentenceItems = data == null
        ? const <Map<String, dynamic>>[]
        : data.items.where((item) => item['type'] == 'SENTENCE').toList();
    final canStartAny =
        data != null &&
        (data.canStartWordSession || data.canStartSentenceSession);
    final activeMode = data == null ? mode : _effectiveMode(data);

    return AppPage(
      title: context.l10n.learnTodaySReview,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (loading)
            Center(
              child: CircularProgressIndicator(
                semanticsLabel: context.l10n.learnLoadingReviewSchedule,
              ),
            )
          else if (error != null)
            NotebookError(message: error!, onRetry: load)
          else if (data != null) ...[
            _buildCapAndPlanCard(context, data),
            if (data.degraded)
              TextButton(
                style: notebookButtonStyle,
                onPressed: starting ? null : load,
                child: Text(context.l10n.learnUpdateReviewSchedule),
              ),
            if (canStartAny) ...[
              const SizedBox(height: 16),
              Text(
                context.l10n.learnFormat,
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              Wrap(
                key: const ValueKey('today-review-mode-chips'),
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (data.isMixed)
                    ChoiceChip(
                      key: const ValueKey('today-review-mode-combined'),
                      label: Text(context.l10n.learnCombinedReview),
                      selected: activeMode == CombinedReviewMode.combined,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: starting
                          ? null
                          : (_) => _selectMode(CombinedReviewMode.combined),
                    ),
                  if (data.canStartWordSession)
                    ChoiceChip(
                      key: const ValueKey('today-review-mode-words'),
                      label: Text(context.l10n.learnWordCameraReview),
                      selected: activeMode == CombinedReviewMode.wordCamera,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: starting
                          ? null
                          : (_) => _selectMode(CombinedReviewMode.wordCamera),
                    ),
                  if (data.canStartSentenceSession)
                    ChoiceChip(
                      key: const ValueKey('today-review-mode-sentences'),
                      label: Text(context.l10n.learnSentenceCameraReview),
                      selected: activeMode == CombinedReviewMode.sentenceCamera,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: starting
                          ? null
                          : (_) =>
                                _selectMode(CombinedReviewMode.sentenceCamera),
                    ),
                ],
              ),
              if (data.canStartWordSession &&
                  activeMode != CombinedReviewMode.sentenceCamera) ...[
                const SizedBox(height: 16),
                Text(
                  context.l10n.learnDuration,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final value in [5, 10, 15])
                      ChoiceChip(
                        label: Text(context.l10n.learnP0Minutes(value)),
                        selected: minutes == value,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        materialTapTargetSize: MaterialTapTargetSize.padded,
                        onSelected: starting
                            ? null
                            : (_) => setState(() => minutes = value),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  context.l10n.learnThisSessionHasUpToP0Words(
                    data.estimateWordQuestions(minutes),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              Row(
                key: const ValueKey('today-review-privacy-note'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.verified_user_outlined,
                    size: 16,
                    color: scheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      context.l10n.learnCameraPrivacyNote,
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                key: const ValueKey('today-review-start-btn'),
                style: notebookButtonStyle,
                onPressed: starting ? null : () => _openReviewSession(),
                icon: const Icon(Icons.videocam_outlined),
                label: Text(
                  starting
                      ? context.l10n.learnOpeningReview
                      : activeMode == CombinedReviewMode.combined
                      ? context.l10n.learnStartCombinedReview
                      : activeMode == CombinedReviewMode.sentenceCamera
                      ? context.l10n.learnEndTopicSentenceReview
                      : context.l10n.learnReviewWithCamera,
                ),
              ),
            ],
            if (data.canStartSentenceSession && sentenceItems.isNotEmpty) ...[
              const SizedBox(height: 20),
              Text(
                context.l10n.learnReviewDueSentencesP0(data.sentenceBatchCount),
                style: Theme.of(context).textTheme.titleMedium,
              ),
              for (final item in sentenceItems) ...[
                const SizedBox(height: 10),
                OutlinedButton(
                  style: notebookButtonStyle,
                  onPressed: starting
                      ? null
                      : () => _openReviewSession(
                          overrideMode: CombinedReviewMode.sentenceCamera,
                          initialUnitId: item['unitId'] as String?,
                        ),
                  child: Text(
                    context.l10n.learnSentenceReviewP0P1(
                      item['word'],
                      item['topicTitle'],
                    ),
                  ),
                ),
              ],
            ],
          ],
        ],
      ),
    );
  }
}
