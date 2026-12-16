import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import 'camera_practice/camera_api_model.dart';

/// Clear 3-step learner state for camera and self-check review flows.
enum ReviewStage { prepare, signing, result }

/// Per-word verification mode: on-device template matching or self-check fallback.
enum WordCheckMode { camera, selfCheck }

/// Why a word fell back to self-check.
enum SelfCheckFallbackReason {
  noTemplate,
  noCamera,
  permissionDenied,
  userSelected,
}

/// Combined review session mode on Ôn tập / Ôn hôm nay.
enum CombinedReviewMode { combined, wordCamera, sentenceCamera }

CombinedReviewMode parseCombinedReviewMode(String value) => switch (value) {
  'WORD_CAMERA' => CombinedReviewMode.wordCamera,
  'SENTENCE_CAMERA' => CombinedReviewMode.sentenceCamera,
  _ => CombinedReviewMode.combined,
};

String combinedReviewModeApiValue(CombinedReviewMode mode) => switch (mode) {
  CombinedReviewMode.combined => 'COMBINED',
  CombinedReviewMode.wordCamera => 'WORD_CAMERA',
  CombinedReviewMode.sentenceCamera => 'SENTENCE_CAMERA',
};

/// Single word entry enriched with optional reference media and sign template.
class CameraReviewWord {
  const CameraReviewWord({
    required this.entryId,
    required this.topicId,
    required this.word,
    this.definition = '',
    this.usageExample = '',
    this.videoUrl = '',
    this.thumbnailUrl = '',
    this.imageUrls = const [],
    this.signTemplate,
    this.cameraExempt = false,
    this.answerMaskKind,
    this.answerMasked = false,
  });

  factory CameraReviewWord.fromRecord(
    LearningRecord record, {
    String fallbackTopicId = '',
  }) {
    final rawImages = record['imageUrls'];
    final images = rawImages is List
        ? rawImages.whereType<String>().toList(growable: false)
        : const <String>[];
    final rawTemplate = record['signTemplate'];
    return CameraReviewWord(
      entryId: '${record['entryId'] ?? record['_id'] ?? ''}'.trim(),
      topicId: '${record['topicId'] ?? fallbackTopicId}'.trim(),
      word: '${record['word'] ?? record['correctAnswer'] ?? ''}'.trim(),
      definition: '${record['definition'] ?? ''}'.trim(),
      usageExample: '${record['usageExample'] ?? ''}'.trim(),
      videoUrl: '${record['videoUrl'] ?? ''}'.trim(),
      thumbnailUrl: '${record['thumbnailUrl'] ?? ''}'.trim(),
      imageUrls: images,
      signTemplate: rawTemplate is Map
          ? Map<String, dynamic>.from(rawTemplate)
          : null,
      cameraExempt: record['cameraExempt'] == true,
      answerMaskKind: record['answerMaskKind'] as String?,
      answerMasked: record['answerMasked'] == true,
    );
  }

  final String entryId;
  final String topicId;
  final String word;
  final String definition;
  final String usageExample;
  final String videoUrl;
  final String thumbnailUrl;
  final List<String> imageUrls;
  final Map<String, dynamic>? signTemplate;
  final bool cameraExempt;
  final String? answerMaskKind;
  final bool answerMasked;

  SignTemplateRef? get templateRef => SignTemplateRef.decode(signTemplate);

  bool hasTemplate(CameraPolicy? policy) {
    if (cameraExempt) return false;
    final ref = templateRef;
    if (ref == null) return false;
    return policy != null ? ref.available(policy) : ref.status == 'READY';
  }

  LearningRecord toLearningRecord() => {
    '_id': entryId,
    'entryId': entryId,
    'topicId': topicId,
    'word': word,
    'definition': definition,
    'usageExample': usageExample,
    'videoUrl': videoUrl,
    'thumbnailUrl': thumbnailUrl,
    'imageUrls': imageUrls,
    'signTemplate': signTemplate,
    'cameraExempt': cameraExempt,
    'answerMaskKind': answerMaskKind,
    'answerMasked': answerMasked,
  };

  CameraReviewWord mergeWith(LearningRecord? enrichment) {
    if (enrichment == null) return this;
    final other = CameraReviewWord.fromRecord(
      enrichment,
      fallbackTopicId: topicId,
    );
    return CameraReviewWord(
      entryId: entryId.isNotEmpty ? entryId : other.entryId,
      topicId: topicId.isNotEmpty ? topicId : other.topicId,
      word: word.isNotEmpty ? word : other.word,
      definition: definition.isNotEmpty ? definition : other.definition,
      usageExample: usageExample.isNotEmpty ? usageExample : other.usageExample,
      videoUrl: videoUrl.isNotEmpty ? videoUrl : other.videoUrl,
      thumbnailUrl: thumbnailUrl.isNotEmpty ? thumbnailUrl : other.thumbnailUrl,
      imageUrls: imageUrls.isNotEmpty ? imageUrls : other.imageUrls,
      signTemplate: signTemplate ?? other.signTemplate,
      cameraExempt: cameraExempt || other.cameraExempt,
      answerMaskKind: answerMaskKind ?? other.answerMaskKind,
      answerMasked: answerMasked || other.answerMasked,
    );
  }
}

/// Sentence review unit containing ordered constituent words to sign.
class SentenceReviewUnit {
  const SentenceReviewUnit({
    required this.unitId,
    required this.topicId,
    required this.title,
    required this.words,
    this.sentenceText,
    this.videoUrl,
    this.rawUnit,
  });

  final String unitId;
  final String topicId;
  final String title;
  final String? sentenceText;
  final String? videoUrl;
  final List<CameraReviewWord> words;
  final SentenceUnitItem? rawUnit;

  String get displayText =>
      (sentenceText != null && sentenceText!.trim().isNotEmpty)
      ? sentenceText!.trim()
      : title;
}

/// Result recorded for one word step in a sentence or word review flow.
class WordReviewOutcome {
  const WordReviewOutcome({
    required this.word,
    required this.passed,
    required this.mode,
    this.score,
    this.quality,
    this.durationMs,
    this.attempts = 1,
  });

  final CameraReviewWord word;
  final bool passed;
  final WordCheckMode mode;
  final double? score;
  final double? quality;
  final int? durationMs;
  final int attempts;
}

/// Pure state machine for signing words of sentences in order (Section A)
/// and falling back to self-check whenever camera or template is unavailable.
class SentenceSequenceState {
  SentenceSequenceState({
    required List<SentenceReviewUnit> sentences,
    this.policy,
    this.cameraAvailable = true,
    this.cameraPermissionDenied = false,
  }) : sentences = List.unmodifiable(
         sentences.where((s) => s.words.isNotEmpty),
       );

  final List<SentenceReviewUnit> sentences;
  final CameraPolicy? policy;
  bool cameraAvailable;
  bool cameraPermissionDenied;

  int sentenceIndex = 0;
  int wordIndex = 0;
  bool completed = false;
  ReviewStage stage = ReviewStage.prepare;

  /// Keyed by "$sentenceIndex:$wordIndex" so repeated words across sentences
  /// keep distinct per-position results while summary deduplicates by entryId.
  final Map<String, WordReviewOutcome> outcomes = {};

  bool get isEmpty => sentences.isEmpty;

  SentenceReviewUnit? get currentSentence =>
      completed || sentenceIndex >= sentences.length
      ? null
      : sentences[sentenceIndex];

  CameraReviewWord? get currentWord {
    final s = currentSentence;
    if (s == null || wordIndex >= s.words.length) return null;
    return s.words[wordIndex];
  }

  String positionKey(int sIdx, int wIdx) => '$sIdx:$wIdx';

  WordReviewOutcome? outcomeAt(int sIdx, int wIdx) =>
      outcomes[positionKey(sIdx, wIdx)];

  WordReviewOutcome? get currentOutcome =>
      currentWord == null ? null : outcomeAt(sentenceIndex, wordIndex);

  ({WordCheckMode mode, SelfCheckFallbackReason? reason}) resolveMode(
    CameraReviewWord word, {
    bool userForcedSelfCheck = false,
  }) {
    if (userForcedSelfCheck) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.userSelected,
      );
    }
    if (cameraPermissionDenied) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.permissionDenied,
      );
    }
    if (!cameraAvailable) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noCamera,
      );
    }
    if (!word.hasTemplate(policy)) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noTemplate,
      );
    }
    return (mode: WordCheckMode.camera, reason: null);
  }

  void markCameraUnavailable({bool permissionDenied = false}) {
    if (permissionDenied) {
      cameraPermissionDenied = true;
    } else {
      cameraAvailable = false;
    }
  }

  void beginSigning() {
    if (!completed) stage = ReviewStage.signing;
  }

  void recordCurrentWord({
    required bool passed,
    required WordCheckMode mode,
    double? score,
    double? quality,
    int? durationMs,
  }) {
    final word = currentWord;
    if (word == null) return;
    final key = positionKey(sentenceIndex, wordIndex);
    final prev = outcomes[key];
    outcomes[key] = WordReviewOutcome(
      word: word,
      passed: passed,
      mode: mode,
      score: score,
      quality: quality,
      durationMs: durationMs,
      attempts: (prev?.attempts ?? 0) + 1,
    );
    stage = ReviewStage.result;
  }

  void retryCurrentWord() {
    if (completed) return;
    stage = ReviewStage.prepare;
  }

  bool get isLastWordInSentence {
    final s = currentSentence;
    return s != null && wordIndex >= s.words.length - 1;
  }

  bool get isLastSentence => sentenceIndex >= sentences.length - 1;

  bool get isLastStep => isLastWordInSentence && isLastSentence;

  void advance() {
    if (completed || isEmpty) {
      completed = true;
      return;
    }
    final s = currentSentence!;
    if (wordIndex + 1 < s.words.length) {
      wordIndex++;
      stage = ReviewStage.prepare;
      return;
    }
    if (sentenceIndex + 1 < sentences.length) {
      sentenceIndex++;
      wordIndex = 0;
      stage = ReviewStage.prepare;
      return;
    }
    completed = true;
  }

  int get totalWordSteps =>
      sentences.fold<int>(0, (sum, unit) => sum + unit.words.length);

  int get completedWordSteps => outcomes.length;

  int get passedWordSteps => outcomes.values.where((o) => o.passed).length;

  double get overallProgress {
    final total = totalWordSteps;
    if (total <= 0) return 1;
    if (completed) return 1;
    var doneBefore = 0;
    for (var i = 0; i < sentenceIndex && i < sentences.length; i++) {
      doneBefore += sentences[i].words.length;
    }
    final currentDone = stage == ReviewStage.result ? 1 : 0;
    return ((doneBefore + wordIndex + currentDone) / total).clamp(0.0, 1.0);
  }

  /// Distinct list of words that were not passed, preserving first appearance order.
  List<CameraReviewWord> get wordsToRetry {
    final seen = <String>{};
    final missed = <CameraReviewWord>[];
    for (var sIdx = 0; sIdx < sentences.length; sIdx++) {
      final s = sentences[sIdx];
      for (var wIdx = 0; wIdx < s.words.length; wIdx++) {
        final outcome = outcomeAt(sIdx, wIdx);
        if (outcome != null && !outcome.passed) {
          final key = outcome.word.entryId.isNotEmpty
              ? outcome.word.entryId
              : outcome.word.word;
          if (seen.add(key)) missed.add(outcome.word);
        }
      }
    }
    return List.unmodifiable(missed);
  }

  /// Build a fresh retry state machine containing only missed words.
  SentenceSequenceState buildRetryState({required String retryTitle}) {
    final missed = wordsToRetry;
    if (missed.isEmpty) {
      return SentenceSequenceState(
        sentences: const [],
        policy: policy,
        cameraAvailable: cameraAvailable,
        cameraPermissionDenied: cameraPermissionDenied,
      );
    }
    return SentenceSequenceState(
      sentences: [
        SentenceReviewUnit(
          unitId: 'retry',
          topicId: missed.first.topicId,
          title: retryTitle,
          words: missed,
        ),
      ],
      policy: policy,
      cameraAvailable: cameraAvailable,
      cameraPermissionDenied: cameraPermissionDenied,
    );
  }
}

/// Items inside a combined ("Ôn kết hợp") session.
sealed class CombinedReviewItem {
  const CombinedReviewItem();
}

class CombinedWordItem extends CombinedReviewItem {
  const CombinedWordItem(this.word);
  final CameraReviewWord word;
}

class CombinedSentenceItem extends CombinedReviewItem {
  const CombinedSentenceItem(this.sentence);
  final SentenceReviewUnit sentence;
}

/// Interleaves single-word camera recall with sentence review items.
/// Default cadence: up to [wordsPerSentence] word recalls per sentence item.
List<CombinedReviewItem> interleaveCombinedReviewItems({
  required List<CameraReviewWord> words,
  required List<SentenceReviewUnit> sentences,
  int wordsPerSentence = 2,
}) {
  final step = wordsPerSentence < 1 ? 1 : wordsPerSentence;
  final result = <CombinedReviewItem>[];
  var w = 0;
  var s = 0;
  while (w < words.length || s < sentences.length) {
    for (var k = 0; k < step && w < words.length; k++) {
      result.add(CombinedWordItem(words[w++]));
    }
    if (s < sentences.length) {
      result.add(CombinedSentenceItem(sentences[s++]));
    }
  }
  return List.unmodifiable(result);
}

/// Build topic sentence units enriched with word templates and media.
/// Uses `ARRANGE_SIGNS` options when approved to get constituent words;
/// otherwise falls back to a single self-check unit for the sentence video.
Future<List<SentenceReviewUnit>> buildSentenceReviewUnits({
  required List<SentenceUnitItem> unlockedUnits,
  required SentenceService sentenceService,
  required Map<String, LearningRecord> topicWordsById,
  required bool reviewMode,
  int maxUnits = 5,
}) async {
  final picked = unlockedUnits
      .where((u) => !u.locked)
      .take(maxUnits)
      .toList(growable: false);
  final built = <SentenceReviewUnit>[];
  for (final unit in picked) {
    final words = <CameraReviewWord>[];
    String? videoUrl = unit.videoUrl;
    if (unit.availableExerciseTypes.contains(
      SentenceExerciseType.arrangeSigns,
    )) {
      try {
        final ex = reviewMode
            ? await sentenceService.startReviewExercise(
                unit.id,
                SentenceExerciseType.arrangeSigns,
              )
            : await sentenceService.startExercise(
                unit.id,
                SentenceExerciseType.arrangeSigns,
              );
        videoUrl = ex.videoUrl.isNotEmpty ? ex.videoUrl : videoUrl;
        for (final opt in ex.options) {
          final raw = topicWordsById[opt.id.toLowerCase()];
          final base = CameraReviewWord(
            entryId: opt.id,
            topicId: unit.topicId,
            word: opt.text,
          );
          words.add(base.mergeWith(raw));
        }
      } catch (_) {
        // Fall back to whole-sentence self-check if arrange exercise is unavailable.
      }
    }
    if (words.isEmpty) {
      // shortcut: backend GET /topics/:id/sentences omits constituentEntryIds &
      // vietnameseMeaning; upgrade when backend exposes constituent word metadata.
      words.add(
        CameraReviewWord(
          entryId: unit.id,
          topicId: unit.topicId,
          word: unit.title,
          videoUrl: videoUrl ?? '',
        ),
      );
    }
    built.add(
      SentenceReviewUnit(
        unitId: unit.id,
        topicId: unit.topicId,
        title: unit.title,
        videoUrl: videoUrl,
        words: List.unmodifiable(words),
        rawUnit: unit,
      ),
    );
  }
  return List.unmodifiable(built);
}

/// Fetches topic word records across pages into an entryId-keyed lookup map.
Future<Map<String, LearningRecord>> loadTopicWordsMap(
  LearningService service,
  String topicId, {
  int maxPages = 5,
}) async {
  final map = <String, LearningRecord>{};
  if (topicId.trim().isEmpty) return map;
  try {
    final first = await service.topic(topicId, page: 1, stage: 'ALL');
    for (final row in first.items) {
      final id = '${row['_id'] ?? ''}'.trim().toLowerCase();
      if (id.isNotEmpty) map[id] = row;
    }
    final totalPages = first.pages.clamp(1, maxPages);
    for (var p = 2; p <= totalPages; p++) {
      final page = await service.topic(topicId, page: p, stage: 'ALL');
      for (final row in page.items) {
        final id = '${row['_id'] ?? ''}'.trim().toLowerCase();
        if (id.isNotEmpty) map[id] = row;
      }
    }
  } catch (_) {
    // Enrichment is best-effort; words without templates fall back to self-check.
  }
  return map;
}
