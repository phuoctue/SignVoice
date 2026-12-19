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
  qualityThreshold: 0.70,
  scorerVersion: 'landmark-dtw-v6',
  bypassReasons: cameraBypassReasons,
);

/// Sentinel submitted to `POST /learning/quizzes/:id/check` on `VIDEO_RECALL`
/// quizzes for self-check "Đúng" so it never spoofs `match: 'EXACT'`; followed
/// by `POST /learning/quizzes/:id/assessment` with `SAME_MEANING` (score 0).
const _selfCheckRecallSentinel = '__self_check__';

/// Section B: Topic / collection / assignment review using on-device camera
/// template matching (no ai_service, no multiple choice, no typing).
/// Uses RVBE's single verified capture path (`POST /camera-attempts` →
/// `PATCH /quizzes/:id/captures` with `cameraAttemptId`), honest self-check
/// (`selfCheck: true`, `score: 0`, `cameraPass: false`), deferred commit on
/// Next (preventing `409 QUIZ_ANSWER_CHECKED` on retry), and draft resume.
class CameraRecallReviewScreen extends StatefulWidget {
  const CameraRecallReviewScreen({
    super.key,
    required this.quizId,
    this.todayReview = false,
    this.assignmentId,
    this.landmarkSourceFactory,
  });

  final String quizId;
  final bool todayReview;
  final String? assignmentId;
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
  final Set<int> _savedQuestionIndices = {};
  final Set<int> _checkedRecallIndices = {};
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

  String? get _effectiveAssignmentId {
    if (widget.assignmentId != null && widget.assignmentId!.isNotEmpty) {
      return widget.assignmentId;
    }
    final raw = _quiz?['assignmentId'];
    return raw is String && raw.isNotEmpty ? raw : null;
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
    });
    try {
      final quiz = await _service.quiz(widget.quizId);
      if (!mounted) return;
      CameraPolicy policy = _defaultReviewCameraPolicy;
      try {
        policy = await _service.getCameraPolicy();
      } catch (_) {}
      if (!mounted) return;

      final assignmentId =
          widget.assignmentId ??
          (quiz['assignmentId'] is String && '${quiz['assignmentId']}'.isNotEmpty
              ? '${quiz['assignmentId']}'
              : null);

      final rawQuestions = (quiz['questions'] as List? ?? [])
          .map((q) => LearningRecord.from(q as Map))
          .where((q) => q['type'] != 'SENTENCE')
          .toList(growable: false);

      final needsEnrichment = rawQuestions.any(
        (q) =>
            q['signTemplate'] == null &&
            q['cameraExempt'] != true &&
            ('${q['word'] ?? ''}'.trim().isEmpty ||
                quiz['kind'] != 'CAMERA'),
      );
      final topicWords = <String, LearningRecord>{};
      if (needsEnrichment) {
        final collectionId =
            quiz['collectionId'] is String &&
                '${quiz['collectionId']}'.trim().isNotEmpty
            ? '${quiz['collectionId']}'.trim()
            : null;
        if (collectionId != null) {
          final neededIds = rawQuestions
              .map((q) => '${q['entryId'] ?? q['_id'] ?? ''}'.trim().toLowerCase())
              .where((id) => id.isNotEmpty)
              .toSet();
          topicWords.addAll(
            await loadCollectionWordsMap(
              _service,
              collectionId,
              neededEntryIds: neededIds,
            ),
          );
          if (!mounted) return;
        }
        final unresolvedQuestions = rawQuestions.where((q) {
          final id = '${q['entryId'] ?? q['_id'] ?? ''}'.trim().toLowerCase();
          return id.isEmpty || !topicWords.containsKey(id);
        });
        if (unresolvedQuestions.isNotEmpty) {
          final topicIds = <String>{
            if (quiz['topicId'] is String && '${quiz['topicId']}'.isNotEmpty)
              '${quiz['topicId']}',
            for (final q in unresolvedQuestions)
              if (q['topicId'] is String && '${q['topicId']}'.isNotEmpty)
                '${q['topicId']}',
          };
          for (final topicId in topicIds) {
            topicWords.addAll(
              await loadTopicWordsMap(
                _service,
                topicId,
                assignmentId: assignmentId,
              ),
            );
          }
          if (!mounted) return;
        }
      }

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

      // Hydrate already-captured/answered draft items so resume skips completed questions (SF1).
      final hydratedOutcomes = <int, WordReviewOutcome>{};
      final savedIndices = <int>{};
      final checkedIndices = <int>{};
      final isCamera = quiz['kind'] == 'CAMERA';
      final isRecall = quiz['kind'] == 'VIDEO_RECALL';
      for (var i = 0; i < rawQuestions.length; i++) {
        final q = rawQuestions[i];
        final word = enriched[i];
        if (isCamera) {
          final captured =
              q['captured'] == true ||
              q['capturedAt'] != null ||
              '${q['recognizedLabel'] ?? ''}'.trim().isNotEmpty;
          if (captured) {
            final isSelf = q['selfCheck'] == true;
            final passed = q['correct'] is bool
                ? q['correct'] == true
                : '${q['recognizedLabel'] ?? ''}'.trim().isNotEmpty;
            hydratedOutcomes[i] = WordReviewOutcome(
              word: word,
              passed: passed,
              mode: isSelf ? WordCheckMode.selfCheck : WordCheckMode.camera,
            );
            savedIndices.add(i);
          }
        } else if (isRecall && q['response'] is Map) {
          final resp = q['response'] as Map;
          final match = '${resp['match'] ?? ''}';
          final assessment = resp['assessment'];
          checkedIndices.add(i);
          final finalized =
              match == 'EXACT' ||
              match == 'SKIPPED' ||
              (assessment is String && assessment.isNotEmpty);
          if (finalized) {
            final passed = match == 'EXACT' || assessment == 'SAME_MEANING';
            hydratedOutcomes[i] = WordReviewOutcome(
              word: word,
              passed: passed,
              mode: match == 'EXACT'
                  ? WordCheckMode.camera
                  : WordCheckMode.selfCheck,
            );
            savedIndices.add(i);
          }
        }
      }

      var resumeIndex = 0;
      var resumeStage = ReviewStage.prepare;
      if (enriched.isNotEmpty && quiz['status'] != 'COMPLETED') {
        final firstUnsaved = List.generate(
          enriched.length,
          (i) => i,
        ).where((i) => !savedIndices.contains(i));
        if (firstUnsaved.isNotEmpty) {
          resumeIndex = firstUnsaved.first;
          resumeStage = ReviewStage.prepare;
        } else {
          resumeIndex = enriched.length - 1;
          resumeStage = ReviewStage.result;
        }
      }

      setState(() {
        _quiz = quiz;
        _policy = policy;
        _cameraAvailable = policy.enabled;
        _words = enriched;
        _outcomes
          ..clear()
          ..addAll(hydratedOutcomes);
        _savedQuestionIndices
          ..clear()
          ..addAll(savedIndices);
        _checkedRecallIndices
          ..clear()
          ..addAll(checkedIndices);
        _index = resumeIndex;
        _stage = resumeStage;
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
    if (!_policy.enabled) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.cameraDisabled,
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

  /// Stores the local result for the current word without eagerly writing to
  /// the quiz endpoint, so tapping "Ký lại" never triggers `QUIZ_ANSWER_CHECKED`.
  void _recordOutcome(WordReviewOutcome outcome) {
    setState(() {
      _outcomes[_index] = outcome;
      _savedQuestionIndices.remove(_index);
      _stage = ReviewStage.result;
      _error = null;
    });
  }

  Future<bool> _persistCurrentOutcome() async {
    if (_savedQuestionIndices.contains(_index)) return true;
    final outcome = _outcomes[_index];
    if (outcome == null) return false;

    final assignmentId = _effectiveAssignmentId;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (_isCameraQuiz) {
        final hasVerifiedAttempt =
            outcome.mode == WordCheckMode.camera &&
            outcome.cameraAttemptId != null &&
            outcome.cameraAttemptId!.isNotEmpty;
        final updated = hasVerifiedAttempt
            ? await _service.saveQuizCapture(
                widget.quizId,
                entryId: outcome.word.entryId,
                recognizedLabel: '',
                cameraAttemptId: outcome.cameraAttemptId,
                assignmentId: assignmentId,
              )
            : await _service.saveQuizCapture(
                widget.quizId,
                entryId: outcome.word.entryId,
                recognizedLabel: '',
                selfCheck: true,
                correct: outcome.passed,
                bypassReason: selfCheckBypassReason(outcome.fallbackReason),
                assignmentId: assignmentId,
              );
        if (mounted) _quiz = updated;
        _savedQuestionIndices.add(_index);
        return true;
      }

      if (_isRecallQuiz) {
        final entryId = outcome.word.entryId;
        if (outcome.mode == WordCheckMode.selfCheck) {
          if (outcome.passed) {
            if (!_checkedRecallIndices.contains(_index)) {
              final checked = await _service.checkQuizAnswer(
                widget.quizId,
                entryId,
                _selfCheckRecallSentinel,
                skip: false,
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = checked;
              _checkedRecallIndices.add(_index);
            }
            final assessed = await _service.assessQuizAnswer(
              widget.quizId,
              entryId,
              'SAME_MEANING',
              assignmentId: assignmentId,
            );
            if (mounted) _quiz = assessed;
          } else {
            if (!_checkedRecallIndices.contains(_index)) {
              final checked = await _service.checkQuizAnswer(
                widget.quizId,
                entryId,
                '',
                skip: true,
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = checked;
              _checkedRecallIndices.add(_index);
            } else {
              final assessed = await _service.assessQuizAnswer(
                widget.quizId,
                entryId,
                'REVIEW',
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = assessed;
            }
          }
        } else {
          // Camera-verified attempt on a VIDEO_RECALL quiz (e.g. assignment / collection).
          if (outcome.passed && outcome.word.word.trim().isNotEmpty) {
            if (!_checkedRecallIndices.contains(_index)) {
              final checked = await _service.checkQuizAnswer(
                widget.quizId,
                entryId,
                outcome.word.word,
                skip: false,
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = checked;
              _checkedRecallIndices.add(_index);
            }
          } else if (outcome.passed) {
            if (!_checkedRecallIndices.contains(_index)) {
              final checked = await _service.checkQuizAnswer(
                widget.quizId,
                entryId,
                _selfCheckRecallSentinel,
                skip: false,
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = checked;
              _checkedRecallIndices.add(_index);
            }
            final assessed = await _service.assessQuizAnswer(
              widget.quizId,
              entryId,
              'SAME_MEANING',
              assignmentId: assignmentId,
            );
            if (mounted) _quiz = assessed;
          } else {
            if (!_checkedRecallIndices.contains(_index)) {
              final checked = await _service.checkQuizAnswer(
                widget.quizId,
                entryId,
                '',
                skip: true,
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = checked;
              _checkedRecallIndices.add(_index);
            } else {
              final assessed = await _service.assessQuizAnswer(
                widget.quizId,
                entryId,
                'REVIEW',
                assignmentId: assignmentId,
              );
              if (mounted) _quiz = assessed;
            }
          }
        }
        _savedQuestionIndices.add(_index);
        return true;
      }

      _savedQuestionIndices.add(_index);
      return true;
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
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _advance() async {
    if (_busy) return;
    final saved = await _persistCurrentOutcome();
    if (!mounted || !saved) return;

    if (_index + 1 < _words.length) {
      setState(() {
        _index++;
        _stage = _outcomes.containsKey(_index)
            ? ReviewStage.result
            : ReviewStage.prepare;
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
      final submitted = await _service.submitQuiz(
        widget.quizId,
        assignmentId: _effectiveAssignmentId,
      );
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

  String? get _collectionId {
    final raw = _quiz?['collectionId'];
    if (raw is String && raw.trim().isNotEmpty) return raw.trim();
    return null;
  }

  void _finishScreen() {
    if (Navigator.of(context).canPop()) {
      Navigator.pop(context);
    } else if (widget.todayReview) {
      replaceAppRoute(context, '/learn');
    } else if (_collectionId != null) {
      replaceAppRoute(context, '/collections/$_collectionId');
    } else if (_quiz?['topicId'] is String &&
        '${_quiz!['topicId']}'.trim().isNotEmpty) {
      final assignmentId = _effectiveAssignmentId;
      final suffix = assignmentId != null ? '&assignmentId=$assignmentId' : '';
      replaceAppRoute(
        context,
        '/learn/topic/${_quiz!['topicId']}?stage=REVIEW$suffix',
      );
    } else {
      replaceAppRoute(context, '/learn');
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
                    : _collectionId != null
                    ? context.l10n.learnBackToCollection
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
                    submitCameraAttempt:
                        _isCameraQuiz && word.topicId.isNotEmpty,
                    assignmentId: _effectiveAssignmentId,
                    landmarkSourceFactory: widget.landmarkSourceFactory,
                    busy: _busy,
                    nextLabel: _index + 1 >= _words.length
                        ? context.l10n.learnFinishReview
                        : context.l10n.learnNextWord,
                    onStageChanged: (next) => setState(() => _stage = next),
                    onResult: _recordOutcome,
                    onNext: () => unawaited(_advance()),
                    onRetryWord: _savedQuestionIndices.contains(_index)
                        ? null
                        : () => setState(() {
                              _stage = ReviewStage.prepare;
                              _userForcedSelfCheck = false;
                              _error = null;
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

/// Section C: "Ôn kết hợp" — uses RVBE `POST /learning/review/start` with
/// `format: 'CAMERA'` for server-interleaved words + sentences, or
/// `GET /learning/sentences/camera-review-due` for sentence-only review.
class CombinedCameraReviewScreen extends StatefulWidget {
  const CombinedCameraReviewScreen({
    super.key,
    this.service,
    this.queue,
    this.minutes = 5,
    this.mode = CombinedReviewMode.combined,
    this.sentenceService,
    this.initialUnitId,
    this.topicId,
    this.landmarkSourceFactory,
  });

  final LearningService? service;
  final ReviewQueue? queue;
  final int minutes;
  final CombinedReviewMode mode;
  final SentenceService? sentenceService;
  final String? initialUnitId;
  final String? topicId;
  final LandmarkSource Function()? landmarkSourceFactory;

  @override
  State<CombinedCameraReviewScreen> createState() =>
      _CombinedCameraReviewScreenState();
}

class _CombinedCameraReviewScreenState
    extends State<CombinedCameraReviewScreen> {
  final _scroll = ScrollController();

  LearningService get _effectiveLearningService =>
      widget.service ?? context.read<LearningService>();

  SentenceService? get _effectiveSentenceService {
    if (widget.sentenceService != null) return widget.sentenceService;
    try {
      return context.read<SentenceService?>();
    } catch (_) {
      return null;
    }
  }

  CameraPolicy _policy = _defaultReviewCameraPolicy;
  bool _loading = true;
  bool _busy = false;
  bool _completed = false;
  bool _dailyLimitReached = false;
  String? _error;

  String? _wordQuizId;
  List<CombinedReviewItem> _items = const [];
  int _itemIndex = 0;

  // Per-item state
  ReviewStage _wordStage = ReviewStage.prepare;
  WordReviewOutcome? _currentWordOutcome;
  SentenceSequenceState? _activeSentenceState;

  final Set<int> _savedItemIndices = {};
  final Map<int, String> _sentenceAttemptIds = {};

  bool _cameraAvailable = true;
  bool _permissionDenied = false;
  bool _userForcedSelfCheck = false;

  /// Position-keyed outcomes (`"word:$itemIdx"` or `"sent:$itemIdx:$wordIdx"`)
  /// so retrying a word overwrites its slot and never double-counts stats (B4).
  final Map<String, WordReviewOutcome> _outcomesByStepKey = {};
  ReviewQueue? _queueAfter;

  int get _totalWordsCompleted => _outcomesByStepKey.length;
  int get _totalWordsPassed =>
      _outcomesByStepKey.values.where((o) => o.passed).length;

  List<CameraReviewWord> get _missedWords {
    final seen = <String>{};
    final list = <CameraReviewWord>[];
    for (final outcome in _outcomesByStepKey.values) {
      if (!outcome.passed) {
        final key = outcome.word.entryId.isNotEmpty
            ? outcome.word.entryId
            : outcome.word.word;
        if (seen.add(key)) list.add(outcome.word);
      }
    }
    return list;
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
      _savedItemIndices.clear();
      _sentenceAttemptIds.clear();
      _outcomesByStepKey.clear();
    });
    try {
      final learningSvc = _effectiveLearningService;
      CameraPolicy policy = _defaultReviewCameraPolicy;
      try {
        policy = await learningSvc.getCameraPolicy();
      } catch (_) {}
      if (!mounted) return;

      final combined = <CombinedReviewItem>[];
      final savedIndices = <int>{};
      final hydratedSteps = <String, WordReviewOutcome>{};
      String? quizId;

      if (widget.mode == CombinedReviewMode.sentenceCamera) {
        final sentenceSvc = _effectiveSentenceService;
        if (sentenceSvc != null) {
          final due = await sentenceSvc.reviewDueCamera(
            limit: 30,
            topicId: widget.topicId,
          );
          if (!mounted) return;
          var units = due.units
              .where((u) => !u.locked && u.words.isNotEmpty)
              .toList(growable: true);
          if (widget.initialUnitId != null &&
              units.any((u) => u.id == widget.initialUnitId)) {
            units = [
              ...units.where((u) => u.id == widget.initialUnitId),
              ...units.where((u) => u.id != widget.initialUnitId),
            ];
          }
          for (final unit in units) {
            combined.add(
              CombinedSentenceItem(SentenceReviewUnit.fromCameraSentence(unit)),
            );
          }
        }
      } else {
        final includeSentences = widget.mode == CombinedReviewMode.combined;
        final quiz = await learningSvc.startReview(
          format: 'CAMERA',
          minutes: widget.minutes,
          includeSentences: includeSentences,
        );
        if (!mounted) return;
        quizId = '${quiz['_id']}';
        final rawQuestions = (quiz['questions'] as List? ?? [])
            .map((q) => LearningRecord.from(q as Map))
            .toList(growable: false);

        for (final q in rawQuestions) {
          final idx = combined.length;
          if (q['type'] == 'SENTENCE' && q['sentence'] is Map) {
            final unit = SentenceReviewUnit.fromQuizSentenceJson(
              Map<String, dynamic>.from(q['sentence'] as Map),
              fallbackTopicId: '${q['topicId'] ?? ''}',
            );
            if (unit == null) continue;
            combined.add(CombinedSentenceItem(unit));
            if (q['captured'] == true) {
              savedIndices.add(idx);
              final res = q['result'] is Map ? q['result'] as Map : null;
              final sentCorrect = res?['correct'] == true;
              final sentSelf = res?['selfCheck'] == true;
              for (var w = 0; w < unit.words.length; w++) {
                hydratedSteps['sent:$idx:$w'] = WordReviewOutcome(
                  word: unit.words[w],
                  passed: sentCorrect,
                  mode: sentSelf
                      ? WordCheckMode.selfCheck
                      : WordCheckMode.camera,
                );
              }
            }
          } else {
            final word = CameraReviewWord.fromRecord(q);
            combined.add(CombinedWordItem(word));
            if (q['captured'] == true || q['capturedAt'] != null) {
              savedIndices.add(idx);
              hydratedSteps['word:$idx'] = WordReviewOutcome(
                word: word,
                passed: q['correct'] == true,
                mode: q['selfCheck'] == true
                    ? WordCheckMode.selfCheck
                    : WordCheckMode.camera,
              );
            }
          }
        }
      }

      var resumeIndex = 0;
      if (combined.isNotEmpty) {
        final unsaved = List.generate(
          combined.length,
          (i) => i,
        ).where((i) => !savedIndices.contains(i));
        resumeIndex = unsaved.isNotEmpty ? unsaved.first : combined.length - 1;
      }

      setState(() {
        _policy = policy;
        _cameraAvailable = policy.enabled;
        _wordQuizId = quizId;
        _items = List.unmodifiable(combined);
        _savedItemIndices
          ..clear()
          ..addAll(savedIndices);
        _outcomesByStepKey
          ..clear()
          ..addAll(hydratedSteps);
        _itemIndex = resumeIndex;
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
        final hydrated = _outcomesByStepKey['word:$_itemIndex'];
        if (hydrated != null && _savedItemIndices.contains(_itemIndex)) {
          _currentWordOutcome = hydrated;
          _wordStage = ReviewStage.result;
        }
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
    if (!_policy.enabled) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.cameraDisabled,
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

  void _handleWordItemResult(WordReviewOutcome outcome) {
    setState(() {
      _currentWordOutcome = outcome;
      _wordStage = ReviewStage.result;
      _savedItemIndices.remove(_itemIndex);
      _outcomesByStepKey['word:$_itemIndex'] = outcome;
      _error = null;
    });
  }

  void _handleSentenceWordResult(WordReviewOutcome outcome) {
    final seq = _activeSentenceState;
    if (seq == null) return;
    _sentenceAttemptIds.remove(_itemIndex);
    setState(() {
      _error = null;
      _outcomesByStepKey['sent:$_itemIndex:${seq.wordIndex}'] = outcome;
      seq.recordCurrentWord(
        passed: outcome.passed,
        mode: outcome.mode,
        score: outcome.score,
        quality: outcome.quality,
        durationMs: outcome.durationMs,
        cameraAttemptId: outcome.cameraAttemptId,
        fallbackReason: outcome.fallbackReason,
      );
    });
  }

  Future<bool> _persistCurrentWordItem() async {
    if (_savedItemIndices.contains(_itemIndex)) return true;
    final outcome = _currentWordOutcome;
    final quizId = _wordQuizId;
    if (outcome == null) return false;
    if (quizId == null) {
      _savedItemIndices.add(_itemIndex);
      return true;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final hasVerifiedAttempt =
          outcome.mode == WordCheckMode.camera &&
          outcome.cameraAttemptId != null &&
          outcome.cameraAttemptId!.isNotEmpty;
      if (hasVerifiedAttempt) {
        await _effectiveLearningService.saveQuizCapture(
          quizId,
          entryId: outcome.word.entryId,
          recognizedLabel: '',
          cameraAttemptId: outcome.cameraAttemptId,
        );
      } else {
        await _effectiveLearningService.saveQuizCapture(
          quizId,
          entryId: outcome.word.entryId,
          recognizedLabel: '',
          selfCheck: true,
          correct: outcome.passed,
          bypassReason: selfCheckBypassReason(outcome.fallbackReason),
        );
      }
      _savedItemIndices.add(_itemIndex);
      return true;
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
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _persistCurrentSentenceItem(
    SentenceReviewUnit sentence,
    SentenceSequenceState seq,
  ) async {
    if (_savedItemIndices.contains(_itemIndex)) return true;
    final sentenceSvc = _effectiveSentenceService;
    if (sentenceSvc == null) {
      _savedItemIndices.add(_itemIndex);
      return true;
    }
    final attemptId =
        _sentenceAttemptIds[_itemIndex] ??= generateCameraReviewAttemptId();
    final words = buildSentenceCameraSubmissions(
      sentence: sentence,
      outcomeAtWord: (wIdx) => seq.outcomeAt(0, wIdx),
    );
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await sentenceSvc.submitCameraSentenceReview(
        sentence.unitId,
        CameraSentenceReviewRequest(
          attemptId: attemptId,
          contentVersion: sentence.contentVersion,
          progressAttempts: sentence.progressAttempts,
          mode: 'REVIEW',
          quizId: _wordQuizId,
          words: words,
        ),
      );
      _savedItemIndices.add(_itemIndex);
      _sentenceAttemptIds.remove(_itemIndex);
      return true;
    } catch (e) {
      if (mounted) {
        final classified = classifySentenceError(e);
        setState(() => _error = classified.message);
        if (classified.reloadUnits) {
          _sentenceAttemptIds.remove(_itemIndex);
        }
      }
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _advanceItem() async {
    if (_busy) return;
    final current = _items[_itemIndex];

    if (current is CombinedWordItem) {
      final saved = await _persistCurrentWordItem();
      if (!mounted || !saved) return;
    } else if (current is CombinedSentenceItem &&
        _activeSentenceState != null) {
      final seq = _activeSentenceState!;
      if (!seq.isLastStep) {
        setState(() {
          seq.advance();
          _userForcedSelfCheck = false;
        });
        if (_scroll.hasClients) _scroll.jumpTo(0);
        return;
      }
      final saved = await _persistCurrentSentenceItem(current.sentence, seq);
      if (!mounted || !saved) return;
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
        await _effectiveLearningService.submitQuiz(quizId);
      } catch (e) {
        if (!mounted) return;
        final isLimit = e is ApiException && e.code == 'REVIEW_DAILY_LIMIT';
        setState(() {
          _dailyLimitReached = isLimit;
          _error = learningError(
            context,
            e,
            fallback: context.l10n.learnUnableToFinishReview,
          );
          _busy = false;
        });
        return;
      }
    }
    try {
      final updatedQueue = await _effectiveLearningService.reviewQueue();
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
    final missed = _missedWords;
    if (missed.isEmpty) return;
    setState(() {
      _wordQuizId = null;
      _items = missed.map(CombinedWordItem.new).toList(growable: false);
      _itemIndex = 0;
      _savedItemIndices.clear();
      _sentenceAttemptIds.clear();
      _outcomesByStepKey.clear();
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
                description:
                    widget.queue?.message ??
                    context.l10n.learnNoWordsLeftInThisSection,
                action: FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () {
                    if (Navigator.of(context).canPop()) {
                      Navigator.pop(context);
                    } else {
                      replaceAppRoute(context, '/learn');
                    }
                  },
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
                wordsToRetry: _missedWords,
                primaryLabel: context.l10n.learnBackToTodaySReview,
                onPrimary: () {
                  if (Navigator.of(context).canPop()) {
                    Navigator.pop(context);
                  } else {
                    replaceAppRoute(context, '/learn');
                  }
                },
                onRetryMissed:
                    _missedWords.isNotEmpty && !_dailyLimitReached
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
                if (_dailyLimitReached) ...[
                  const SizedBox(height: 10),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(double.infinity, 48),
                    ),
                    onPressed: () {
                      if (Navigator.of(context).canPop()) {
                        Navigator.pop(context);
                      } else {
                        replaceAppRoute(context, '/learn');
                      }
                    },
                    child: Text(context.l10n.learnBackToTodaySReview),
                  ),
                ],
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
    final learningSvc = _effectiveLearningService;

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
                service: learningSvc,
                policy: _policy,
                stage: _wordStage,
                checkMode: resolved.mode,
                fallbackReason: resolved.reason,
                existingOutcome: _currentWordOutcome,
                submitCameraAttempt: item.word.topicId.isNotEmpty,
                landmarkSourceFactory: widget.landmarkSourceFactory,
                busy: _busy,
                nextLabel: _itemIndex + 1 >= _items.length
                    ? context.l10n.learnFinishReview
                    : context.l10n.learnNextItem,
                onStageChanged: (next) => setState(() => _wordStage = next),
                onResult: _handleWordItemResult,
                onNext: () => unawaited(_advanceItem()),
                onRetryWord: _savedItemIndices.contains(_itemIndex)
                    ? null
                    : () => setState(() {
                          _wordStage = ReviewStage.prepare;
                          _userForcedSelfCheck = false;
                          _error = null;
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
                    service: learningSvc,
                    policy: _policy,
                    stage: seq.stage,
                    checkMode: resolved.mode,
                    fallbackReason: resolved.reason,
                    referenceVideoUrl: item.sentence.videoUrl,
                    existingOutcome: seq.currentOutcome,
                    submitCameraAttempt:
                        word.topicId.isNotEmpty && item.sentence.orderApproved,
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
                    onRetryWord: _savedItemIndices.contains(_itemIndex)
                        ? null
                        : () => setState(() {
                              _sentenceAttemptIds.remove(_itemIndex);
                              seq.retryCurrentWord();
                              _userForcedSelfCheck = false;
                              _error = null;
                            }),
                    onForceSelfCheck: item.sentence.orderApproved
                        ? () => setState(() => _userForcedSelfCheck = true)
                        : null,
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
