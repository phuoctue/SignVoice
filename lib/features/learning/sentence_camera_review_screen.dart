import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../l10n/l10n.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/landmark_frame.dart';
import 'camera_review_model.dart';
import 'camera_review_widgets.dart';
import 'learning_localizations.dart';

/// End-of-topic practice redesigned as "Ôn theo câu" (Section A):
/// signs each sentence's words in server order with camera template matching,
/// uses self-check when a word has no template, camera is unavailable, or
/// sentence order is provisional, submits honest per-word outcomes through
/// `POST /learning/sentences/:id/camera-review`, and promotes verified
/// `LEARNING` words to `REMEMBERED` via `PATCH /learning/words/:id/progress`.
class TopicSentenceCameraReviewScreen extends StatefulWidget {
  const TopicSentenceCameraReviewScreen({
    super.key,
    required this.topicId,
    required this.service,
    this.sentenceService,
    this.initialTopicWords,
    this.initialPolicy,
    this.assignmentId,
    this.landmarkSourceFactory,
  });

  final String topicId;
  final LearningService service;
  final SentenceService? sentenceService;
  final List<LearningRecord>? initialTopicWords;
  final CameraPolicy? initialPolicy;
  final String? assignmentId;
  final LandmarkSource Function()? landmarkSourceFactory;

  @override
  State<TopicSentenceCameraReviewScreen> createState() =>
      _TopicSentenceCameraReviewScreenState();
}

class _TopicSentenceCameraReviewScreenState
    extends State<TopicSentenceCameraReviewScreen> {
  static const _fallbackPolicy = CameraPolicy(
    enabled: true,
    requiredForProgress: false,
    scoreThreshold: 0.50,
    qualityThreshold: 0.70,
    scorerVersion: 'landmark-dtw-v3',
    bypassReasons: cameraBypassReasons,
  );
  static const int _maxTopicSentences = 5;

  final _scroll = ScrollController();
  bool _loading = true;
  bool _saving = false;
  String? _error;
  String? _saveError;
  bool _fellBackToWords = false;
  bool _userForcedSelfCheck = false;
  CameraPolicy _policy = _fallbackPolicy;
  SentenceSequenceState? _sequence;
  Map<String, LearningRecord> _wordsMap = const {};
  final Set<String> _promotedEntryIds = {};
  final Map<int, String> _sentenceAttemptIds = {};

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

  /// Promotes topic `LEARNING` words whose server camera gate is already
  /// satisfied (passed in lesson study, exempt/no-template, or assignment
  /// context) so the 80% topic sentence unlock threshold can be met on first
  /// topic completion. Never bypasses a required camera template.
  Future<int> _promoteLessonClearedLearningWords(
    Map<String, LearningRecord> wordsMap,
    CameraPolicy policy,
  ) async {
    var count = 0;
    for (final entry in wordsMap.entries) {
      final row = entry.value;
      final id = entry.key;
      if (_promotedEntryIds.contains(id) || row['stage'] != 'LEARNING') {
        continue;
      }
      final readyForPromotion =
          widget.assignmentId != null ||
          cameraCleared(row, policy) ||
          !requiresCameraPractice(row, policy);
      if (!readyForPromotion) continue;
      try {
        await widget.service.updateWordProgress(
          '${row['_id'] ?? row['entryId'] ?? id}',
          stage: 'REMEMBERED',
          assignmentId: widget.assignmentId,
        );
        _promotedEntryIds.add(id);
        row['stage'] = 'REMEMBERED';
        count++;
      } catch (_) {
        // Server enforces enrollment, camera gate, and QUIZ_REQUIRED; skip any ineligible word.
      }
    }
    return count;
  }

  /// Promotes a single `LEARNING` word after a verified server camera PASS.
  /// Never called for self-check outcomes.
  Future<void> _promoteVerifiedCameraWord(String entryId) async {
    final key = entryId.trim().toLowerCase();
    if (key.isEmpty || _promotedEntryIds.contains(key)) return;
    final row = _wordsMap[key];
    if (row == null || row['stage'] != 'LEARNING') return;
    try {
      await widget.service.updateWordProgress(
        entryId,
        stage: 'REMEMBERED',
        assignmentId: widget.assignmentId,
      );
      _promotedEntryIds.add(key);
      row['stage'] = 'REMEMBERED';
    } catch (_) {
      // Best-effort; words already in REVIEW are updated through ReviewQuiz.
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _saving = false;
      _error = null;
      _saveError = null;
      _fellBackToWords = false;
      _userForcedSelfCheck = false;
      _sentenceAttemptIds.clear();
    });
    try {
      CameraPolicy policy = widget.initialPolicy ?? _fallbackPolicy;
      if (widget.initialPolicy == null) {
        try {
          policy = await widget.service.getCameraPolicy();
        } catch (_) {
          policy = _fallbackPolicy;
        }
      }
      if (!mounted) return;

      final wordsMap = <String, LearningRecord>{};
      if (widget.initialTopicWords != null &&
          widget.initialTopicWords!.isNotEmpty) {
        for (final row in widget.initialTopicWords!) {
          final id = '${row['_id'] ?? row['entryId'] ?? ''}'
              .trim()
              .toLowerCase();
          if (id.isNotEmpty) {
            wordsMap[id] = {
              ...row,
              if (row['topicId'] == null && row['categoryId'] == null)
                'topicId': widget.topicId,
            };
          }
        }
      } else {
        wordsMap.addAll(
          await loadTopicWordsMap(
            widget.service,
            widget.topicId,
            assignmentId: widget.assignmentId,
          ),
        );
      }
      if (!mounted) return;
      _wordsMap = wordsMap;

      List<SentenceReviewUnit> sentenceUnits = const [];
      final sentenceSvc = _effectiveSentenceService;
      if (sentenceSvc != null) {
        try {
          var data = await sentenceSvc.listTopicCameraSentences(
            widget.topicId,
            assignmentId: widget.assignmentId,
          );
          if (!mounted) return;
          final needsUnlock = data.units.any(
            (u) =>
                u.locked &&
                u.unit.lockReason == SentenceLockReason.wordsRequired,
          );
          if (needsUnlock) {
            final promoted = await _promoteLessonClearedLearningWords(
              wordsMap,
              policy,
            );
            if (!mounted) return;
            if (promoted > 0) {
              data = await sentenceSvc.listTopicCameraSentences(
                widget.topicId,
                assignmentId: widget.assignmentId,
              );
              if (!mounted) return;
            }
          }
          sentenceUnits = data.units
              .where((u) => !u.locked && u.words.isNotEmpty)
              .take(_maxTopicSentences)
              .map(
                (u) => SentenceReviewUnit.fromCameraSentence(
                  u,
                  topicWordsById: wordsMap,
                ),
              )
              .toList(growable: false);
        } catch (_) {
          sentenceUnits = const [];
        }
      }
      if (!mounted) return;

      var fellBack = false;
      if (sentenceUnits.isEmpty) {
        fellBack = true;
        final fallbackWords = wordsMap.values
            .map(
              (row) => CameraReviewWord.fromRecord(
                row,
                fallbackTopicId: widget.topicId,
              ),
            )
            .where((w) => w.word.isNotEmpty)
            .toList(growable: false);
        if (fallbackWords.isNotEmpty) {
          sentenceUnits = [
            SentenceReviewUnit(
              unitId: 'topic-words-fallback',
              topicId: widget.topicId,
              title: context.l10n.learnWordCameraReview,
              isFallbackWords: true,
              words: fallbackWords,
            ),
          ];
        }
      }

      setState(() {
        _policy = policy;
        _fellBackToWords = fellBack;
        _sequence = SentenceSequenceState(
          sentences: sentenceUnits,
          policy: policy,
          cameraAvailable: policy.enabled,
        );
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = learningError(
          context,
          e,
          fallback: context.l10n.learnUnableToPreparePracticeCheckYourConnection,
        );
        _loading = false;
      });
    }
  }

  void _scrollTop() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && _scroll.hasClients) _scroll.jumpTo(0);
  });

  void _handleWordResult(WordReviewOutcome outcome) {
    final seq = _sequence;
    if (seq == null) return;
    _sentenceAttemptIds.remove(seq.sentenceIndex);
    setState(() {
      _saveError = null;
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
    // Promote LEARNING words only after a verified server camera PASS — never on self-check.
    if (outcome.mode == WordCheckMode.camera &&
        outcome.passed &&
        outcome.cameraAttemptId != null &&
        outcome.cameraAttemptId!.isNotEmpty) {
      unawaited(_promoteVerifiedCameraWord(outcome.word.entryId));
    }
  }

  Future<void> _handleNext() async {
    final seq = _sequence;
    if (seq == null || _saving) return;
    final sentence = seq.currentSentence;
    final sentenceSvc = _effectiveSentenceService;

    if (sentence != null &&
        seq.isLastWordInSentence &&
        !sentence.isFallbackWords &&
        sentenceSvc != null) {
      final sIdx = seq.sentenceIndex;
      final attemptId =
          _sentenceAttemptIds[sIdx] ??= generateCameraReviewAttemptId();
      final words = buildSentenceCameraSubmissions(
        sentence: sentence,
        outcomeAtWord: (wIdx) => seq.outcomeAt(sIdx, wIdx),
      );
      setState(() {
        _saving = true;
        _saveError = null;
      });
      try {
        await sentenceSvc.submitCameraSentenceReview(
          sentence.unitId,
          CameraSentenceReviewRequest(
            attemptId: attemptId,
            contentVersion: sentence.contentVersion,
            progressAttempts: sentence.progressAttempts,
            mode: 'LEARN',
            assignmentId: widget.assignmentId,
            words: words,
          ),
        );
        if (!mounted) return;
        _sentenceAttemptIds.remove(sIdx);
        setState(() {
          _saving = false;
          seq.advance();
          _userForcedSelfCheck = false;
        });
        _scrollTop();
      } catch (e) {
        if (!mounted) return;
        final classified = classifySentenceError(e);
        setState(() {
          _saving = false;
          _saveError = classified.message;
        });
        if (classified.reloadUnits) {
          _sentenceAttemptIds.remove(sIdx);
          unawaited(_load());
        }
      }
      return;
    }

    setState(() {
      _saveError = null;
      seq.advance();
      _userForcedSelfCheck = false;
    });
    _scrollTop();
  }

  void _handleRetryMissed() {
    final seq = _sequence;
    if (seq == null) return;
    final retrySeq = seq.buildRetryState(
      retryTitle: context.l10n.learnSummaryWordsToRetry,
    );
    if (retrySeq.isEmpty) return;
    setState(() {
      _sequence = retrySeq;
      _userForcedSelfCheck = false;
      _saveError = null;
      _sentenceAttemptIds.clear();
    });
    _scrollTop();
  }

  @override
  Widget build(BuildContext context) {
    final seq = _sequence;
    final scheme = Theme.of(context).colorScheme;
    final title = _fellBackToWords
        ? context.l10n.learnWordCameraReview
        : context.l10n.learnEndTopicSentenceReview;

    return AppPage(
      title: title,
      contentMaxWidth: 680,
      onBack: () => Navigator.pop(context, seq?.completed == true),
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
            else if (_error != null) ...[
              Notice(_error!),
              const SizedBox(height: 12),
              FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: _load,
                child: Text(context.l10n.retry),
              ),
            ] else if (seq == null || seq.isEmpty)
              EmptyView(
                title: context.l10n.learnNoLessonsYet,
                description: context.l10n.learnComeBackWhenThisTopicHasMore,
                action: FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () => Navigator.pop(context, true),
                  child: Text(context.l10n.learnBackToTopic),
                ),
              )
            else if (seq.completed)
              CameraReviewSummaryCard(
                title: title,
                passedCount: seq.passedWordSteps,
                totalCount: seq.totalWordSteps,
                wordsToRetry: seq.wordsToRetry,
                primaryLabel: context.l10n.learnFinishAndBack,
                onPrimary: () => Navigator.pop(context, true),
                onRetryMissed: seq.wordsToRetry.isNotEmpty
                    ? _handleRetryMissed
                    : null,
              )
            else ...[
              if (_saveError != null) ...[
                Semantics(
                  liveRegion: true,
                  child: Notice(
                    _saveError!,
                    key: const ValueKey('sentence-camera-save-error'),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (_fellBackToWords) ...[
                Semantics(
                  liveRegion: true,
                  child: Notice(
                    context.l10n.learnFallbackWordRecallNote,
                    key: const ValueKey('topic-sentence-fallback-note'),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    _fellBackToWords
                        ? context.l10n.learnSignWordInOrder(
                            seq.wordIndex + 1,
                            seq.currentSentence!.words.length,
                            seq.currentWord!.word,
                          )
                        : context.l10n.learnSentenceProgressCounter(
                            seq.sentenceIndex + 1,
                            seq.sentences.length,
                          ),
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  Text(
                    '${seq.completedWordSteps}/${seq.totalWordSteps}',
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
                  value: seq.overallProgress,
                  minHeight: 7,
                ),
              ),
              const SizedBox(height: 12),
              if (!_fellBackToWords) ...[
                SentenceWordChipsBar(
                  sentence: seq.currentSentence!,
                  activeWordIndex: seq.wordIndex,
                  outcomeAtWord: (wIdx) =>
                      seq.outcomeAt(seq.sentenceIndex, wIdx),
                ),
                const SizedBox(height: 12),
              ],
              Builder(
                builder: (context) {
                  final word = seq.currentWord!;
                  final sentence = seq.currentSentence!;
                  final resolved = seq.resolveMode(
                    word,
                    userForcedSelfCheck: _userForcedSelfCheck,
                  );
                  final nextLabel = seq.isLastStep
                      ? context.l10n.learnViewSummary
                      : seq.isLastWordInSentence
                      ? context.l10n.learnNextSentence
                      : context.l10n.learnNextWord;
                  return CameraReviewStageCard(
                    key: ValueKey(
                      'sentence-stage-${seq.sentenceIndex}-${seq.wordIndex}-${word.entryId}',
                    ),
                    word: word,
                    service: widget.service,
                    policy: _policy,
                    stage: seq.stage,
                    checkMode: resolved.mode,
                    fallbackReason: resolved.reason,
                    referenceVideoUrl: sentence.videoUrl,
                    existingOutcome: seq.currentOutcome,
                    submitCameraAttempt:
                        word.topicId.isNotEmpty && sentence.orderApproved,
                    assignmentId: widget.assignmentId,
                    landmarkSourceFactory: widget.landmarkSourceFactory,
                    busy: _saving,
                    nextLabel: nextLabel,
                    onStageChanged: (next) => setState(() => seq.stage = next),
                    onResult: _handleWordResult,
                    onNext: () => unawaited(_handleNext()),
                    onRetryWord: () => setState(() {
                      _sentenceAttemptIds.remove(seq.sentenceIndex);
                      _saveError = null;
                      seq.retryCurrentWord();
                      _userForcedSelfCheck = false;
                    }),
                    onForceSelfCheck: sentence.orderApproved
                        ? () => setState(() => _userForcedSelfCheck = true)
                        : null,
                    onCameraUnavailable: ({required permissionDenied}) =>
                        setState(() {
                          seq.markCameraUnavailable(
                            permissionDenied: permissionDenied,
                          );
                          seq.stage = ReviewStage.prepare;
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
