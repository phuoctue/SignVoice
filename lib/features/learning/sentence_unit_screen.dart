import 'learning_localizations.dart';
import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/navigation.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'learning_widgets.dart';
import 'sentence_widgets.dart';

class _PendingSubmission {
  const _PendingSubmission({
    required this.unitId,
    required this.exerciseId,
    required this.payload,
  });

  final String unitId;
  final String exerciseId;
  final SentenceAnswerPayload payload;
}

class SentenceUnitScreen extends StatefulWidget {
  const SentenceUnitScreen({
    super.key,
    this.topicId = '',
    this.reviewOnly = false,
    this.fromTodayReview = false,
    this.initialUnitId,
    this.initialContentVersion,
  });

  final String topicId;
  final bool reviewOnly;
  final bool fromTodayReview;
  final String? initialUnitId;
  final int? initialContentVersion;

  @override
  State<SentenceUnitScreen> createState() => _SentenceUnitScreenState();
}

class _SentenceUnitScreenState extends State<SentenceUnitScreen> {
  static const _optionLetters = ['A', 'B', 'C', 'D'];

  late final SentenceService _service;
  LearningService? _learningService;
  final _scroll = ScrollController();

  TopicSentencesData? _data;
  bool _loading = true;
  SentenceErrorInfo? _loadError;

  String _topicNameValue = '';
  String get _topicName =>
      _topicNameValue.isEmpty ? context.l10n.learnSignTopic : _topicNameValue;
  set _topicName(String value) => _topicNameValue = value;
  bool _enrolled = false;
  List<LearningRecord> _learningWords = const [];
  int _learningTotal = 0;

  String? _activeUnitId;
  SentenceExerciseType _activeMode = SentenceExerciseType.watchAndPickMeaning;
  bool _showCompletion = false;
  bool _mobileListOpen = false;

  // Cache active unanswered exercises per "$unitId:${mode.apiValue}" to avoid spamming POST /exercises.
  final Map<String, SentenceExerciseData> _exerciseCache = {};
  bool _exerciseBusy = false;
  SentenceErrorInfo? _exerciseError;

  String _selectedChoiceId = '';
  List<String> _arrangedIds = const [];
  String? _arrangeAnnouncement;
  bool _submitting = false;
  SentenceErrorInfo? _submitError;
  _PendingSubmission? _pendingSubmission;
  SentenceAnswerVerdict? _verdict;
  SentenceSessionTally _tally = const SentenceSessionTally();

  int _loadGen = 0;
  int _exerciseGen = 0;
  int _submitGen = 0;

  final _completedReviews = <String, SentenceAnswerVerdict>{};
  final _sessionVerdicts = <String, SentenceAnswerVerdict>{};
  final _submittedExerciseIds = <String>{};
  ReviewQueue? _todayQueue;

  bool get _dailyGoalReached =>
      widget.fromTodayReview &&
      _todayQueue != null &&
      _todayQueue!.remaining == 0;

  bool get _validTopicId =>
      widget.reviewOnly && widget.topicId.isEmpty ||
      isSentenceObjectId(widget.topicId);
  String get _normalizedTopicId => widget.topicId.isNotEmpty
      ? widget.topicId.toLowerCase()
      : _activeUnit?.topicId ?? _data?.units.firstOrNull?.topicId ?? '';

  SentenceUnitItem? get _activeUnit {
    final units = _data?.units;
    final id = _activeUnitId;
    if (units == null || id == null) return null;
    for (final u in units) {
      if (u.id == id) return u;
    }
    return null;
  }

  String _cacheKey(String unitId, SentenceExerciseType mode) =>
      '$unitId:${mode.apiValue}';

  SentenceExerciseData? get _activeExercise {
    final unit = _activeUnit;
    if (unit == null) return null;
    return _exerciseCache[_cacheKey(unit.id, _activeMode)];
  }

  @override
  void initState() {
    super.initState();
    _service = context.read<SentenceService?>() ?? SentenceService();
    _learningService = context.read<LearningService?>();
    if (_validTopicId) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        unawaited(_loadUnits(silent: false));
        unawaited(_loadTopicContext());
      });
    } else {
      _loading = false;
    }
  }

  @override
  void dispose() {
    _loadGen++;
    _exerciseGen++;
    _submitGen++;
    _scroll.dispose();
    super.dispose();
  }

  Future<ReviewQueue?> _refreshTodayQueue() async {
    final learning = _learningService;
    if (!widget.reviewOnly || !widget.fromTodayReview || learning == null) {
      return null;
    }
    try {
      final queue = await learning.reviewQueue();
      if (mounted) setState(() => _todayQueue = queue);
      return queue;
    } catch (_) {
      return null;
    }
  }

  Future<void> _loadUnits({
    required bool silent,
    bool invalidateExercise = false,
  }) async {
    final gen = ++_loadGen;
    if (!silent) {
      _exerciseGen++;
      setState(() {
        if (invalidateExercise) {
          _exerciseCache.clear();
          _verdict = null;
          _pendingSubmission = null;
        }
        _loading = true;
        _loadError = null;
      });
    }
    try {
      if (widget.reviewOnly && silent) return;
      final resultFuture = widget.reviewOnly
          ? _service.reviewDue(
              topicId: widget.topicId.isEmpty ? null : widget.topicId,
            )
          : _service.listTopicSentences(_normalizedTopicId);
      final queueFuture = widget.reviewOnly && widget.fromTodayReview
          ? _refreshTodayQueue()
          : Future<ReviewQueue?>.value(null);
      final result = await resultFuture;
      await queueFuture;
      _completedReviews.clear();
      _sessionVerdicts.clear();
      _submittedExerciseIds.clear();
      if (!mounted || gen != _loadGen) return;
      if (widget.initialContentVersion != null &&
          !result.units.any(
            (u) =>
                u.id == widget.initialUnitId &&
                u.contentVersion == widget.initialContentVersion,
          )) {
        setState(() {
          _data = null;
          _activeUnitId = null;
          _loading = false;
          _loadError = SentenceErrorInfo(
            kind: SentenceErrorKind.contentChanged,
            message:
                context.l10n.learnUnavailableTheSentenceChangedOrWasArchived,
            retryable: false,
          );
        });
        return;
      }
      final nextUnitId =
          _activeUnitId != null &&
              result.units.any((u) => u.id == _activeUnitId)
          ? _activeUnitId
          : result.units.any((u) => u.id == widget.initialUnitId)
          ? widget.initialUnitId
          : pickInitialSentenceUnitId(result.units);
      SentenceUnitItem? nextUnit;
      if (nextUnitId != null) {
        for (final u in result.units) {
          if (u.id == nextUnitId) {
            nextUnit = u;
            break;
          }
        }
      }
      var nextMode = _activeMode;
      if (nextUnit != null &&
          !nextUnit.locked &&
          nextUnit.availableExerciseTypes.isNotEmpty &&
          !nextUnit.availableExerciseTypes.contains(nextMode)) {
        nextMode = nextUnit.availableExerciseTypes.first;
      }
      setState(() {
        if (!silent) {
          _exerciseCache.clear();
          _verdict = null;
          _submitError = null;
          _exerciseError = null;
          _pendingSubmission = null;
          _selectedChoiceId = '';
          _arrangedIds = const [];
          _showCompletion = false;
        }
        _data = result;
        _activeUnitId = nextUnitId;
        _activeMode = nextMode;
        if (!silent) _loading = false;
      });
      _maybeAutoStartExercise();
    } catch (error) {
      if (!mounted || gen != _loadGen) return;
      if (!silent) {
        setState(() {
          _loadError = classifySentenceError(error);
          _loading = false;
        });
      }
    }
  }

  Future<void> _loadTopicContext() async {
    final learning = _learningService;
    if (learning == null || _normalizedTopicId.isEmpty) return;
    try {
      final page = await learning.topic(
        _normalizedTopicId,
        page: 1,
        stage: 'LEARNING',
      );
      if (!mounted) return;
      final name = '${page.topic['name'] ?? ''}'.trim();
      setState(() {
        if (name.isNotEmpty) _topicName = name;
        _enrolled = page.enrolled;
        _learningWords = page.items;
        _learningTotal = (page.summary['learning'] as num? ?? page.total)
            .toInt();
      });
    } catch (_) {
      // Topic context is best-effort enrichment for title & locked-panel missing words.
    }
  }

  void _maybeAutoStartExercise() {
    if (!mounted ||
        _showCompletion ||
        _verdict != null ||
        _exerciseError != null ||
        _submitError != null ||
        _exerciseBusy) {
      return;
    }
    final unit = _activeUnit;
    if (unit == null || unit.locked) return;
    if (!unit.availableExerciseTypes.contains(_activeMode)) return;
    final existing = _exerciseCache[_cacheKey(unit.id, _activeMode)];
    if (existing != null && !isExerciseExpired(existing)) return;
    unawaited(_startFreshExercise(unit, _activeMode));
  }

  Future<void> _startFreshExercise(
    SentenceUnitItem unit,
    SentenceExerciseType mode,
  ) async {
    final gen = ++_exerciseGen;
    final key = _cacheKey(unit.id, mode);
    setState(() {
      _exerciseBusy = true;
      _exerciseError = null;
      _submitError = null;
      _pendingSubmission = null;
      _verdict = null;
      _selectedChoiceId = '';
      _arrangedIds = const [];
      _arrangeAnnouncement = null;
    });
    try {
      final created = widget.reviewOnly
          ? await _service.startReviewExercise(unit.id, mode)
          : await _service.startExercise(unit.id, mode);
      if (!mounted || gen != _exerciseGen) return;
      if (widget.initialUnitId == created.unitId &&
          widget.initialContentVersion != null &&
          created.contentVersion != widget.initialContentVersion) {
        setState(() {
          _exerciseBusy = false;
          _exerciseError = SentenceErrorInfo(
            kind: SentenceErrorKind.contentChanged,
            message:
                context.l10n.learnUnavailableTheSentenceVersionChangedReturnTo,
            retryable: false,
          );
        });
        return;
      }
      setState(() {
        _exerciseCache[key] = created;
        _exerciseBusy = false;
        final current = _data;
        if (current != null) {
          final updatedUnits = current.units.map((u) {
            if (u.id != unit.id) return u;
            final base =
                u.progress ??
                const SentenceProgressInfo(
                  seen: false,
                  meaningCorrect: false,
                  orderCorrect: false,
                  attempts: 0,
                  firstTryCorrect: 0,
                  nextReviewAt: null,
                );
            return u.withProgress(base.copyWith(seen: true));
          }).toList();
          final seenCount = updatedUnits
              .where((u) => u.progress?.seen == true)
              .length;
          _data = TopicSentencesData(
            units: List.unmodifiable(updatedUnits),
            summary: current.summary.copyWith(seen: seenCount),
            totalDue: current.totalDue,
            batchLimit: current.batchLimit,
          );
        }
      });
    } catch (error) {
      if (!mounted || gen != _exerciseGen) return;
      final info = classifySentenceError(error, exerciseContext: true);
      setState(() {
        _exerciseError = info;
        _exerciseBusy = false;
      });
      if (info.reloadUnits) {
        unawaited(_loadUnits(silent: false, invalidateExercise: true));
      }
    }
  }

  void _selectUnit(String unitId) {
    _exerciseGen++;
    _submitGen++;
    final leaving = _activeUnit;
    if (_verdict != null && leaving != null) {
      _exerciseCache.remove(_cacheKey(leaving.id, _activeMode));
    }
    SentenceUnitItem? target;
    for (final u in _data?.units ?? const <SentenceUnitItem>[]) {
      if (u.id == unitId) {
        target = u;
        break;
      }
    }
    var nextMode = _activeMode;
    if (target != null &&
        !target.locked &&
        target.availableExerciseTypes.isNotEmpty) {
      nextMode = target.availableExerciseTypes.first;
    }
    setState(() {
      _showCompletion = false;
      _mobileListOpen = false;
      _activeUnitId = unitId;
      _activeMode = nextMode;
      _exerciseBusy = false;
      _exerciseError = null;
      _submitting = false;
      _submitError = null;
      _pendingSubmission = null;
      _verdict = widget.reviewOnly
          ? (_sessionVerdicts[unitId] ?? _completedReviews[unitId])
          : null;
      _selectedChoiceId = '';
      _arrangedIds = const [];
      _arrangeAnnouncement = null;
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
    _maybeAutoStartExercise();
  }

  void _switchMode(SentenceExerciseType mode) {
    if (mode == _activeMode || _exerciseBusy || _submitting) return;
    final current = _activeUnit;
    if (_verdict != null && current != null) {
      _exerciseCache.remove(_cacheKey(current.id, _activeMode));
    }
    setState(() {
      _activeMode = mode;
      _exerciseError = null;
      _submitError = null;
      _pendingSubmission = null;
      _verdict = widget.reviewOnly
          ? (_sessionVerdicts[current?.id] ?? _completedReviews[current?.id])
          : null;
      _selectedChoiceId = '';
      _arrangedIds = const [];
      _arrangeAnnouncement = null;
    });
    _maybeAutoStartExercise();
  }

  Future<void> _executeSubmit(
    SentenceUnitItem unit,
    SentenceExerciseData exercise,
    SentenceAnswerPayload payload,
  ) async {
    if (_submitting || _submittedExerciseIds.contains(exercise.exerciseId)) {
      return;
    }
    final gen = ++_submitGen;
    final key = _cacheKey(unit.id, exercise.type);
    setState(() {
      _submitting = true;
      _submitError = null;
    });
    try {
      final raw = await _service.submitAnswer(unit.id, payload);
      if (!mounted || gen != _submitGen) return;
      final previous = _sessionVerdicts[unit.id];
      final result = raw.replayed && previous != null
          ? SentenceAnswerVerdict(
              correct: raw.correct,
              firstTry: raw.firstTry,
              replayed: raw.replayed,
              vietnameseMeaning:
                  raw.vietnameseMeaning ?? previous.vietnameseMeaning,
              signGloss: raw.signGloss ?? previous.signGloss,
            )
          : raw;
      _submittedExerciseIds.add(exercise.exerciseId);
      setState(() {
        _verdict = result;
        if (widget.reviewOnly) {
          _sessionVerdicts[unit.id] = result;
          if (result.correct) {
            _completedReviews[unit.id] = result;
          }
        }
        _pendingSubmission = null;
        _submitting = false;
        if (!result.replayed) {
          _tally = _tally.record(result);
        }
      });
      unawaited(_loadUnits(silent: true));
      if (widget.reviewOnly && widget.fromTodayReview) {
        unawaited(_refreshTodayQueue());
      }
    } catch (error) {
      if (!mounted || gen != _submitGen) return;
      final info = classifySentenceError(error, exerciseContext: true);
      setState(() {
        _submitError = info;
        _submitting = false;
        if (info.retryable && !info.restartExercise) {
          // Preserve exact payload for safe idempotent retry (network/429).
          _pendingSubmission = _PendingSubmission(
            unitId: unit.id,
            exerciseId: exercise.exerciseId,
            payload: payload,
          );
        } else {
          _pendingSubmission = null;
          if (info.restartExercise) {
            _exerciseCache.remove(key);
          }
        }
      });
      if (info.reloadUnits) {
        unawaited(_loadUnits(silent: false, invalidateExercise: true));
      }
    }
  }

  void _handleSubmitWatch() {
    final unit = _activeUnit;
    final exercise = _activeExercise;
    if (unit == null ||
        exercise == null ||
        exercise.type != SentenceExerciseType.watchAndPickMeaning) {
      return;
    }
    if (_selectedChoiceId.isEmpty || _submitting || _verdict != null) return;
    if (isExerciseExpired(exercise)) {
      _exerciseCache.remove(_cacheKey(unit.id, exercise.type));
      setState(() {
        _submitError = SentenceErrorInfo(
          kind: SentenceErrorKind.expired,
          message: context.l10n.learnThisQuestionAttemptExpiredAfter30Minutes,
          retryable: true,
          restartExercise: true,
        );
      });
      return;
    }
    unawaited(
      _executeSubmit(
        unit,
        exercise,
        WatchSentenceAnswer(
          exerciseId: exercise.exerciseId,
          choiceId: _selectedChoiceId,
        ),
      ),
    );
  }

  void _handleSubmitArrange() {
    final unit = _activeUnit;
    final exercise = _activeExercise;
    if (unit == null ||
        exercise == null ||
        exercise.type != SentenceExerciseType.arrangeSigns) {
      return;
    }
    if (!isCompleteArrangement(_arrangedIds, exercise.options) ||
        _submitting ||
        _verdict != null) {
      return;
    }
    if (isExerciseExpired(exercise)) {
      _exerciseCache.remove(_cacheKey(unit.id, exercise.type));
      setState(() {
        _submitError = SentenceErrorInfo(
          kind: SentenceErrorKind.expired,
          message: context.l10n.learnThisQuestionAttemptExpiredAfter30Minutes,
          retryable: true,
          restartExercise: true,
        );
      });
      return;
    }
    unawaited(
      _executeSubmit(
        unit,
        exercise,
        ArrangeSentenceAnswer(
          exerciseId: exercise.exerciseId,
          entryIds: _arrangedIds,
        ),
      ),
    );
  }

  Future<void> _openPracticeTopic() async {
    await pushAppRoute(context, '/learn/topic/$_normalizedTopicId?study=1');
    if (mounted) {
      unawaited(_loadUnits(silent: true));
      unawaited(_loadTopicContext());
    }
  }

  void _openWordList() {
    if (Navigator.canPop(context)) {
      Navigator.pop(context);
    } else {
      replaceAppRoute(
        context,
        _normalizedTopicId.isEmpty
            ? '/learn?tab=1'
            : '/learn/topic/$_normalizedTopicId',
      );
    }
  }

  Widget _buildTopSummaryBar(TopicSentencesData data) {
    final scheme = Theme.of(context).colorScheme;
    final s = data.summary;
    final batchTotalDue = data.totalDue ?? data.units.length;
    final hasOverflow = widget.reviewOnly && batchTotalDue > data.units.length;
    final batchLimit = data.batchLimit ?? ReviewQueue.sentenceBatchLimit;
    final todayQueue = _todayQueue;
    final fraction = widget.reviewOnly
        ? (s.total > 0 ? (_tally.answered / s.total).clamp(0.0, 1.0) : 0.0)
        : (s.total > 0 ? (s.meaningCorrect / s.total).clamp(0.0, 1.0) : 0.0);
    return AppCard(
      key: const ValueKey('sentence-top-stats'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 10,
            runSpacing: 6,
            children: [
              Text(
                widget.fromTodayReview
                    ? context.l10n.learnTodaySReviewSentences
                    : _topicName,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                widget.reviewOnly
                    ? context.l10n.learnThisBatchP0P1SentencesReviewedP2(
                        s.total,
                        hasOverflow ? '/$batchTotalDue' : '',
                        _tally.correct,
                        _tally.answered,
                      )
                    : context.l10n.learnUnderstoodP0P1SentencesUnlockedP2P3(
                        s.meaningCorrect,
                        s.total,
                        s.unlocked,
                        s.total,
                      ),
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
          if (widget.reviewOnly && (widget.fromTodayReview || hasOverflow)) ...[
            const SizedBox(height: 8),
            Container(
              key: const ValueKey('sentence-today-context'),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: _dailyGoalReached
                    ? scheme.errorContainer.withValues(alpha: .4)
                    : scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: _dailyGoalReached
                      ? scheme.error
                      : scheme.outlineVariant,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (todayQueue != null)
                    Text(
                      _dailyGoalReached
                          ? context.l10n.learnTodaySReviewGoalReachedP0P1(
                              todayQueue.reviewedToday ?? 0,
                              todayQueue.dailyLimit ?? 0,
                            )
                          : todayQueue.reviewedToday != null &&
                                todayQueue.dailyLimit != null
                          ? context.l10n.learnTodaySReviewP0P1P2Attempts(
                              todayQueue.reviewedToday!,
                              todayQueue.dailyLimit!,
                              todayQueue.remaining ?? 0,
                            )
                          : context.l10n.learnTodaySReviewDueSentenceQueue,
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: _dailyGoalReached
                            ? scheme.error
                            : scheme.onSurface,
                      ),
                    ),
                  if (hasOverflow)
                    Text(
                      key: const ValueKey('sentence-batch-overflow-note'),
                      context.l10n.learnThisBatchP0P1DueSentencesUp(
                        data.units.length,
                        batchTotalDue,
                        batchLimit,
                      ),
                      style: TextStyle(
                        fontSize: 12.5,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 10),
          Semantics(
            label: widget.reviewOnly
                ? context.l10n.learnReviewedP0OfP1SentencesInThis(
                    _tally.answered,
                    s.total,
                  )
                : context.l10n.learnUnderstoodP0OfP1SentenceLessonsUnlocked(
                    s.meaningCorrect,
                    s.total,
                    s.unlocked,
                    s.total,
                  ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                value: fraction,
                minHeight: 7,
                backgroundColor: scheme.outlineVariant.withValues(alpha: .4),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildUnitHeader(SentenceUnitItem unit) {
    final scheme = Theme.of(context).colorScheme;
    final success = sentenceSuccessColor(context);
    final warning = sentenceWarningColor(context);
    final Widget statusBadge;
    if (unit.locked) {
      statusBadge = SentenceStatusPill(
        key: const ValueKey('sentence-status-badge'),
        label: context.l10n.learnLocked,
        color: warning,
        icon: Icons.lock_outline_rounded,
      );
    } else if (unit.progress?.meaningCorrect == true) {
      statusBadge = SentenceStatusPill(
        key: const ValueKey('sentence-status-badge'),
        label: context.l10n.learnUnderstood,
        color: success,
        icon: Icons.check_circle_outline_rounded,
      );
    } else if (unit.progress?.seen == true) {
      statusBadge = SentenceStatusPill(
        key: const ValueKey('sentence-status-badge'),
        label: context.l10n.learnLearning,
        color: scheme.onSurfaceVariant,
      );
    } else {
      statusBadge = SentenceStatusPill(
        key: const ValueKey('sentence-status-badge'),
        label: context.l10n.learnNotStudied,
        color: scheme.onSurfaceVariant,
      );
    }

    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 10,
      runSpacing: 8,
      children: [
        Semantics(header: true, child: Heading(unit.title, size: 20)),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            SentenceStatusPill(label: unit.type.label, color: scheme.primary),
            statusBadge,
          ],
        ),
      ],
    );
  }

  Widget _buildModeSwitcher(SentenceUnitItem unit) {
    if (unit.availableExerciseTypes.length <= 1) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final mode in unit.availableExerciseTypes)
            ChoiceChip(
              key: ValueKey('sentence-mode-${mode.apiValue}'),
              materialTapTargetSize: MaterialTapTargetSize.padded,
              label: Text(mode.label),
              selected: _activeMode == mode,
              onSelected: _exerciseBusy || _submitting
                  ? null
                  : (_) => _switchMode(mode),
            ),
        ],
      ),
    );
  }

  Widget _buildWatchQuestion(SentenceExerciseData exercise) {
    final scheme = Theme.of(context).colorScheme;
    final success = sentenceSuccessColor(context);
    final danger = sentenceDangerColor(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final lockedControls =
        _submitting || _verdict != null || _pendingSubmission != null;

    return AppCard(
      key: const ValueKey('sentence-watch-question'),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Heading(
              context.l10n.learnChooseTheCorrectVietnameseMeaningOfThe,
              size: 17,
            ),
          ),
          const SizedBox(height: 12),
          for (var i = 0; i < exercise.options.length; i++) ...[
            Builder(
              builder: (context) {
                final opt = exercise.options[i];
                final isSelected = _selectedChoiceId == opt.id;
                final showCorrect =
                    _verdict != null && isSelected && _verdict!.correct;
                final showWrong =
                    _verdict != null && isSelected && !_verdict!.correct;
                final Color borderColor;
                final Color bgColor;
                if (showCorrect) {
                  borderColor = success;
                  bgColor = success.withValues(alpha: dark ? .18 : .10);
                } else if (showWrong) {
                  borderColor = danger;
                  bgColor = danger.withValues(alpha: dark ? .18 : .10);
                } else if (isSelected) {
                  borderColor = scheme.primary;
                  bgColor = scheme.primaryContainer;
                } else {
                  borderColor = scheme.outlineVariant;
                  bgColor = scheme.surfaceContainerLow;
                }
                final keyText = i < _optionLetters.length
                    ? _optionLetters[i]
                    : '${i + 1}';

                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Semantics(
                    button: true,
                    selected: isSelected,
                    enabled: !lockedControls,
                    excludeSemantics: true,
                    label: context.l10n.learnAnswerP0P1P2(
                      keyText,
                      opt.text,
                      showCorrect
                          ? context.l10n.learnCorrectAnswer2
                          : showWrong
                          ? context.l10n.learnNotCorrectYet2
                          : '',
                    ),
                    child: Material(
                      color: bgColor,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(
                          color: borderColor,
                          width: isSelected ? 2 : 1,
                        ),
                      ),
                      child: InkWell(
                        key: ValueKey('sentence-option-$i'),
                        borderRadius: BorderRadius.circular(14),
                        onTap: lockedControls
                            ? null
                            : () => setState(() => _selectedChoiceId = opt.id),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 52),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 12,
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 30,
                                  height: 30,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: isSelected
                                        ? (showCorrect
                                              ? success
                                              : showWrong
                                              ? danger
                                              : scheme.primary)
                                        : scheme.surface,
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Text(
                                    keyText,
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                      color: isSelected
                                          ? scheme.onPrimary
                                          : scheme.onSurface,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Text(
                                    opt.text,
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: isSelected
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                      color: showCorrect
                                          ? success
                                          : showWrong
                                          ? danger
                                          : isSelected
                                          ? scheme.onPrimaryContainer
                                          : scheme.onSurface,
                                    ),
                                  ),
                                ),
                                if (showCorrect) ...[
                                  const SizedBox(width: 8),
                                  ExcludeSemantics(
                                    child: Icon(
                                      Icons.check_circle_outline_rounded,
                                      color: success,
                                      size: 20,
                                    ),
                                  ),
                                ],
                                if (showWrong) ...[
                                  const SizedBox(width: 8),
                                  ExcludeSemantics(
                                    child: Icon(
                                      Icons.cancel_outlined,
                                      color: danger,
                                      size: 20,
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ],
          if (_verdict == null && _pendingSubmission == null) ...[
            const SizedBox(height: 4),
            Text(
              context.l10n.learnEachAttemptCanBeSubmittedOnceYou,
              style: TextStyle(
                fontSize: 12,
                height: 1.4,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              key: const ValueKey('sentence-submit-btn'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(
                  horizontal: 18,
                  vertical: 12,
                ),
              ),
              onPressed: _selectedChoiceId.isEmpty || _submitting
                  ? null
                  : _handleSubmitWatch,
              child: Text(
                _submitting
                    ? context.l10n.learnCheckingAnswer
                    : context.l10n.learnCheckAnswer,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildArrangeQuestion(SentenceExerciseData exercise) {
    final scheme = Theme.of(context).colorScheme;
    final lockedControls =
        _submitting || _verdict != null || _pendingSubmission != null;
    final labelMap = {for (final opt in exercise.options) opt.id: opt.text};
    final remaining = exercise.options
        .where((opt) => !_arrangedIds.contains(opt.id))
        .toList();
    final complete = isCompleteArrangement(_arrangedIds, exercise.options);

    return AppCard(
      key: const ValueKey('sentence-arrange-question'),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 6,
            children: [
              Semantics(
                header: true,
                child: Heading(
                  context.l10n.learnArrangeTheSignsInTheCorrectOrder,
                  size: 17,
                ),
              ),
              Text(
                context.l10n.learnArrangedP0P1Cards(
                  _arrangedIds.length,
                  exercise.options.length,
                ),
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: _arrangedIds.isEmpty
                ? Text(
                    context.l10n.learnSelectSignCardsBelowToBuildThe,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.45,
                      color: scheme.onSurfaceVariant,
                    ),
                  )
                : Column(
                    children: [
                      for (var i = 0; i < _arrangedIds.length; i++) ...[
                        if (i > 0) const SizedBox(height: 8),
                        LayoutBuilder(
                          builder: (context, constraints) {
                            final itemLabel =
                                labelMap[_arrangedIds[i]] ?? _arrangedIds[i];
                            final compact =
                                constraints.maxWidth < 340 ||
                                MediaQuery.textScalerOf(context).scale(1) >=
                                    1.5;
                            final titleRow = Semantics(
                              label: context.l10n.learnPositionP0P1(
                                i + 1,
                                itemLabel,
                              ),
                              excludeSemantics: true,
                              child: Row(
                                children: [
                                  Container(
                                    width: 26,
                                    height: 26,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: scheme.primaryContainer,
                                      shape: BoxShape.circle,
                                    ),
                                    child: Text(
                                      '${i + 1}',
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w800,
                                        color: scheme.onPrimaryContainer,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Text(
                                      itemLabel,
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            );
                            final actions = Wrap(
                              spacing: 2,
                              runSpacing: 2,
                              children: [
                                IconButton(
                                  key: ValueKey('sentence-arrange-up-$i'),
                                  tooltip: context.l10n.learnMoveP0Earlier(
                                    itemLabel,
                                  ),
                                  constraints: const BoxConstraints(
                                    minWidth: 48,
                                    minHeight: 48,
                                  ),
                                  onPressed: lockedControls || i == 0
                                      ? null
                                      : () => setState(() {
                                          _arrangedIds = moveArrangedItem(
                                            _arrangedIds,
                                            i,
                                            -1,
                                          );
                                          _arrangeAnnouncement = context.l10n
                                              .learnMovedP0ToPositionP1(
                                                itemLabel,
                                                i,
                                              );
                                        }),
                                  icon: const Icon(Icons.keyboard_arrow_up),
                                ),
                                IconButton(
                                  key: ValueKey('sentence-arrange-down-$i'),
                                  tooltip: context.l10n.learnMoveP0Later(
                                    itemLabel,
                                  ),
                                  constraints: const BoxConstraints(
                                    minWidth: 48,
                                    minHeight: 48,
                                  ),
                                  onPressed:
                                      lockedControls ||
                                          i == _arrangedIds.length - 1
                                      ? null
                                      : () => setState(() {
                                          _arrangedIds = moveArrangedItem(
                                            _arrangedIds,
                                            i,
                                            1,
                                          );
                                          _arrangeAnnouncement = context.l10n
                                              .learnMovedP0ToPositionP1Variant2(
                                                itemLabel,
                                                i + 2,
                                              );
                                        }),
                                  icon: const Icon(Icons.keyboard_arrow_down),
                                ),
                                IconButton(
                                  key: ValueKey('sentence-arrange-remove-$i'),
                                  tooltip: context.l10n
                                      .learnRemoveP0FromTheSequence(itemLabel),
                                  constraints: const BoxConstraints(
                                    minWidth: 48,
                                    minHeight: 48,
                                  ),
                                  onPressed: lockedControls
                                      ? null
                                      : () => setState(() {
                                          _arrangedIds = _arrangedIds
                                              .where(
                                                (id) => id != _arrangedIds[i],
                                              )
                                              .toList();
                                          _arrangeAnnouncement = context.l10n
                                              .learnRemovedP0FromTheSequence(
                                                itemLabel,
                                              );
                                        }),
                                  icon: const Icon(Icons.close, size: 18),
                                ),
                              ],
                            );
                            return Container(
                              key: ValueKey('sentence-arranged-$i'),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 6,
                              ),
                              decoration: BoxDecoration(
                                color: scheme.surface,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: scheme.outlineVariant,
                                ),
                              ),
                              child: compact
                                  ? Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        titleRow,
                                        const SizedBox(height: 4),
                                        Align(
                                          alignment: Alignment.centerRight,
                                          child: actions,
                                        ),
                                      ],
                                    )
                                  : Row(
                                      children: [
                                        Expanded(child: titleRow),
                                        actions,
                                      ],
                                    ),
                            );
                          },
                        ),
                      ],
                    ],
                  ),
          ),
          if (_arrangeAnnouncement != null)
            Semantics(
              liveRegion: true,
              label: _arrangeAnnouncement,
              child: const SizedBox.shrink(),
            ),
          if (remaining.isNotEmpty) ...[
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final opt in remaining)
                  OutlinedButton(
                    key: ValueKey('sentence-bank-${opt.id}'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                    ),
                    onPressed: lockedControls
                        ? null
                        : () => setState(() {
                            _arrangedIds = [..._arrangedIds, opt.id];
                            _arrangeAnnouncement = context.l10n
                                .learnAddedP0AtPositionP1(
                                  opt.text,
                                  _arrangedIds.length,
                                );
                          }),
                    child: Text(opt.text),
                  ),
              ],
            ),
          ],
          if (_verdict == null && _pendingSubmission == null) ...[
            const SizedBox(height: 14),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: _arrangedIds.isEmpty || _submitting
                      ? null
                      : () => setState(() {
                          _arrangedIds = const [];
                          _arrangeAnnouncement = context
                              .l10n
                              .learnClearedTheEntireSequenceToStartAgain;
                        }),
                  child: Text(context.l10n.learnReorder),
                ),
                FilledButton(
                  key: const ValueKey('sentence-arrange-submit-btn'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 18,
                      vertical: 12,
                    ),
                  ),
                  onPressed: !complete || _submitting
                      ? null
                      : _handleSubmitArrange,
                  child: Text(
                    _submitting
                        ? context.l10n.learnCheckingSequence
                        : context.l10n.learnCheckSequence,
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildSubmitErrorBanner(SentenceUnitItem unit) {
    final err = _submitError;
    if (err == null) return const SizedBox.shrink();
    final pending = _pendingSubmission;
    final exercise = _activeExercise;
    return Semantics(
      liveRegion: true,
      child: AppCard(
        key: const ValueKey('sentence-submit-error'),
        padding: const EdgeInsets.all(14),
        borderColor: sentenceDangerColor(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Notice(sentenceErrorMessage(context, err)),
            const SizedBox(height: 10),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                if (pending != null && exercise != null)
                  FilledButton(
                    key: const ValueKey('sentence-retry-same-payload-btn'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _submitting
                        ? null
                        : () => unawaited(
                            _executeSubmit(unit, exercise, pending.payload),
                          ),
                    child: Text(context.l10n.learnResendSelectedAnswer),
                  ),
                if (err.restartExercise || pending != null)
                  OutlinedButton(
                    key: const ValueKey('sentence-new-exercise-btn'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _exerciseBusy || _submitting
                        ? null
                        : () =>
                              unawaited(_startFreshExercise(unit, _activeMode)),
                    child: Text(context.l10n.learnCreateNewQuestionAttempt),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFeedbackCard(SentenceUnitItem unit, TopicSentencesData data) {
    final verdict = _verdict;
    if (verdict == null) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final tone = verdict.correct
        ? sentenceSuccessColor(context)
        : sentenceDangerColor(context);
    final firstTryWin = isFirstTryCorrectVerdict(verdict);
    final nextId = findNextUnlockedUnitId(data.units, unit.id);

    return Semantics(
      liveRegion: true,
      child: Container(
        key: const ValueKey('sentence-feedback'),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: tone.withValues(alpha: dark ? .14 : .08),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: tone.withValues(alpha: dark ? .5 : .35)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              runSpacing: 8,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    ExcludeSemantics(
                      child: Icon(
                        verdict.correct
                            ? Icons.check_circle_outline_rounded
                            : Icons.warning_amber_rounded,
                        color: tone,
                        size: 22,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        verdict.correct
                            ? context.l10n.learnCorrect
                            : context.l10n.learnNotCorrectYet,
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: tone,
                        ),
                      ),
                    ),
                  ],
                ),
                SentenceStatusPill(
                  key: const ValueKey('sentence-first-try-chip'),
                  label: firstTryWin
                      ? context.l10n.learnCorrectOnFirstAttempt
                      : context.l10n.learnFirstAttemptDidNotPass,
                  color: firstTryWin
                      ? sentenceSuccessColor(context)
                      : sentenceDangerColor(context),
                  icon: firstTryWin ? Icons.auto_awesome : null,
                ),
              ],
            ),
            if (context.l10n.localeName == 'en')
              Text(context.l10n.learnVslDisclaimer),
            if (verdict.vietnameseMeaning != null ||
                verdict.signGloss != null) ...[
              const SizedBox(height: 12),
              Container(
                key: const ValueKey('sentence-feedback-reveal'),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: scheme.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: scheme.outlineVariant),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (verdict.vietnameseMeaning != null) ...[
                      Text(
                        verdict.correct
                            ? context.l10n.learnVIETNAMESEMEANING
                            : context.l10n.learnCORRECTVIETNAMESEMEANING,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.4,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        verdict.vietnameseMeaning!,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                    if (verdict.signGloss != null) ...[
                      if (verdict.vietnameseMeaning != null)
                        const SizedBox(height: 10),
                      Text(
                        context.l10n.learnSIGNDESCRIPTIONVIETNAMESE,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.4,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        verdict.signGloss!,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
            if (verdict.replayed) ...[
              const SizedBox(height: 10),
              Text(
                context.l10n.learnTheServerAlreadyRecordedThisResultFrom,
                key: const ValueKey('sentence-replayed-note'),
                style: TextStyle(
                  fontSize: 13,
                  height: 1.4,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
            if (!verdict.correct) ...[
              const SizedBox(height: 10),
              Text(
                context.l10n.learnEachQuestionAttemptCanBeSubmittedOnce,
                style: TextStyle(
                  fontSize: 13,
                  height: 1.4,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
            const SizedBox(height: 14),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: verdict.correct
                  ? [
                      if (nextId != null)
                        FilledButton.icon(
                          key: const ValueKey('sentence-next-unit-btn'),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: () => _selectUnit(nextId),
                          icon: const Icon(
                            Icons.arrow_forward_rounded,
                            size: 18,
                          ),
                          label: Text(context.l10n.learnNextSentence),
                        )
                      else
                        FilledButton.icon(
                          key: const ValueKey('sentence-finish-btn'),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: () =>
                              setState(() => _showCompletion = true),
                          icon: const Icon(
                            Icons.arrow_forward_rounded,
                            size: 18,
                          ),
                          label: Text(
                            _dailyGoalReached
                                ? context
                                      .l10n
                                      .learnViewSummaryReturnToTodaySReview
                                : context.l10n.learnViewSummary,
                          ),
                        ),
                      OutlinedButton.icon(
                        key: const ValueKey('sentence-retry-new-btn'),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed:
                            _exerciseBusy ||
                                (widget.reviewOnly &&
                                    _completedReviews.containsKey(unit.id))
                            ? null
                            : () {
                                _sessionVerdicts.remove(unit.id);
                                unawaited(
                                  _startFreshExercise(unit, _activeMode),
                                );
                              },
                        icon: const Icon(Icons.replay_rounded, size: 18),
                        label: Text(
                          context.l10n.learnPractiseThisSentenceAgain,
                        ),
                      ),
                    ]
                  : [
                      FilledButton.icon(
                        key: const ValueKey('sentence-retry-new-btn'),
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed:
                            _exerciseBusy ||
                                (widget.reviewOnly &&
                                    _completedReviews.containsKey(unit.id))
                            ? null
                            : () {
                                _sessionVerdicts.remove(unit.id);
                                unawaited(
                                  _startFreshExercise(unit, _activeMode),
                                );
                              },
                        icon: const Icon(Icons.replay_rounded, size: 18),
                        label: Text(context.l10n.learnRetryWithANewAttempt),
                      ),
                      if (nextId != null)
                        OutlinedButton.icon(
                          key: const ValueKey('sentence-next-unit-btn'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: () => _selectUnit(nextId),
                          icon: const Icon(
                            Icons.arrow_forward_rounded,
                            size: 18,
                          ),
                          label: Text(context.l10n.learnGoToNextSentence),
                        )
                      else
                        OutlinedButton(
                          key: const ValueKey('sentence-finish-btn'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: () =>
                              setState(() => _showCompletion = true),
                          child: Text(
                            _dailyGoalReached
                                ? context
                                      .l10n
                                      .learnViewSummaryReturnToTodaySReview
                                : context.l10n.learnViewSummary,
                          ),
                        ),
                    ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildUnitListPanel(
    TopicSentencesData data,
    SentenceUnitItem activeUnit, {
    required bool collapsible,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final success = sentenceSuccessColor(context);
    final warning = sentenceWarningColor(context);
    final pct = data.summary.total > 0
        ? ((data.summary.meaningCorrect / data.summary.total) * 100).round()
        : 0;

    final listBody = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (context.l10n.localeName == 'en')
          Text(context.l10n.learnVietnameseContent),
        if (!collapsible) ...[
          Heading(context.l10n.learnTopicSentences, size: 16),
          const SizedBox(height: 4),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 8,
            runSpacing: 4,
            children: [
              Text(
                context.l10n.learnP0P1SentencesUnderstood(
                  data.summary.meaningCorrect,
                  data.summary.total,
                ),
                style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
              ),
              Text(
                '$pct%',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                  color: scheme.primary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
        ],
        ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 460),
          child: ListView.builder(
            shrinkWrap: true,
            primary: false,
            itemCount: data.units.length,
            itemBuilder: (context, index) {
              final unit = data.units[index];
              return Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Semantics(
                  button: true,
                  selected: unit.id == activeUnit.id,
                  excludeSemantics: true,
                  label: context.l10n.learnP0P1(
                    unit.title,
                    unit.locked
                        ? context.l10n.learnLocked2
                        : unit.progress?.meaningCorrect == true
                        ? context.l10n.learnUnderstood2
                        : '',
                  ),
                  child: Material(
                    color: unit.id == activeUnit.id
                        ? scheme.primaryContainer
                        : scheme.surfaceContainerLow,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(
                        color: unit.id == activeUnit.id
                            ? scheme.primary
                            : scheme.outlineVariant,
                        width: unit.id == activeUnit.id ? 1.5 : 1,
                      ),
                    ),
                    child: InkWell(
                      key: ValueKey('sentence-unit-row-${unit.order}'),
                      borderRadius: BorderRadius.circular(12),
                      onTap: () => _selectUnit(unit.id),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 48),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 10,
                          ),
                          child: Row(
                            children: [
                              Text(
                                unit.order.toString().padLeft(2, '0'),
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                  color: unit.id == activeUnit.id
                                      ? scheme.onPrimaryContainer
                                      : scheme.onSurfaceVariant,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  unit.title,
                                  style: TextStyle(
                                    fontSize: 14,
                                    fontWeight: unit.id == activeUnit.id
                                        ? FontWeight.w700
                                        : FontWeight.w500,
                                    color: unit.id == activeUnit.id
                                        ? scheme.onPrimaryContainer
                                        : scheme.onSurface,
                                  ),
                                ),
                              ),
                              if (unit.locked)
                                SentenceStatusPill(
                                  label: context.l10n.learnLockedVariant2,
                                  color: warning,
                                )
                              else if (unit.progress?.meaningCorrect == true)
                                SentenceStatusPill(
                                  label: context.l10n.learnUnderstood,
                                  color: success,
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        if (data.summary.unlocked > 0 &&
            data.summary.meaningCorrect >= data.summary.unlocked) ...[
          const SizedBox(height: 6),
          OutlinedButton.icon(
            key: const ValueKey('sentence-sidebar-summary-btn'),
            style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => setState(() => _showCompletion = true),
            icon: const Icon(Icons.emoji_events_outlined, size: 18),
            label: Text(context.l10n.learnViewSummary),
          ),
        ],
      ],
    );

    if (!collapsible) {
      return AppCard(padding: const EdgeInsets.all(14), child: listBody);
    }

    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            button: true,
            toggled: _mobileListOpen,
            child: InkWell(
              key: const ValueKey('sentence-mobile-list-toggle'),
              borderRadius: BorderRadius.circular(18),
              onTap: () => setState(() => _mobileListOpen = !_mobileListOpen),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 52),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  child: Row(
                    children: [
                      const ExcludeSemantics(
                        child: Icon(Icons.checklist_rounded, size: 20),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          context.l10n.learnSentenceListP0P1Understood(
                            data.summary.meaningCorrect,
                            data.summary.total,
                          ),
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      ExcludeSemantics(
                        child: Icon(
                          _mobileListOpen
                              ? Icons.keyboard_arrow_up
                              : Icons.keyboard_arrow_down,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (_mobileListOpen)
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
              child: listBody,
            ),
        ],
      ),
    );
  }

  Widget _buildMainUnitColumn(TopicSentencesData data, SentenceUnitItem unit) {
    final exercise = _activeExercise;
    final videoUrl = exercise?.videoUrl ?? unit.videoUrl;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildUnitHeader(unit),
        if (unit.locked) ...[
          const SizedBox(height: 14),
          LockedSentencePanel(
            unit: unit,
            enrolled: _enrolled,
            learningWords: _learningWords,
            learningTotal: _learningTotal,
            onPracticeTopic: _openPracticeTopic,
            onOpenWordList: _openWordList,
            onOpenWord: (word) => showLearningWord(context, word),
          ),
        ] else ...[
          _buildModeSwitcher(unit),
          if (videoUrl != null) ...[
            const SizedBox(height: 14),
            SentenceVideoPlayer(
              key: ValueKey(videoUrl),
              videoUrl: videoUrl,
              title: unit.title,
              attribution: unit.attribution,
              license: unit.license,
            ),
          ],
          if (unit.availableExerciseTypes.isEmpty) ...[
            const SizedBox(height: 14),
            AppCard(
              key: const ValueKey('sentence-no-exercise'),
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Heading(
                    context.l10n.learnUnableToCreateAMultipleChoiceQuestion,
                    size: 16,
                  ),
                  SizedBox(height: 6),
                  BodyText(
                    context.l10n.learnThisTopicNeeds4PublishedSentencesWith,
                  ),
                ],
              ),
            ),
          ],
          if (_exerciseBusy) ...[
            const SizedBox(height: 14),
            AppCard(
              padding: EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  LinearProgressIndicator(),
                  SizedBox(height: 10),
                  BodyText(context.l10n.learnCreatingQuestionAttempt),
                ],
              ),
            ),
          ],
          if (_exerciseError != null && !_exerciseBusy) ...[
            const SizedBox(height: 14),
            Semantics(
              liveRegion: true,
              child: AppCard(
                key: const ValueKey('sentence-exercise-error'),
                padding: const EdgeInsets.all(14),
                borderColor: sentenceDangerColor(context),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Notice(sentenceErrorMessage(context, _exerciseError!)),
                    if (_exerciseError!.retryable) ...[
                      const SizedBox(height: 10),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: () =>
                              unawaited(_startFreshExercise(unit, _activeMode)),
                          child: Text(context.l10n.learnRetryCreatingQuestion),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
          if (!_exerciseBusy &&
              exercise != null &&
              exercise.type == SentenceExerciseType.watchAndPickMeaning) ...[
            const SizedBox(height: 14),
            _buildWatchQuestion(exercise),
          ],
          if (!_exerciseBusy &&
              exercise != null &&
              exercise.type == SentenceExerciseType.arrangeSigns) ...[
            const SizedBox(height: 14),
            _buildArrangeQuestion(exercise),
          ],
          if (_submitError != null) ...[
            const SizedBox(height: 14),
            _buildSubmitErrorBanner(unit),
          ],
          if (_verdict != null) ...[
            const SizedBox(height: 14),
            _buildFeedbackCard(unit, data),
          ],
        ],
        if (unit.reviewStatus == 'NEEDS_EXPERT_REVIEW' ||
            unit.attribution?.isNotEmpty == true ||
            unit.source?.isNotEmpty == true ||
            unit.license?.isNotEmpty == true) ...[
          const SizedBox(height: 12),
          SentencePublicationNotice(unit: unit),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!_validTopicId) {
      return AppPage(
        title: widget.reviewOnly
            ? context.l10n.learnSentenceReview
            : context.l10n.learnTopicSentences,
        child: EmptyView(
          title: context.l10n.learnTopicNotFound,
          description: context.l10n.learnInvalidSentenceLessonLink,
          icon: Icons.error_outline_rounded,
          action: FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => openRoot(context, '/learn?tab=0'),
            child: Text(context.l10n.learnBackToDictionary),
          ),
        ),
      );
    }

    final data = _data;
    Widget body;

    if (_loading && data == null) {
      body = ListView(
        padding: pageInsets(context),
        children: const [LearningLoadingSkeleton(rows: 3)],
      );
    } else if (_loadError != null && data == null) {
      body = ListView(
        padding: pageInsets(context),
        children: [
          AppCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(
                  liveRegion: true,
                  child: Notice(sentenceErrorMessage(context, _loadError!)),
                ),
                const SizedBox(height: 12),
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () => unawaited(_loadUnits(silent: false)),
                  icon: const Icon(Icons.refresh, size: 18),
                  label: Text(context.l10n.retry),
                ),
              ],
            ),
          ),
        ],
      );
    } else if (data != null && data.units.isEmpty) {
      body = ListView(
        padding: pageInsets(context),
        children: [
          EmptyView(
            key: const ValueKey('sentence-empty'),
            title: widget.reviewOnly
                ? context.l10n.learnNoSentencesDueForReview
                : context.l10n.learnThisTopicHasNoPublishedSentenceLessons,
            description: widget.fromTodayReview
                ? context.l10n.learnNoSentenceLessonsRemainDueInThe
                : context.l10n.learnSentenceLessonsAppearOnceARealSigner,
            icon: Icons.chat_bubble_outline_rounded,
            action: FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: _openWordList,
              child: Text(
                widget.fromTodayReview
                    ? context.l10n.learnBackToTodaySReview
                    : context.l10n.learnBackToWordList,
              ),
            ),
          ),
        ],
      );
    } else if (data != null && _showCompletion) {
      body = SingleChildScrollView(
        controller: _scroll,
        padding: pageInsets(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _buildTopSummaryBar(data),
            const SizedBox(height: 16),
            SentenceCompletionView(
              topicName: _topicName,
              data: data,
              tally: _tally,
              reviewOnly: widget.reviewOnly,
              fromTodayReview: widget.fromTodayReview,
              todayQueue: _todayQueue,
              onRestart: () {
                if (widget.reviewOnly) {
                  _exerciseCache.clear();
                  setState(() {
                    _showCompletion = false;
                    _verdict = null;
                    _tally = const SentenceSessionTally();
                  });
                  unawaited(_loadUnits(silent: false));
                  return;
                }
                _exerciseCache.clear();
                setState(() {
                  _showCompletion = false;
                  _tally = const SentenceSessionTally();
                });
                final firstUnlocked = data.units
                    .where((u) => !u.locked)
                    .firstOrNull;
                if (firstUnlocked != null) {
                  _selectUnit(firstUnlocked.id);
                }
              },
              onSelectUnit: _selectUnit,
              onBackToTopic: _openWordList,
              onExploreDictionary: () => openRoot(context, '/learn?tab=0'),
            ),
          ],
        ),
      );
    } else if (data != null && _activeUnit != null) {
      final activeUnit = _activeUnit!;
      body = LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 840;
          return SingleChildScrollView(
            controller: _scroll,
            padding: pageInsets(context),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _buildTopSummaryBar(data),
                const SizedBox(height: 16),
                if (wide)
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: _buildMainUnitColumn(data, activeUnit)),
                      const SizedBox(width: 18),
                      SizedBox(
                        width: 280,
                        child: _buildUnitListPanel(
                          data,
                          activeUnit,
                          collapsible: false,
                        ),
                      ),
                    ],
                  )
                else ...[
                  _buildUnitListPanel(data, activeUnit, collapsible: true),
                  const SizedBox(height: 14),
                  _buildMainUnitColumn(data, activeUnit),
                ],
              ],
            ),
          );
        },
      );
    } else {
      body = ListView(
        padding: pageInsets(context),
        children: [
          EmptyView(
            title: context.l10n.learnNoSentenceLessonDataYet,
            description: context.l10n.learnTryReloadingInAFewMinutes,
          ),
        ],
      );
    }

    if (_loadError != null && data != null) {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            liveRegion: true,
            child: Notice(sentenceErrorMessage(context, _loadError!)),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: FilledButton(
              key: const ValueKey('sentence-load-retry'),
              onPressed: _loading
                  ? null
                  : () => unawaited(_loadUnits(silent: false)),
              child: Text(context.l10n.retry),
            ),
          ),
          Expanded(child: body),
        ],
      );
    }
    return PopScope<Object?>(
      canPop: !_submitting,
      child: AppPage(
        title: widget.reviewOnly
            ? context.l10n.learnSentenceReview
            : context.l10n.learnTopicSentences,
        contentMaxWidth: 1080,
        scroll: false,
        padding: EdgeInsets.zero,
        backEnabled: !_submitting,
        actions: [
          IconButton(
            tooltip: context.l10n.refresh,
            onPressed: _loading || _exerciseBusy || _submitting
                ? null
                : () => unawaited(_loadUnits(silent: false)),
            icon: const Icon(Icons.refresh),
          ),
        ],
        child: body,
      ),
    );
  }
}
