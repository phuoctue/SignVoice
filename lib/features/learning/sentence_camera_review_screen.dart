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
/// signs each sentence's words in order with camera template matching,
/// uses self-check when a word has no template or camera is unavailable,
/// and falls back to topic word camera recall if the topic has no sentences.
class TopicSentenceCameraReviewScreen extends StatefulWidget {
  const TopicSentenceCameraReviewScreen({
    super.key,
    required this.topicId,
    required this.service,
    this.sentenceService,
    this.initialTopicWords,
    this.initialPolicy,
    this.landmarkSourceFactory,
  });

  final String topicId;
  final LearningService service;
  final SentenceService? sentenceService;
  final List<LearningRecord>? initialTopicWords;
  final CameraPolicy? initialPolicy;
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
    qualityThreshold: 0.80,
    scorerVersion: 'landmark-dtw-v2',
    bypassReasons: cameraBypassReasons,
  );

  final _scroll = ScrollController();
  bool _loading = true;
  String? _error;
  bool _fellBackToWords = false;
  bool _userForcedSelfCheck = false;
  CameraPolicy _policy = _fallbackPolicy;
  SentenceSequenceState? _sequence;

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
      _fellBackToWords = false;
      _userForcedSelfCheck = false;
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
          if (id.isNotEmpty) wordsMap[id] = row;
        }
      } else {
        wordsMap.addAll(await loadTopicWordsMap(widget.service, widget.topicId));
      }
      if (!mounted) return;

      List<SentenceReviewUnit> sentenceUnits = const [];
      final sentenceSvc = _effectiveSentenceService;
      if (sentenceSvc != null) {
        try {
          final data = await sentenceSvc.listTopicSentences(widget.topicId);
          if (!mounted) return;
          sentenceUnits = await buildSentenceReviewUnits(
            unlockedUnits: data.units,
            sentenceService: sentenceSvc,
            topicWordsById: wordsMap,
            reviewMode: false,
            maxUnits: 5,
          );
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

  void _handleNext() {
    final seq = _sequence;
    if (seq == null) return;
    setState(() {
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
                    submitCameraAttempt: word.topicId.isNotEmpty,
                    landmarkSourceFactory: widget.landmarkSourceFactory,
                    nextLabel: nextLabel,
                    onStageChanged: (next) => setState(() => seq.stage = next),
                    onResult: _handleWordResult,
                    onNext: _handleNext,
                    onRetryWord: () => setState(() {
                      seq.retryCurrentWord();
                      _userForcedSelfCheck = false;
                    }),
                    onForceSelfCheck: () =>
                        setState(() => _userForcedSelfCheck = true),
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
