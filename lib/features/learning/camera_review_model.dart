import 'dart:math';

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
  cameraDisabled,
  provisionalOrder,
  userSelected,
}

/// Maps client self-check fallback reasons to the RVBE backend enum
/// (`NO_CAMERA | PERMISSION_DENIED | NO_TEMPLATE | CAMERA_DISABLED`).
String selfCheckBypassReason(SelfCheckFallbackReason? reason) => switch (reason) {
  SelfCheckFallbackReason.noCamera => 'NO_CAMERA',
  SelfCheckFallbackReason.permissionDenied => 'PERMISSION_DENIED',
  SelfCheckFallbackReason.noTemplate => 'NO_TEMPLATE',
  SelfCheckFallbackReason.cameraDisabled ||
  SelfCheckFallbackReason.provisionalOrder ||
  SelfCheckFallbackReason.userSelected ||
  null => 'CAMERA_DISABLED',
};

/// Generates a 32-character hex attemptId matching `^[A-Za-z0-9_-]{8,64}$`.
String generateCameraReviewAttemptId() => List.generate(
  16,
  (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
).join();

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
    this.stage,
    this.cameraStatus,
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
    final explicitTopic =
        '${record['topicId'] ?? record['categoryId'] ?? ''}'.trim();
    return CameraReviewWord(
      entryId: '${record['entryId'] ?? record['_id'] ?? ''}'.trim(),
      topicId: explicitTopic.isNotEmpty ? explicitTopic : fallbackTopicId.trim(),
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
      stage: record['stage'] as String?,
      cameraStatus: record['cameraStatus'] as String?,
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
  final String? stage;
  final String? cameraStatus;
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
    if (stage != null) 'stage': stage,
    if (cameraStatus != null) 'cameraStatus': cameraStatus,
    'answerMaskKind': answerMaskKind,
    'answerMasked': answerMasked,
  };

  /// Merges enrichment metadata from the word's catalog record.
  /// When [enrichment] carries an explicit `topicId`/`categoryId`, it takes
  /// precedence so cross-topic constituent words keep their real category ID.
  CameraReviewWord mergeWith(LearningRecord? enrichment) {
    if (enrichment == null) return this;
    final explicitTopic =
        '${enrichment['topicId'] ?? enrichment['categoryId'] ?? ''}'.trim();
    final other = CameraReviewWord.fromRecord(
      enrichment,
      fallbackTopicId: topicId,
    );
    return CameraReviewWord(
      entryId: entryId.isNotEmpty ? entryId : other.entryId,
      topicId: explicitTopic.isNotEmpty
          ? explicitTopic
          : (topicId.isNotEmpty ? topicId : other.topicId),
      word: word.isNotEmpty ? word : other.word,
      definition: definition.isNotEmpty ? definition : other.definition,
      usageExample: usageExample.isNotEmpty ? usageExample : other.usageExample,
      videoUrl: videoUrl.isNotEmpty ? videoUrl : other.videoUrl,
      thumbnailUrl: thumbnailUrl.isNotEmpty ? thumbnailUrl : other.thumbnailUrl,
      imageUrls: imageUrls.isNotEmpty ? imageUrls : other.imageUrls,
      signTemplate: signTemplate ?? other.signTemplate,
      cameraExempt: cameraExempt || other.cameraExempt,
      stage: stage ?? other.stage,
      cameraStatus: cameraStatus ?? other.cameraStatus,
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
    this.contentVersion = 1,
    this.progressAttempts = 0,
    this.orderApproved = true,
    this.orderReviewStatus,
    this.isFallbackWords = false,
    this.rawUnit,
  });

  factory SentenceReviewUnit.fromCameraSentence(
    CameraSentenceUnit unit, {
    Map<String, LearningRecord> topicWordsById = const {},
  }) {
    final words = unit.words
        .map((w) {
          final wordTopic = (w.topicId ?? '').trim();
          final base = CameraReviewWord(
            entryId: w.entryId,
            topicId: wordTopic.isNotEmpty ? wordTopic : unit.topicId,
            word: w.word,
            videoUrl: w.videoUrl,
            thumbnailUrl: w.thumbnailUrl,
            signTemplate: w.signTemplate,
            cameraExempt: w.cameraExempt,
          );
          final enrichment = topicWordsById[w.entryId.toLowerCase()];
          if (enrichment == null) return base;
          // Preserve RVBE's per-word topicId over any synthetic unit.topicId tag.
          final safeEnrichment = wordTopic.isNotEmpty
              ? LearningRecord.from({...enrichment, 'topicId': wordTopic})
              : enrichment;
          return base.mergeWith(safeEnrichment);
        })
        .toList(growable: false);
    return SentenceReviewUnit(
      unitId: unit.id,
      topicId: unit.topicId,
      title: unit.title,
      sentenceText: unit.vietnameseMeaning,
      videoUrl: unit.videoUrl,
      contentVersion: unit.contentVersion,
      progressAttempts: unit.progressAttempts,
      orderApproved: unit.orderApproved,
      orderReviewStatus: unit.orderReviewStatus,
      words: List.unmodifiable(words),
      rawUnit: unit.unit,
    );
  }

  /// Decodes a `SENTENCE` question's embedded `sentence` DTO from a mixed
  /// `CAMERA` review quiz (`POST /learning/review/start` or `GET /quizzes/:id`).
  static SentenceReviewUnit? fromQuizSentenceJson(
    Map<String, dynamic> raw, {
    String fallbackTopicId = '',
    Map<String, LearningRecord> topicWordsById = const {},
  }) {
    final strict = decodeCameraSentenceUnit(raw);
    if (strict != null && !strict.locked) {
      return SentenceReviewUnit.fromCameraSentence(
        strict,
        topicWordsById: topicWordsById,
      );
    }
    final id = '${raw['id'] ?? raw['unitId'] ?? ''}'.trim().toLowerCase();
    final topicId = '${raw['topicId'] ?? fallbackTopicId}'.trim().toLowerCase();
    if (id.isEmpty) return null;
    final rawWords = raw['words'];
    if (rawWords is! List || rawWords.isEmpty) return null;
    final words = <CameraReviewWord>[];
    for (final entry in rawWords) {
      if (entry is! Map) continue;
      final rawWord = Map<String, dynamic>.from(entry);
      final explicitTopic =
          '${rawWord['topicId'] ?? rawWord['categoryId'] ?? ''}'.trim();
      final base = CameraReviewWord.fromRecord(
        rawWord,
        fallbackTopicId: topicId,
      );
      if (base.entryId.isEmpty || base.word.isEmpty) continue;
      final enrichment = topicWordsById[base.entryId.toLowerCase()];
      final safeEnrichment = enrichment != null && explicitTopic.isNotEmpty
          ? LearningRecord.from({...enrichment, 'topicId': explicitTopic})
          : enrichment;
      words.add(base.mergeWith(safeEnrichment));
    }
    if (words.isEmpty) return null;
    final meaning = '${raw['vietnameseMeaning'] ?? ''}'.trim();
    final title = '${raw['title'] ?? ''}'.trim();
    return SentenceReviewUnit(
      unitId: id,
      topicId: topicId,
      title: title.isNotEmpty ? title : meaning,
      sentenceText: meaning.isNotEmpty ? meaning : title,
      videoUrl: raw['videoUrl'] is String
          ? (raw['videoUrl'] as String).trim()
          : null,
      contentVersion: (raw['contentVersion'] as num?)?.toInt() ?? 1,
      progressAttempts: (raw['progressAttempts'] as num?)?.toInt() ?? 0,
      orderApproved: raw['orderApproved'] != false,
      orderReviewStatus: raw['orderReviewStatus'] as String?,
      words: List.unmodifiable(words),
    );
  }

  final String unitId;
  final String topicId;
  final String title;
  final String? sentenceText;
  final String? videoUrl;
  final int contentVersion;
  final int progressAttempts;
  final bool orderApproved;
  final String? orderReviewStatus;
  final bool isFallbackWords;
  final List<CameraReviewWord> words;
  final SentenceUnitItem? rawUnit;

  String get displayText =>
      (sentenceText != null && sentenceText!.trim().isNotEmpty)
      ? sentenceText!.trim()
      : title;

  SentenceReviewUnit copyWith({int? progressAttempts}) => SentenceReviewUnit(
    unitId: unitId,
    topicId: topicId,
    title: title,
    sentenceText: sentenceText,
    videoUrl: videoUrl,
    contentVersion: contentVersion,
    progressAttempts: progressAttempts ?? this.progressAttempts,
    orderApproved: orderApproved,
    orderReviewStatus: orderReviewStatus,
    isFallbackWords: isFallbackWords,
    words: words,
    rawUnit: rawUnit,
  );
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
    this.cameraAttemptId,
    this.fallbackReason,
    this.attempts = 1,
  });

  final CameraReviewWord word;
  final bool passed;
  final WordCheckMode mode;
  final double? score;
  final double? quality;
  final int? durationMs;

  /// Verified server receipt ID from `POST /learning/topics/:topicId/camera-attempts`.
  /// Always `null` when [mode] is [WordCheckMode.selfCheck].
  final String? cameraAttemptId;

  /// Why self-check was used (maps to RVBE `bypassReason`).
  final SelfCheckFallbackReason? fallbackReason;
  final int attempts;
}

/// Builds the ordered per-word submissions for `POST /learning/sentences/:id/camera-review`.
/// Guarantees self-check outcomes are never misrepresented as camera PASS,
/// and provisional-order sentences only emit `SELF_CHECK`.
List<CameraSentenceWordSubmission> buildSentenceCameraSubmissions({
  required SentenceReviewUnit sentence,
  required WordReviewOutcome? Function(int wordIndex) outcomeAtWord,
}) {
  final list = <CameraSentenceWordSubmission>[];
  for (var i = 0; i < sentence.words.length; i++) {
    final word = sentence.words[i];
    final outcome = outcomeAtWord(i);
    if (outcome == null) continue;
    final canSendCamera =
        sentence.orderApproved &&
        outcome.mode == WordCheckMode.camera &&
        outcome.cameraAttemptId != null &&
        outcome.cameraAttemptId!.isNotEmpty;
    if (canSendCamera) {
      list.add(
        CameraSentenceWordSubmission.camera(
          entryId: word.entryId,
          passed: outcome.passed,
          cameraAttemptId: outcome.cameraAttemptId!,
        ),
      );
    } else {
      list.add(
        CameraSentenceWordSubmission.selfCheck(
          entryId: word.entryId,
          passed: outcome.passed,
          bypassReason: selfCheckBypassReason(
            !sentence.orderApproved
                ? SelfCheckFallbackReason.provisionalOrder
                : outcome.fallbackReason,
          ),
        ),
      );
    }
  }
  return List.unmodifiable(list);
}

/// Pure state machine for signing words of sentences in order (Section A)
/// and falling back to self-check whenever camera, template, or approved order
/// is unavailable.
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
    final sentence = currentSentence;
    if (sentence != null && !sentence.orderApproved) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.provisionalOrder,
      );
    }
    if (!word.hasTemplate(policy)) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noTemplate,
      );
    }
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
    if (policy?.enabled == false) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.cameraDisabled,
      );
    }
    if (!cameraAvailable) {
      return (
        mode: WordCheckMode.selfCheck,
        reason: SelfCheckFallbackReason.noCamera,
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
    String? cameraAttemptId,
    SelfCheckFallbackReason? fallbackReason,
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
      cameraAttemptId: mode == WordCheckMode.camera ? cameraAttemptId : null,
      fallbackReason: mode == WordCheckMode.selfCheck ? fallbackReason : null,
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
          isFallbackWords: true,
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

/// Fetches collection library word records across pages into an entryId-keyed map.
/// Stops early once every ID in [neededEntryIds] (when non-empty) has been found.
Future<Map<String, LearningRecord>> loadCollectionWordsMap(
  LearningService service,
  String collectionId, {
  Set<String> neededEntryIds = const {},
  int maxPages = 20,
}) async {
  final map = <String, LearningRecord>{};
  final id = collectionId.trim();
  if (id.isEmpty) return map;
  final needed = neededEntryIds
      .map((e) => e.trim().toLowerCase())
      .where((e) => e.isNotEmpty)
      .toSet();
  void absorb(LearningRecord response) {
    final items = response['items'];
    if (items is! List) return;
    for (final raw in items) {
      if (raw is! Map) continue;
      final row = LearningRecord.from(raw);
      if (row['isPersonal'] == true) continue;
      final entryId = '${row['_id'] ?? row['entryId'] ?? ''}'
          .trim()
          .toLowerCase();
      if (entryId.isNotEmpty) map[entryId] = row;
    }
  }

  try {
    final path = '/sign-collections/$id';
    final first = await service.collectionRead(path, page: 1);
    absorb(first);
    if (needed.isNotEmpty && needed.every(map.containsKey)) return map;
    final pagination = first['pagination'];
    final rawPages = pagination is Map ? (pagination['pages'] as num?)?.toInt() : 1;
    final totalPages = (rawPages ?? 1).clamp(1, maxPages);
    for (var p = 2; p <= totalPages; p++) {
      final next = await service.collectionRead(path, page: p);
      absorb(next);
      if (needed.isNotEmpty && needed.every(map.containsKey)) break;
    }
  } catch (_) {}
  return map;
}

/// Fetches topic word records across pages into an entryId-keyed lookup map.
Future<Map<String, LearningRecord>> loadTopicWordsMap(
  LearningService service,
  String topicId, {
  String? assignmentId,
  int maxPages = 5,
}) async {
  final map = <String, LearningRecord>{};
  if (topicId.trim().isEmpty) return map;
  try {
    final first = await service.topic(
      topicId,
      page: 1,
      stage: 'ALL',
      assignmentId: assignmentId,
    );
    for (final row in first.items) {
      final id = '${row['_id'] ?? ''}'.trim().toLowerCase();
      if (id.isNotEmpty) {
        map[id] = {
          ...row,
          if (row['topicId'] == null && row['categoryId'] == null)
            'topicId': topicId,
        };
      }
    }
    final totalPages = first.pages.clamp(1, maxPages);
    for (var p = 2; p <= totalPages; p++) {
      final page = await service.topic(
        topicId,
        page: p,
        stage: 'ALL',
        assignmentId: assignmentId,
      );
      for (final row in page.items) {
        final id = '${row['_id'] ?? ''}'.trim().toLowerCase();
        if (id.isNotEmpty) {
          map[id] = {
            ...row,
            if (row['topicId'] == null && row['categoryId'] == null)
              'topicId': topicId,
          };
        }
      }
    }
  } catch (_) {
    // Enrichment is best-effort; words without templates fall back to self-check.
  }
  return map;
}
