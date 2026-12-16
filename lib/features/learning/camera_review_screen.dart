import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/navigation.dart';
import '../../l10n/l10n.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/landmark_frame.dart';
import 'camera_review_model.dart';
import 'camera_review_widgets.dart';
import 'learning_localizations.dart';
import 'learning_notebook_models.dart';

const _defaultReviewCameraPolicy = CameraPolicy(
  enabled: true,
  requiredForProgress: false,
  scoreThreshold: 0.50,
  qualityThreshold: 0.80,
  scorerVersion: 'landmark-dtw-v2',
  bypassReasons: cameraBypassReasons,
);

/// Section B: Topic review using on-device camera template matching
/// (no ai_service, no multiple choice, no typing). Falls back to
/// self-assessed recall whenever camera, permission, or template is missing.
class CameraRecallReviewScreen extends StatefulWidget {
  const CameraRecallReviewScreen({
    super.key,
    required this.quizId,
    this.todayReview = false,
    this.landmarkSourceFactory,
  });

  final String quizId;
  final bool todayReview;
  final LandmarkSource Function()? landmarkSourceFactory;

  @override
  State<CameraRecallReviewScreen> createState() =>
      _CameraRecallReviewScreenState();
}

class _CameraRecallReviewScreenState extends State<CameraRecallReviewScreen> {
  final _scroll = ScrollController();
  LearningService get _service => context.read<LearningService>();

  LearningRecord? _quiz;
  CameraPolicy _policy = _defaultReviewCameraPolicy;
  List<CameraReviewWord> _words = const [];
  final Map<int, WordReviewOutcome> _outcomes = {};
  int _index = 0;
  ReviewStage _stage = ReviewStage.prepare;
  bool _loading = true;
  bool _busy = false;
  bool _cameraAvailable = true;
  bool _permissionDenied = false;
  bool _userForcedSelfCheck = false;
  bool _completed = false;
  String? _error;

  bool get _isCameraQuiz => _quiz?['kind'] == 'CAMERA';
  bool get _isRecallQuiz => _quiz?['kind'] == 'VIDEO_RECALL';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_load());
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final quiz = await _service.quiz(widget.quizId);
      if (!mounted) return;
      CameraPolicy policy = _defaultReviewCameraPolicy;
      try {
        policy = await _service.getCameraPolicy();
      } catch (_) {}
      if (!mounted) return;

      final rawQuestions = (quiz['questions'] as List? ?? [])
          .map((q) => LearningRecord.from(q as Map))
          .toList(growable: false);
      final topicIds = <String>{
        if (quiz['topicId'] is String && '${quiz['topicId']}'.isNotEmpty)
          '${quiz['topicId']}',
        for (final q in rawQuestions)
          if (q['topicId'] is String && '${q['topicId']}'.isNotEmpty)
            '${q['topicId']}',
      };
      final topicWords = <String, LearningRecord>{};
      for (final topicId in topicIds) {
        topicWords.addAll(await loadTopicWordsMap(_service, topicId));
      }
      if (!mounted) return;

      final fallbackTopicId = '${quiz['topicId'] ?? ''}';
      final enriched = rawQuestions
          .map((q) {
            final base = CameraReviewWord.fromRecord(
              q,
              fallbackTopicId: fallbackTopicId,
            );
            return base.mergeWith(topicWords[base.entryId.toLowerCase()]);
          })
          .toList(growable: false);

      setState(() {
        _quiz = quiz;
        _policy = policy;
        _cameraAvailable = policy.enabled;
        _words = enriched;
        _completed = quiz['status'] == 'COMPLETED';
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = learningError(
          context,
          e,
          fallback: context.l10n.learnUnableToLoadReviewPleaseTryAgain,
        );
        _loading = false;
      });
    }
  }

  ({WordCheckMode mode, SelfCheckFallbackReason? reason}) _resolveMode(
    CameraReviewWord word,
  ) {
    if (_userForcedSelfCheck) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.userSelected,
      );
    }
    if (_permissionDenied) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.permissionDenied,
      );
    }
    if (!_cameraAvailable) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noCamera,
      );
    }
    if (!word.hasTemplate(_policy)) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noTemplate,
      );
    }
    return (mode: WordCheckMode.camera, reason: null);
  }

  Future<void> _recordOutcome(WordReviewOutcome outcome) async {
    setState(() {
      _outcomes[_index] = outcome;
      _stage = ReviewStage.result;
      _busy = true;
      _error = null;
    });
    try {
      if (_isCameraQuiz) {
        final updated = await _service.saveQuizCapture(
          widget.quizId,
          entryId: outcome.word.entryId,
          recognizedLabel: outcome.passed ? outcome.word.word : '',
        );
        if (mounted) _quiz = updated;
      } else if (_isRecallQuiz) {
        final updated = await _service.checkQuizAnswer(
          widget.quizId,
          outcome.word.entryId,
          outcome.passed ? outcome.word.word : '',
          skip: !outcome.passed,
        );
        if (mounted) _quiz = updated;
      }
    } catch (e) {
      if (mounted) {
        setState(
          () => _error = learningError(
            context,
            e,
            fallback: context.l10n.learnUnableToSaveTheCameraResult,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _advance() async {
    if (_busy) return;
    if (_index + 1 < _words.length) {
      setState(() {
        _index++;
        _stage = ReviewStage.prepare;
        _userForcedSelfCheck = false;
        _error = null;
      });
      if (_scroll.hasClients) _scroll.jumpTo(0);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final submitted = await _service.submitQuiz(widget.quizId);
      if (!mounted) return;
      setState(() {
        _quiz = submitted;
        _completed = true;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = learningError(
          context,
          e,
          fallback: context.l10n.learnUnableToFinishReview,
        );
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<CameraReviewWord> get _missedWords {
    final seen = <String>{};
    final list = <CameraReviewWord>[];
    for (var i = 0; i < _words.length; i++) {
      final outcome = _outcomes[i];
      if (outcome != null && !outcome.passed && seen.add(_words[i].entryId)) {
        list.add(_words[i]);
      }
    }
    return list;
  }

  void _finishScreen() {
    if (Navigator.of(context).canPop()) {
      Navigator.pop(context);
    } else if (widget.todayReview) {
      replaceAppRoute(context, '/learn');
    } else {
      replaceAppRoute(context, '/learn/topic/${_quiz?['topicId']}?stage=REVIEW');
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final passedCount = _outcomes.values.where((o) => o.passed).length;

    return AppPage(
      title: context.l10n.learnReviewWithCamera,
      contentMaxWidth: 680,
      scroll: false,
      padding: EdgeInsets.zero,
      child: SingleChildScrollView(
        controller: _scroll,
        padding: pageInsets(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: LinearProgressIndicator(),
              )
            else if (_quiz == null && _error != null) ...[
              Notice(_error!),
              const SizedBox(height: 12),
              FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: _load,
                child: Text(context.l10n.retry),
              ),
            ] else if (_completed) ...[
              CameraReviewSummaryCard(
                title: context.l10n.learnReviewResults,
                passedCount: passedCount,
                totalCount: _words.length,
                wordsToRetry: _missedWords,
                primaryLabel: widget.todayReview
                    ? context.l10n.learnBackToTodaySReview
                    : context.l10n.learnBackToTopic,
                onPrimary: _finishScreen,
                extraContent: _quiz?['result'] is Map
                    ? Text(
                        context.l10n.learnP010Points(
                          (_quiz!['result'] as Map)['score'] ?? 0,
                        ),
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: scheme.primary,
                        ),
                      )
                    : null,
              ),
            ] else if (_words.isNotEmpty) ...[
              if (_error != null) ...[
                Semantics(liveRegion: true, child: Notice(_error!)),
                const SizedBox(height: 10),
              ],
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    context.l10n.learnQuestionP0P1(_index + 1, _words.length),
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  Text(
                    '${_outcomes.length}/${_words.length}',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: scheme.primary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value: ((_index + (_stage == ReviewStage.result ? 1 : 0)) /
                          _words.length)
                      .clamp(0.0, 1.0),
                  minHeight: 7,
                ),
              ),
              const SizedBox(height: 12),
              Builder(
                builder: (context) {
                  final word = _words[_index];
                  final resolved = _resolveMode(word);
                  return CameraReviewStageCard(
                    key: ValueKey('quiz-camera-stage-$_index-${word.entryId}'),
                    word: word,
                    service: _service,
                    policy: _policy,
                    stage: _stage,
                    checkMode: resolved.mode,
                    fallbackReason: resolved.reason,
                    existingOutcome: _outcomes[_index],
                    submitCameraAttempt: false,
                    landmarkSourceFactory: widget.landmarkSourceFactory,
                    busy: _busy,
                    nextLabel: _index + 1 >= _words.length
                        ? context.l10n.learnFinishReview
                        : context.l10n.learnNextWord,
                    onStageChanged: (next) => setState(() => _stage = next),
                    onResult: (outcome) => unawaited(_recordOutcome(outcome)),
                    onNext: () => unawaited(_advance()),
                    onRetryWord: () => setState(() {
                      _stage = ReviewStage.prepare;
                      _userForcedSelfCheck = false;
                    }),
                    onForceSelfCheck: () =>
                        setState(() => _userForcedSelfCheck = true),
                    onCameraUnavailable: ({required permissionDenied}) =>
                        setState(() {
                          if (permissionDenied) {
                            _permissionDenied = true;
                          } else {
                            _cameraAvailable = false;
                          }
                          _stage = ReviewStage.prepare;
                        }),
                  );
                },
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Section C: "Ôn kết hợp" — interleaves single-word camera recall with
/// sentence camera review items from the learner's due words and sentences.
class CombinedCameraReviewScreen extends StatefulWidget {
  const CombinedCameraReviewScreen({
    super.key,
    required this.service,
    required this.queue,
    required this.minutes,
    required this.mode,
    this.sentenceService,
    this.initialUnitId,
    this.landmarkSourceFactory,
  });

  final LearningService service;
  final ReviewQueue queue;
  final int minutes;
  final CombinedReviewMode mode;
  final SentenceService? sentenceService;
  final String? initialUnitId;
  final LandmarkSource Function()? landmarkSourceFactory;

  @override
  State<CombinedCameraReviewScreen> createState() =>
      _CombinedCameraReviewScreenState();
}

class _CombinedCameraReviewScreenState
    extends State<CombinedCameraReviewScreen> {
  final _scroll = ScrollController();

  CameraPolicy _policy = _defaultReviewCameraPolicy;
  bool _loading = true;
  bool _busy = false;
  bool _completed = false;
  bool _dailyLimitReached = false;
  String? _error;

  String? _wordQuizId;
  final Set<String> _checkedQuizEntryIds = {};
  List<CombinedReviewItem> _items = const [];
  int _itemIndex = 0;

  // Per-item state
  ReviewStage _wordStage = ReviewStage.prepare;
  WordReviewOutcome? _currentWordOutcome;
  SentenceSequenceState? _activeSentenceState;

  bool _cameraAvailable = true;
  bool _permissionDenied = false;
  bool _userForcedSelfCheck = false;

  int _totalWordsCompleted = 0;
  int _totalWordsPassed = 0;
  final Map<String, CameraReviewWord> _missedWordsByKey = {};
  ReviewQueue? _queueAfter;

  SentenceService? get _effectiveSentenceService {
    if (widget.sentenceService != null) return widget.sentenceService;
    try {
      return context.read<SentenceService?>();
    } catch (_) {
      return null;
    }
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_load());
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _completed = false;
      _dailyLimitReached = false;
    });
    try {
      CameraPolicy policy = _defaultReviewCameraPolicy;
      try {
        policy = await widget.service.getCameraPolicy();
      } catch (_) {}
      if (!mounted) return;

      final includeWords =
          widget.mode != CombinedReviewMode.sentenceCamera &&
          widget.queue.canStartWordSession;
      final includeSentences =
          widget.mode != CombinedReviewMode.wordCamera &&
          widget.queue.canStartSentenceSession;

      final queueWordById = <String, Map<String, dynamic>>{
        for (final row in widget.queue.items)
          if (row['type'] == 'WORD' && row['entryId'] is String)
            (row['entryId'] as String).toLowerCase(): row,
      };

      final words = <CameraReviewWord>[];
      final topicIdsToEnrich = <String>{};

      if (includeWords) {
        // shortcut: backend POST /learning/review/start accepts only RECALL or
        // VIDEO_CHOICE (not CAMERA); use RECALL quiz for SRS credit while
        // running on-device camera template matching.
        final quiz = await widget.service.startReview(
          format: 'RECALL',
          minutes: widget.minutes,
        );
        if (!mounted) return;
        _wordQuizId = '${quiz['_id']}';
        final questions = (quiz['questions'] as List? ?? [])
            .map((q) => LearningRecord.from(q as Map))
            .toList(growable: false);
        for (final q in questions) {
          final entryId = '${q['entryId'] ?? ''}'.trim();
          final queueRow = queueWordById[entryId.toLowerCase()];
          final base = CameraReviewWord.fromRecord({
            ...q,
            if ((q['word'] == null || '${q['word']}'.trim().isEmpty) &&
                queueRow != null)
              'word': queueRow['word'],
          });
          if (base.topicId.isNotEmpty) topicIdsToEnrich.add(base.topicId);
          words.add(base);
        }
      }

      List<SentenceUnitItem> rawSentences = const [];
      final sentenceSvc = _effectiveSentenceService;
      if (includeSentences && sentenceSvc != null) {
        try {
          final due = await sentenceSvc.reviewDue();
          if (!mounted) return;
          rawSentences = due.units;
          if (widget.initialUnitId != null &&
              rawSentences.any((u) => u.id == widget.initialUnitId)) {
            rawSentences = [
              ...rawSentences.where((u) => u.id == widget.initialUnitId),
              ...rawSentences.where((u) => u.id != widget.initialUnitId),
            ];
          }
          for (final u in rawSentences.take(5)) {
            if (u.topicId.isNotEmpty) topicIdsToEnrich.add(u.topicId);
          }
        } catch (_) {
          rawSentences = const [];
        }
      }

      final topicWordsMap = <String, LearningRecord>{};
      for (final topicId in topicIdsToEnrich) {
        topicWordsMap.addAll(await loadTopicWordsMap(widget.service, topicId));
      }
      if (!mounted) return;

      final enrichedWords = words
          .map((w) => w.mergeWith(topicWordsMap[w.entryId.toLowerCase()]))
          .toList(growable: false);

      final sentences = includeSentences && sentenceSvc != null
          ? await buildSentenceReviewUnits(
              unlockedUnits: rawSentences,
              sentenceService: sentenceSvc,
              topicWordsById: topicWordsMap,
              reviewMode: true,
              maxUnits: 5,
            )
          : const <SentenceReviewUnit>[];
      if (!mounted) return;

      final combined = interleaveCombinedReviewItems(
        words: enrichedWords,
        sentences: sentences,
      );

      setState(() {
        _policy = policy;
        _cameraAvailable = policy.enabled;
        _items = combined;
        _itemIndex = 0;
        _initCurrentItemState();
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = learningError(
          context,
          e,
          fallback: context.l10n.learnUnableToOpenReviewUpdateTheSchedule,
        );
        _loading = false;
      });
    }
  }

  void _initCurrentItemState() {
    _userForcedSelfCheck = false;
    _wordStage = ReviewStage.prepare;
    _currentWordOutcome = null;
    if (_itemIndex < _items.length) {
      final item = _items[_itemIndex];
      if (item is CombinedSentenceItem) {
        _activeSentenceState = SentenceSequenceState(
          sentences: [item.sentence],
          policy: _policy,
          cameraAvailable: _cameraAvailable,
          cameraPermissionDenied: _permissionDenied,
        );
      } else {
        _activeSentenceState = null;
      }
    } else {
      _activeSentenceState = null;
    }
  }

  ({WordCheckMode mode, SelfCheckFallbackReason? reason}) _resolveWordMode(
    CameraReviewWord word,
  ) {
    if (_userForcedSelfCheck) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.userSelected,
      );
    }
    if (_permissionDenied) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.permissionDenied,
      );
    }
    if (!_cameraAvailable) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noCamera,
      );
    }
    if (!word.hasTemplate(_policy)) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noTemplate,
      );
    }
    return (mode: WordCheckMode.camera, reason: null);
  }

  void _trackStats(WordReviewOutcome outcome) {
    _totalWordsCompleted++;
    final key = outcome.word.entryId.isNotEmpty
        ? outcome.word.entryId
        : outcome.word.word;
    if (outcome.passed) {
      _totalWordsPassed++;
      _missedWordsByKey.remove(key);
    } else {
      _missedWordsByKey[key] = outcome.word;
    }
  }

  Future<void> _handleWordItemResult(WordReviewOutcome outcome) async {
    setState(() {
      _currentWordOutcome = outcome;
      _wordStage = ReviewStage.result;
      _busy = true;
      _error = null;
    });
    _trackStats(outcome);
    final quizId = _wordQuizId;
    final entryId = outcome.word.entryId;
    if (quizId != null &&
        entryId.isNotEmpty &&
        !_checkedQuizEntryIds.contains(entryId)) {
      try {
        await widget.service.checkQuizAnswer(
          quizId,
          entryId,
          outcome.passed ? outcome.word.word : '',
          skip: !outcome.passed,
        );
        _checkedQuizEntryIds.add(entryId);
      } catch (e) {
        if (mounted) {
          setState(
            () => _error = learningError(
              context,
              e,
              fallback: context.l10n.learnUnableToSaveTheCameraResult,
            ),
          );
        }
      }
    }
    if (mounted) setState(() => _busy = false);
  }

  void _handleSentenceWordResult(WordReviewOutcome outcome) {
    final seq = _activeSentenceState;
    if (seq == null) return;
    _trackStats(outcome);
    setState(() {
      seq.recordCurrentWord(
        passed: outcome.passed,
        mode: outcome.mode,
        score: outcome.score,
        quality: outcome.quality,
        durationMs: outcome.durationMs,
      );
    });
  }

  Future<void> _advanceItem() async {
    if (_busy) return;
    final current = _items[_itemIndex];
    if (current is CombinedSentenceItem && _activeSentenceState != null) {
      final seq = _activeSentenceState!;
      if (!seq.isLastStep) {
        setState(() {
          seq.advance();
          _userForcedSelfCheck = false;
        });
        if (_scroll.hasClients) _scroll.jumpTo(0);
        return;
      }
    }

    if (_itemIndex + 1 < _items.length) {
      setState(() {
        _itemIndex++;
        _initCurrentItemState();
        _error = null;
      });
      if (_scroll.hasClients) _scroll.jumpTo(0);
      return;
    }

    await _finishSession();
  }

  Future<void> _finishSession() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final quizId = _wordQuizId;
    if (quizId != null) {
      try {
        await widget.service.submitQuiz(quizId);
      } catch (e) {
        if (mounted) {
          final isLimit =
              e is ApiException && e.code == 'REVIEW_DAILY_LIMIT';
          setState(() {
            _dailyLimitReached = isLimit;
            _error = learningError(
              context,
              e,
              fallback: context.l10n.learnUnableToFinishReview,
            );
          });
        }
      }
    }
    try {
      final updatedQueue = await widget.service.reviewQueue();
      if (mounted) _queueAfter = updatedQueue;
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _completed = true;
      _busy = false;
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  void _retryMissedWordsLocally() {
    final missed = _missedWordsByKey.values.toList(growable: false);
    if (missed.isEmpty) return;
    setState(() {
      _wordQuizId = null;
      _items = missed.map(CombinedWordItem.new).toList(growable: false);
      _itemIndex = 0;
      _totalWordsCompleted = 0;
      _totalWordsPassed = 0;
      _missedWordsByKey.clear();
      _completed = false;
      _error = null;
      _initCurrentItemState();
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final title = switch (widget.mode) {
      CombinedReviewMode.combined => context.l10n.learnCombinedReview,
      CombinedReviewMode.wordCamera => context.l10n.learnWordCameraReview,
      CombinedReviewMode.sentenceCamera =>
        context.l10n.learnSentenceCameraReview,
    };

    return AppPage(
      title: title,
      contentMaxWidth: 680,
      scroll: false,
      padding: EdgeInsets.zero,
      child: SingleChildScrollView(
        controller: _scroll,
        padding: pageInsets(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: LinearProgressIndicator(),
              )
            else if (_error != null && _items.isEmpty) ...[
              Notice(_error!),
              const SizedBox(height: 12),
              FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: _load,
                child: Text(context.l10n.retry),
              ),
            ] else if (_items.isEmpty)
              EmptyView(
                title: context.l10n.learnTodaySReview,
                description: widget.queue.message,
                action: FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () => Navigator.pop(context),
                  child: Text(context.l10n.learnBackToTodaySReview),
                ),
              )
            else if (_completed) ...[
              if (_error != null) ...[
                Semantics(liveRegion: true, child: Notice(_error!)),
                const SizedBox(height: 12),
              ],
              CameraReviewSummaryCard(
                title: context.l10n.learnReviewResults,
                passedCount: _totalWordsPassed,
                totalCount: _totalWordsCompleted,
                wordsToRetry: _missedWordsByKey.values.toList(growable: false),
                primaryLabel: context.l10n.learnBackToTodaySReview,
                onPrimary: () => Navigator.pop(context),
                onRetryMissed:
                    _missedWordsByKey.isNotEmpty && !_dailyLimitReached
                    ? _retryMissedWordsLocally
                    : null,
                extraContent: _queueAfter != null &&
                        _queueAfter!.reviewedToday != null &&
                        _queueAfter!.dailyLimit != null
                    ? Text(
                        context.l10n.learnTodaySProgressP0P1P2Attempts(
                          _queueAfter!.reviewedToday!,
                          _queueAfter!.dailyLimit!,
                          _queueAfter!.remaining ?? 0,
                        ),
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: scheme.primary,
                        ),
                      )
                    : null,
              ),
            ] else ...[
              if (_error != null) ...[
                Semantics(liveRegion: true, child: Notice(_error!)),
                const SizedBox(height: 10),
              ],
              _buildActiveItem(context, scheme),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildActiveItem(BuildContext context, ColorScheme scheme) {
    final item = _items[_itemIndex];
    final isSentence = item is CombinedSentenceItem;
    final progress = ((_itemIndex + 1) / _items.length).clamp(0.0, 1.0);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 6,
          children: [
            SignVoiceBadge(
              isSentence
                  ? context.l10n.learnSentenceCameraReview
                  : context.l10n.learnWordCameraReview,
            ),
            Text(
              context.l10n.learnCombinedItemCounter(
                _itemIndex + 1,
                _items.length,
              ),
              style: TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w700,
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: LinearProgressIndicator(value: progress, minHeight: 7),
        ),
        const SizedBox(height: 12),
        if (item is CombinedWordItem)
          Builder(
            builder: (context) {
              final resolved = _resolveWordMode(item.word);
              return CameraReviewStageCard(
                key: ValueKey('combined-word-$_itemIndex-${item.word.entryId}'),
                word: item.word,
                service: widget.service,
                policy: _policy,
                stage: _wordStage,
                checkMode: resolved.mode,
                fallbackReason: resolved.reason,
                existingOutcome: _currentWordOutcome,
                submitCameraAttempt: false,
                landmarkSourceFactory: widget.landmarkSourceFactory,
                busy: _busy,
                nextLabel: _itemIndex + 1 >= _items.length
                    ? context.l10n.learnFinishReview
                    : context.l10n.learnNextItem,
                onStageChanged: (next) => setState(() => _wordStage = next),
                onResult: (outcome) =>
                    unawaited(_handleWordItemResult(outcome)),
                onNext: () => unawaited(_advanceItem()),
                onRetryWord: () => setState(() {
                  _wordStage = ReviewStage.prepare;
                  _userForcedSelfCheck = false;
                }),
                onForceSelfCheck: () =>
                    setState(() => _userForcedSelfCheck = true),
                onCameraUnavailable: ({required permissionDenied}) =>
                    setState(() {
                      if (permissionDenied) {
                        _permissionDenied = true;
                      } else {
                        _cameraAvailable = false;
                      }
                      _wordStage = ReviewStage.prepare;
                    }),
              );
            },
          )
        else if (item is CombinedSentenceItem && _activeSentenceState != null)
          Builder(
            builder: (context) {
              final seq = _activeSentenceState!;
              final word = seq.currentWord!;
              final resolved = seq.resolveMode(
                word,
                userForcedSelfCheck: _userForcedSelfCheck,
              );
              final isLastOverall =
                  seq.isLastStep && _itemIndex + 1 >= _items.length;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SentenceWordChipsBar(
                    sentence: item.sentence,
                    activeWordIndex: seq.wordIndex,
                    outcomeAtWord: (wIdx) => seq.outcomeAt(0, wIdx),
                  ),
                  const SizedBox(height: 12),
                  CameraReviewStageCard(
                    key: ValueKey(
                      'combined-sentence-$_itemIndex-${seq.wordIndex}-${word.entryId}',
                    ),
                    word: word,
                    service: widget.service,
                    policy: _policy,
                    stage: seq.stage,
                    checkMode: resolved.mode,
                    fallbackReason: resolved.reason,
                    referenceVideoUrl: item.sentence.videoUrl,
                    existingOutcome: seq.currentOutcome,
                    submitCameraAttempt: false,
                    landmarkSourceFactory: widget.landmarkSourceFactory,
                    busy: _busy,
                    nextLabel: isLastOverall
                        ? context.l10n.learnFinishReview
                        : seq.isLastStep
                        ? context.l10n.learnNextItem
                        : context.l10n.learnNextWord,
                    onStageChanged: (next) => setState(() => seq.stage = next),
                    onResult: _handleSentenceWordResult,
                    onNext: () => unawaited(_advanceItem()),
                    onRetryWord: () => setState(() {
                      seq.retryCurrentWord();
                      _userForcedSelfCheck = false;
                    }),
                    onForceSelfCheck: () =>
                        setState(() => _userForcedSelfCheck = true),
                    onCameraUnavailable: ({required permissionDenied}) =>
                        setState(() {
                          if (permissionDenied) {
                            _permissionDenied = true;
                          } else {
                            _cameraAvailable = false;
                          }
                          seq.markCameraUnavailable(
                            permissionDenied: permissionDenied,
                          );
                          seq.stage = ReviewStage.prepare;
                        }),
                  ),
                ],
              );
            },
          ),
      ],
    );
  }
}
