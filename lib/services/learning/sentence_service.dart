import 'dart:math' as math;

import '../api/api_client.dart';
import '../api/api_exception.dart';

enum SentenceUnitType {
  phrase('PHRASE', 'Cụm ký hiệu'),
  sentence('SENTENCE', 'Câu'),
  dialogue('DIALOGUE', 'Hội thoại');

  const SentenceUnitType(this.apiValue, this.label);
  final String apiValue;
  final String label;

  static SentenceUnitType? parse(Object? value) => switch (value) {
    'PHRASE' => SentenceUnitType.phrase,
    'SENTENCE' => SentenceUnitType.sentence,
    'DIALOGUE' => SentenceUnitType.dialogue,
    _ => null,
  };
}

enum SentenceLockReason {
  wordsRequired('WORDS_REQUIRED'),
  contentUnavailable('CONTENT_UNAVAILABLE');

  const SentenceLockReason(this.apiValue);
  final String apiValue;

  static SentenceLockReason? parse(Object? value) => switch (value) {
    'WORDS_REQUIRED' => SentenceLockReason.wordsRequired,
    'CONTENT_UNAVAILABLE' => SentenceLockReason.contentUnavailable,
    _ => null,
  };
}

enum SentenceExerciseType {
  watchAndPickMeaning('WATCH_AND_PICK_MEANING', 'Xem video · Chọn nghĩa'),
  arrangeSigns('ARRANGE_SIGNS', 'Sắp xếp ký hiệu');

  const SentenceExerciseType(this.apiValue, this.label);
  final String apiValue;
  final String label;

  static SentenceExerciseType? parse(Object? value) => switch (value) {
    'WATCH_AND_PICK_MEANING' => SentenceExerciseType.watchAndPickMeaning,
    'ARRANGE_SIGNS' => SentenceExerciseType.arrangeSigns,
    _ => null,
  };
}

class SentenceUnlockInfo {
  const SentenceUnlockInfo({
    required this.requiredCount,
    required this.remembered,
    required this.threshold,
  });

  final int requiredCount;
  final int remembered;
  final int threshold;
}

class SentenceProgressInfo {
  const SentenceProgressInfo({
    required this.seen,
    required this.meaningCorrect,
    required this.orderCorrect,
    required this.attempts,
    required this.firstTryCorrect,
    required this.nextReviewAt,
  });

  final bool seen;
  final bool meaningCorrect;
  final bool orderCorrect;
  final int attempts;
  final int firstTryCorrect;
  final String? nextReviewAt;

  SentenceProgressInfo copyWith({bool? seen}) => SentenceProgressInfo(
    seen: seen ?? this.seen,
    meaningCorrect: meaningCorrect,
    orderCorrect: orderCorrect,
    attempts: attempts,
    firstTryCorrect: firstTryCorrect,
    nextReviewAt: nextReviewAt,
  );
}

class SentenceUnitSummary {
  const SentenceUnitSummary({
    required this.total,
    this.due = 0,
    required this.unlocked,
    required this.seen,
    required this.meaningCorrect,
  });

  final int total;
  final int due;
  final int unlocked;
  final int seen;
  final int meaningCorrect;

  SentenceUnitSummary copyWith({int? seen}) => SentenceUnitSummary(
    total: total,
    due: due,
    unlocked: unlocked,
    seen: seen ?? this.seen,
    meaningCorrect: meaningCorrect,
  );
}

class SentenceUnitItem {
  const SentenceUnitItem({
    required this.id,
    required this.topicId,
    required this.order,
    required this.title,
    required this.type,
    required this.contentVersion,
    required this.locked,
    required this.lockReason,
    required this.unlock,
    required this.availableExerciseTypes,
    required this.progress,
    this.videoUrl,
    this.attribution,
    this.source,
    this.reviewStatus,
    this.license,
  });

  final String id;
  final String topicId;
  final int order;
  final String title;
  final SentenceUnitType type;
  final int contentVersion;
  final bool locked;
  final SentenceLockReason? lockReason;
  final SentenceUnlockInfo unlock;
  final List<SentenceExerciseType> availableExerciseTypes;
  final SentenceProgressInfo? progress;
  final String? videoUrl;
  final String? attribution;
  final String? source;
  final String? reviewStatus;
  final String? license;

  SentenceUnitItem withProgress(SentenceProgressInfo nextProgress) =>
      SentenceUnitItem(
        id: id,
        topicId: topicId,
        order: order,
        title: title,
        type: type,
        contentVersion: contentVersion,
        locked: locked,
        lockReason: lockReason,
        unlock: unlock,
        availableExerciseTypes: availableExerciseTypes,
        progress: nextProgress,
        videoUrl: videoUrl,
        attribution: attribution,
        source: source,
        reviewStatus: reviewStatus,
        license: license,
      );
}

class TopicSentencesData {
  const TopicSentencesData({
    required this.units,
    required this.summary,
    this.totalDue,
    this.batchLimit,
  });

  final List<SentenceUnitItem> units;
  final SentenceUnitSummary summary;

  /// Authoritative total due sentences before server batch limit (e.g. >30).
  final int? totalDue;

  /// Server batch size limit returned by /learning/sentences/review-due (default 30).
  final int? batchLimit;
}

class CameraSentenceWord {
  const CameraSentenceWord({
    required this.entryId,
    required this.word,
    this.topicId,
    this.videoUrl = '',
    this.thumbnailUrl = '',
    this.signTemplate,
    this.cameraExempt = false,
  });

  final String entryId;
  final String? topicId;
  final String word;
  final String videoUrl;
  final String thumbnailUrl;
  final Map<String, dynamic>? signTemplate;
  final bool cameraExempt;
}

class CameraSentenceUnit {
  const CameraSentenceUnit({
    required this.unit,
    required this.orderApproved,
    this.orderReviewStatus,
    this.vietnameseMeaning = '',
    this.progressAttempts = 0,
    this.words = const [],
  });

  final SentenceUnitItem unit;
  final bool orderApproved;
  final String? orderReviewStatus;
  final String vietnameseMeaning;
  final int progressAttempts;
  final List<CameraSentenceWord> words;

  String get id => unit.id;
  String get topicId => unit.topicId;
  String get title => unit.title;
  int get contentVersion => unit.contentVersion;
  bool get locked => unit.locked;
  String? get videoUrl => unit.videoUrl;
}

class CameraSentenceListData {
  const CameraSentenceListData({
    required this.units,
    required this.summary,
    this.totalDue,
    this.batchLimit,
  });

  final List<CameraSentenceUnit> units;
  final SentenceUnitSummary summary;
  final int? totalDue;
  final int? batchLimit;
}

class CameraSentenceWordSubmission {
  const CameraSentenceWordSubmission.camera({
    required this.entryId,
    required bool passed,
    required String this.cameraAttemptId,
  }) : source = 'CAMERA',
       outcome = passed ? 'PASS' : 'FAIL',
       bypassReason = null;

  const CameraSentenceWordSubmission.selfCheck({
    required this.entryId,
    required bool passed,
    required String this.bypassReason,
  }) : source = 'SELF_CHECK',
       outcome = passed ? 'PASS' : 'FAIL',
       cameraAttemptId = null;

  final String entryId;
  final String source;
  final String outcome;
  final String? cameraAttemptId;
  final String? bypassReason;

  Map<String, dynamic> toJson() => source == 'CAMERA'
      ? {
          'entryId': entryId.toLowerCase(),
          'source': 'CAMERA',
          'outcome': outcome,
          'cameraAttemptId': cameraAttemptId,
        }
      : {
          'entryId': entryId.toLowerCase(),
          'source': 'SELF_CHECK',
          'outcome': outcome,
          'bypassReason': bypassReason,
        };
}

class CameraSentenceReviewRequest {
  const CameraSentenceReviewRequest({
    required this.attemptId,
    required this.contentVersion,
    required this.progressAttempts,
    required this.mode,
    required this.words,
    this.quizId,
    this.assignmentId,
  });

  final String attemptId;
  final int contentVersion;
  final int progressAttempts;
  final String mode;
  final List<CameraSentenceWordSubmission> words;
  final String? quizId;
  final String? assignmentId;

  Map<String, dynamic> toJson() => {
    'attemptId': attemptId,
    'contentVersion': contentVersion,
    'progressAttempts': progressAttempts,
    'mode': mode,
    if (quizId != null && quizId!.isNotEmpty) 'quizId': quizId!.toLowerCase(),
    if (assignmentId != null && assignmentId!.isNotEmpty)
      'assignmentId': assignmentId!.toLowerCase(),
    'words': words.map((w) => w.toJson()).toList(growable: false),
  };
}

class CameraSentenceReviewResult {
  const CameraSentenceReviewResult({
    required this.unitId,
    required this.contentVersion,
    required this.correct,
    required this.cameraPass,
    required this.selfCheck,
    required this.score,
    required this.stage,
    required this.progressAttempts,
    required this.replayed,
    required this.applied,
    this.reviewStep,
    this.nextReviewAt,
  });

  final String unitId;
  final int contentVersion;
  final bool correct;
  final bool cameraPass;
  final bool selfCheck;
  final int score;
  final String stage;
  final int? reviewStep;
  final String? nextReviewAt;
  final int progressAttempts;
  final bool replayed;
  final bool applied;
}

class SentenceExerciseOption {
  const SentenceExerciseOption({required this.id, required this.text});

  final String id;
  final String text;
}

class SentenceExerciseData {
  const SentenceExerciseData({
    required this.exerciseId,
    required this.unitId,
    required this.contentVersion,
    required this.type,
    required this.videoUrl,
    required this.options,
    required this.expiresAt,
  });

  final String exerciseId;
  final String unitId;
  final int contentVersion;
  final SentenceExerciseType type;
  final String videoUrl;
  final List<SentenceExerciseOption> options;
  final DateTime expiresAt;
}

sealed class SentenceAnswerPayload {
  const SentenceAnswerPayload({required this.exerciseId});

  final String exerciseId;

  Map<String, dynamic> toJson();
}

class WatchSentenceAnswer extends SentenceAnswerPayload {
  const WatchSentenceAnswer({
    required super.exerciseId,
    required this.choiceId,
  });

  final String choiceId;

  @override
  Map<String, dynamic> toJson() => {
    'exerciseId': exerciseId,
    'choiceId': choiceId,
  };
}

class ArrangeSentenceAnswer extends SentenceAnswerPayload {
  const ArrangeSentenceAnswer({
    required super.exerciseId,
    required this.entryIds,
  });

  final List<String> entryIds;

  @override
  Map<String, dynamic> toJson() => {
    'exerciseId': exerciseId,
    'entryIds': List<String>.from(entryIds),
  };
}

class SentenceAnswerVerdict {
  const SentenceAnswerVerdict({
    required this.correct,
    required this.firstTry,
    required this.replayed,
    this.vietnameseMeaning,
    this.signGloss,
  });

  final bool correct;
  final bool firstTry;
  final bool replayed;
  final String? vietnameseMeaning;
  final String? signGloss;
}

enum SentenceErrorKind {
  lockedWords,
  contentUnavailable,
  insufficientDistractors,
  orderNotApproved,
  contentChanged,
  expired,
  alreadySubmitted,
  invalidInput,
  notFound,
  rateLimited,
  guestExpired,
  authExpired,
  network,
}

class SentenceErrorInfo {
  const SentenceErrorInfo({
    required this.kind,
    required this.message,
    required this.retryable,
    this.reloadUnits = false,
    this.restartExercise = false,
    this.statusCode,
    this.code,
  });

  final SentenceErrorKind kind;
  final String message;
  final bool retryable;
  final bool reloadUnits;
  final bool restartExercise;
  final int? statusCode;
  final String? code;
}

final _objectIdPattern = RegExp(r'^[a-fA-F0-9]{24}$');
final _uuidPattern = RegExp(
  r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
);
final _managedVideoPattern = RegExp(r'^/sign-media/[a-f0-9]{64}\.mp4$');

bool isSentenceObjectId(Object? value) =>
    value is String && _objectIdPattern.hasMatch(value);

bool isSentenceUuid(Object? value) =>
    value is String && _uuidPattern.hasMatch(value);

int? _nonNegativeInt(Object? value) {
  if (value is int && value >= 0) return value;
  if (value is num && value >= 0 && value.truncateToDouble() == value) {
    return value.toInt();
  }
  return null;
}

int? _positiveInt(Object? value) {
  final n = _nonNegativeInt(value);
  return n != null && n >= 1 ? n : null;
}

String? _nonEmptyTrimmed(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  return trimmed.isEmpty ? null : trimmed;
}

String? decodeManagedSentenceVideoUrl(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  if (!_managedVideoPattern.hasMatch(trimmed)) return null;
  return trimmed;
}

SentenceUnitSummary? decodeSentenceSummary(Object? value) {
  if (value is! Map) return null;
  final total = _nonNegativeInt(value['total']);
  final unlocked = _nonNegativeInt(value['unlocked']);
  final seen = _nonNegativeInt(value['seen']);
  final meaningCorrect = _nonNegativeInt(value['meaningCorrect']);
  final due = _nonNegativeInt(value['due'] ?? 0);
  if (total == null ||
      unlocked == null ||
      seen == null ||
      meaningCorrect == null ||
      due == null ||
      due > total) {
    return null;
  }
  if (unlocked > total || seen > total || meaningCorrect > total) {
    return null;
  }
  return SentenceUnitSummary(
    total: total,
    unlocked: unlocked,
    seen: seen,
    meaningCorrect: meaningCorrect,
    due: due,
  );
}

SentenceUnlockInfo? _decodeUnlockInfo(Object? value) {
  if (value is! Map) return null;
  final requiredCount = _nonNegativeInt(value['required']);
  final remembered = _nonNegativeInt(value['remembered']);
  final threshold = _nonNegativeInt(value['threshold']);
  if (requiredCount == null || remembered == null || threshold == null) {
    return null;
  }
  return SentenceUnlockInfo(
    requiredCount: requiredCount,
    remembered: remembered,
    threshold: threshold,
  );
}

({bool valid, SentenceProgressInfo? value}) _decodeProgressInfo(Object? raw) {
  if (raw == null) return (valid: true, value: null);
  if (raw is! Map) return (valid: false, value: null);
  final seen = raw['seen'];
  final meaningCorrect = raw['meaningCorrect'];
  final orderCorrect = raw['orderCorrect'];
  final attempts = _nonNegativeInt(raw['attempts']);
  final firstTryCorrect = _nonNegativeInt(raw['firstTryCorrect']);
  if (seen is! bool ||
      meaningCorrect is! bool ||
      orderCorrect is! bool ||
      attempts == null ||
      firstTryCorrect == null ||
      firstTryCorrect > attempts) {
    return (valid: false, value: null);
  }
  final rawNext = raw['nextReviewAt'];
  String? nextReviewAt;
  if (rawNext != null) {
    if (rawNext is! String || DateTime.tryParse(rawNext) == null) {
      return (valid: false, value: null);
    }
    nextReviewAt = rawNext;
  }
  return (
    valid: true,
    value: SentenceProgressInfo(
      seen: seen,
      meaningCorrect: meaningCorrect,
      orderCorrect: orderCorrect,
      attempts: attempts,
      firstTryCorrect: firstTryCorrect,
      nextReviewAt: nextReviewAt,
    ),
  );
}

SentenceUnitItem? _decodeSentenceUnit(Object? value) {
  if (value is! Map) return null;
  if (!isSentenceObjectId(value['id']) ||
      !isSentenceObjectId(value['topicId'])) {
    return null;
  }
  final title = _nonEmptyTrimmed(value['title']);
  final order = _positiveInt(value['order']);
  final type = SentenceUnitType.parse(value['type']);
  final contentVersion = _positiveInt(value['contentVersion']);
  final locked = value['locked'];
  if (title == null ||
      order == null ||
      type == null ||
      contentVersion == null ||
      locked is! bool) {
    return null;
  }

  SentenceLockReason? lockReason;
  if (value['lockReason'] != null) {
    lockReason = SentenceLockReason.parse(value['lockReason']);
    if (lockReason == null) return null;
  }
  if (locked && lockReason == null) return null;
  if (!locked && lockReason != null) return null;

  final unlock = _decodeUnlockInfo(value['unlock']);
  if (unlock == null) return null;

  final rawTypes = value['availableExerciseTypes'];
  if (rawTypes is! List) return null;
  final availableExerciseTypes = <SentenceExerciseType>[];
  final seenTypes = <SentenceExerciseType>{};
  for (final item in rawTypes) {
    final parsed = SentenceExerciseType.parse(item);
    if (parsed == null) return null;
    if (seenTypes.add(parsed)) {
      availableExerciseTypes.add(parsed);
    }
  }
  if (locked && availableExerciseTypes.isNotEmpty) return null;

  final decodedProgress = _decodeProgressInfo(value['progress']);
  if (!decodedProgress.valid) return null;

  // Anti-leak: accept managed video only on unlocked units; never read hidden meaning/gloss/answer keys.
  String? videoUrl;
  final attribution = _nonEmptyTrimmed(value['attribution']);
  final source = _nonEmptyTrimmed(value['source']);
  final reviewStatus = value['reviewStatus'];
  if (reviewStatus != null &&
      reviewStatus != 'OWNER_APPROVED' &&
      reviewStatus != 'NEEDS_EXPERT_REVIEW') {
    return null;
  }
  String? license;
  if (!locked) {
    if (value.containsKey('videoUrl') && value['videoUrl'] != null) {
      videoUrl = decodeManagedSentenceVideoUrl(value['videoUrl']);
      if (videoUrl == null) return null;
    }
    license = _nonEmptyTrimmed(value['license']);
  }

  return SentenceUnitItem(
    id: (value['id'] as String).toLowerCase(),
    topicId: (value['topicId'] as String).toLowerCase(),
    order: order,
    title: title,
    type: type,
    contentVersion: contentVersion,
    locked: locked,
    lockReason: lockReason,
    unlock: unlock,
    availableExerciseTypes: List.unmodifiable(availableExerciseTypes),
    progress: decodedProgress.value,
    videoUrl: videoUrl,
    attribution: attribution,
    source: source,
    reviewStatus: reviewStatus as String?,
    license: license,
  );
}

TopicSentencesData? decodeTopicSentences(Object? value) {
  if (value is! Map) return null;
  final rawUnits = value['units'];
  if (rawUnits is! List) return null;
  final summary = decodeSentenceSummary(value['summary']);
  if (summary == null) return null;

  final units = <SentenceUnitItem>[];
  final seenIds = <String>{};
  for (final item in rawUnits) {
    final unit = _decodeSentenceUnit(item);
    if (unit == null || !seenIds.add(unit.id)) return null;
    units.add(unit);
  }
  if (summary.total != units.length) return null;
  return TopicSentencesData(
    units: List.unmodifiable(units),
    summary: summary,
  );
}

SentenceExerciseData? decodeSentenceExercise(Object? value) {
  if (value is! Map) return null;
  if (!isSentenceObjectId(value['exerciseId']) ||
      !isSentenceObjectId(value['unitId'])) {
    return null;
  }
  final contentVersion = _positiveInt(value['contentVersion']);
  final type = SentenceExerciseType.parse(value['type']);
  final rawExpires = value['expiresAt'];
  final expiresAt = rawExpires is String ? DateTime.tryParse(rawExpires) : null;
  final videoUrl = decodeManagedSentenceVideoUrl(value['videoUrl']);
  final rawOptions = value['options'];
  if (contentVersion == null ||
      type == null ||
      expiresAt == null ||
      videoUrl == null ||
      rawOptions is! List) {
    return null;
  }
  if (type == SentenceExerciseType.watchAndPickMeaning &&
      rawOptions.length != 4) {
    return null;
  }
  if (type == SentenceExerciseType.arrangeSigns &&
      (rawOptions.isEmpty || rawOptions.length > 50)) {
    return null;
  }

  final options = <SentenceExerciseOption>[];
  final seenIds = <String>{};
  for (final entry in rawOptions) {
    if (entry is! Map) return null;
    final text = _nonEmptyTrimmed(entry['text']);
    if (text == null) return null;
    if (type == SentenceExerciseType.watchAndPickMeaning) {
      if (!isSentenceUuid(entry['id'])) return null;
      final id = entry['id'] as String;
      if (!seenIds.add(id)) return null;
      options.add(SentenceExerciseOption(id: id, text: text));
    } else {
      if (!isSentenceObjectId(entry['id'])) return null;
      final id = (entry['id'] as String).toLowerCase();
      if (!seenIds.add(id)) return null;
      options.add(SentenceExerciseOption(id: id, text: text));
    }
  }

  return SentenceExerciseData(
    exerciseId: (value['exerciseId'] as String).toLowerCase(),
    unitId: (value['unitId'] as String).toLowerCase(),
    contentVersion: contentVersion,
    type: type,
    videoUrl: videoUrl,
    options: List.unmodifiable(options),
    expiresAt: expiresAt,
  );
}

SentenceAnswerVerdict? decodeSentenceAnswerVerdict(Object? value) {
  if (value is! Map) return null;
  final correct = value['correct'];
  final firstTry = value['firstTry'];
  final replayed = value['replayed'];
  if (correct is! bool || firstTry is! bool || replayed is! bool) {
    return null;
  }
  String? vietnameseMeaning;
  if (value.containsKey('vietnameseMeaning') &&
      value['vietnameseMeaning'] != null) {
    vietnameseMeaning = _nonEmptyTrimmed(value['vietnameseMeaning']);
    if (vietnameseMeaning == null) return null;
  }
  String? signGloss;
  if (value.containsKey('signGloss') && value['signGloss'] != null) {
    if (value['signGloss'] is! String) return null;
    signGloss = _nonEmptyTrimmed(value['signGloss']);
  }
  return SentenceAnswerVerdict(
    correct: correct,
    firstTry: firstTry,
    replayed: replayed,
    vietnameseMeaning: vietnameseMeaning,
    signGloss: signGloss,
  );
}

SentenceErrorInfo classifySentenceError(
  Object error, {
  bool exerciseContext = false,
}) {
  if (error is TokenExpiredException || error is UnauthorizedException) {
    return SentenceErrorInfo(
      kind: SentenceErrorKind.authExpired,
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      retryable: false,
      statusCode: 401,
      code: error is ApiException ? error.code : null,
    );
  }
  if (error is ApiException) {
    final status = error.statusCode;
    final code = error.code;
    if (status == 401) {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.authExpired,
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        retryable: false,
        statusCode: status,
        code: code,
      );
    }
    if (status == 403 &&
        (code == 'GUEST_TRIAL_EXPIRED' || code == 'GUEST_DATA_EXPIRED')) {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.guestExpired,
        message:
            'Phiên dùng thử đã hết hạn. Hãy đăng ký hoặc đăng nhập để tiếp tục học câu.',
        retryable: false,
        statusCode: status,
        code: code,
      );
    }
    if (code == 'SENTENCE_NOT_DUE') {
      return const SentenceErrorInfo(
        kind: SentenceErrorKind.contentChanged,
        message:
            'Câu này đã được ôn hoặc chưa đến hạn. Đang làm mới danh sách.',
        retryable: false,
        reloadUnits: true,
      );
    }
    if (status == 409 && code == 'WORDS_REQUIRED') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.lockedWords,
        message:
            'Bài câu này chưa mở khóa. Bạn cần ghi nhớ ít nhất 80% số từ thành phần trong chủ đề.',
        retryable: false,
        reloadUnits: true,
        statusCode: status,
        code: code,
      );
    }
    if (status == 409 && code == 'CONTENT_UNAVAILABLE') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.contentUnavailable,
        message:
            'Một số ký hiệu thành phần của bài câu này hiện tạm chưa khả dụng.',
        retryable: false,
        reloadUnits: true,
        statusCode: status,
        code: code,
      );
    }
    if (status == 409 && code == 'INSUFFICIENT_DISTRACTORS') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.insufficientDistractors,
        message:
            'Chủ đề hiện chưa đủ 4 câu khác nghĩa để tạo câu hỏi 4 lựa chọn.',
        retryable: false,
        statusCode: status,
        code: code,
      );
    }
    if (status == 409 && code == 'ORDER_NOT_APPROVED') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.orderNotApproved,
        message: 'Bài sắp xếp ký hiệu chưa được duyệt cho câu này.',
        retryable: false,
        reloadUnits: true,
        statusCode: status,
        code: code,
      );
    }
    if (status == 409 && code == 'CONTENT_CHANGED') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.contentChanged,
        message:
            'Nội dung bài câu vừa được cập nhật phiên bản mới. Đang tải lại danh sách mới nhất.',
        retryable: true,
        reloadUnits: true,
        restartExercise: true,
        statusCode: status,
        code: code,
      );
    }
    if (status == 409 && code == 'EXERCISE_EXPIRED') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.expired,
        message:
            'Lượt câu hỏi đã quá hạn 30 phút. Hãy tạo lượt mới để tiếp tục.',
        retryable: true,
        restartExercise: true,
        statusCode: status,
        code: code,
      );
    }
    if (status == 409 && code == 'ANSWER_ALREADY_SUBMITTED') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.alreadySubmitted,
        message:
            'Lượt câu hỏi này đã được nộp trước đó. Hãy tạo lượt mới nếu bạn muốn làm lại.',
        retryable: false,
        restartExercise: true,
        statusCode: status,
        code: code,
      );
    }
    if (status == 400 &&
        const {
          'INVALID_ID',
          'INVALID_SENTENCE_INPUT',
          'INVALID_SENTENCE_ANSWER',
          'VALIDATION_ERROR',
        }.contains(code)) {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.invalidInput,
        message:
            'Dữ liệu gửi lên không hợp lệ. Hãy kiểm tra lại lựa chọn và thử lại.',
        retryable: false,
        statusCode: status,
        code: code,
      );
    }
    if (status == 404) {
      final isExercise =
          code == 'EXERCISE_NOT_FOUND' ||
          (exerciseContext && code == 'NOT_FOUND');
      return SentenceErrorInfo(
        kind: SentenceErrorKind.notFound,
        message: isExercise
            ? 'Không tìm thấy lượt câu hỏi này. Hãy tạo lượt mới để tiếp tục.'
            : 'Không tìm thấy chủ đề hoặc bài học câu này.',
        retryable: false,
        restartExercise: isExercise,
        statusCode: status,
        code: code,
      );
    }
    if (status == 429 || code == 'TOO_MANY_REQUESTS') {
      return SentenceErrorInfo(
        kind: SentenceErrorKind.rateLimited,
        message:
            'Bạn thao tác hơi nhanh (giới hạn 30 lượt/phút). Hãy chờ vài giây rồi thử lại.',
        retryable: true,
        statusCode: status,
        code: code,
      );
    }
    return SentenceErrorInfo(
      kind: SentenceErrorKind.network,
      message: 'Không kết nối được máy chủ bài học câu. Bạn có thể thử lại ngay.',
      retryable: true,
      statusCode: status,
      code: code,
    );
  }
  return const SentenceErrorInfo(
    kind: SentenceErrorKind.network,
    message: 'Mất kết nối mạng hoặc máy chủ tạm bận. Hãy thử lại.',
    retryable: true,
  );
}

int remainingWordsToUnlock(SentenceUnlockInfo unlock) =>
    math.max(0, unlock.threshold - unlock.remembered);

/// Backend sets `firstTry=true` on the initial submission even when wrong;
/// UI must require both `correct` and `firstTry` for the first-try chip.
bool isFirstTryCorrectVerdict(SentenceAnswerVerdict verdict) =>
    verdict.correct && verdict.firstTry;

String? pickInitialSentenceUnitId(List<SentenceUnitItem> units) {
  if (units.isEmpty) return null;
  for (final u in units) {
    if (!u.locked && u.progress?.meaningCorrect != true) return u.id;
  }
  for (final u in units) {
    if (!u.locked) return u.id;
  }
  return units.first.id;
}

/// Selects up to [maxCount] unlocked sentence units supporting WATCH_AND_PICK_MEANING,
/// prioritizing unmastered sentences first.
List<SentenceUnitItem> pickPracticeSentenceUnits(
  List<SentenceUnitItem> units, {
  int maxCount = 5,
}) {
  if (maxCount <= 0) return const [];
  final eligible = units
      .where(
        (u) =>
            !u.locked &&
            u.availableExerciseTypes.contains(
              SentenceExerciseType.watchAndPickMeaning,
            ),
      )
      .toList();
  if (eligible.isEmpty) return const [];
  final unmastered = eligible
      .where((u) => u.progress?.meaningCorrect != true)
      .toList();
  final mastered = eligible
      .where((u) => u.progress?.meaningCorrect == true)
      .toList();
  return [...unmastered, ...mastered].take(maxCount).toList();
}

String? findNextUnlockedUnitId(
  List<SentenceUnitItem> units,
  String currentId,
) {
  final idx = units.indexWhere((u) => u.id == currentId);
  if (idx < 0) return null;
  for (var i = idx + 1; i < units.length; i++) {
    if (!units[i].locked) return units[i].id;
  }
  return null;
}

bool isExerciseExpired(SentenceExerciseData exercise, {DateTime? now}) {
  final current = now ?? DateTime.now();
  return !exercise.expiresAt.isAfter(current);
}

List<String> moveArrangedItem(List<String> items, int index, int delta) {
  final target = index + delta;
  if (index < 0 ||
      index >= items.length ||
      target < 0 ||
      target >= items.length) {
    return List<String>.from(items);
  }
  final copy = List<String>.from(items);
  final moved = copy.removeAt(index);
  copy.insert(target, moved);
  return copy;
}

bool isCompleteArrangement(
  List<String> selectedIds,
  List<SentenceExerciseOption> options,
) {
  if (options.isEmpty || selectedIds.length != options.length) return false;
  final expected = options.map((o) => o.id).toSet();
  final seen = <String>{};
  for (final id in selectedIds) {
    if (!expected.contains(id) || !seen.add(id)) return false;
  }
  return seen.length == expected.length;
}

String topicSentencesRoute(String topicId) =>
    '/learn/topic/${topicId.toLowerCase()}?sentences=1';

String sentenceReviewRoute([String? topicId]) => topicId == null
    ? '/learn/sentence-review'
    : '${topicSentencesRoute(topicId)}&review=1';
TopicSentencesData? decodeSentenceReviewDue(Object? value) {
  if (value is! Map || value['units'] is! List || value['summary'] is! Map) {
    return null;
  }
  final units = value['units'] as List;
  final due = _nonNegativeInt((value['summary'] as Map)['due']);
  if (units.length > 100 || due == null || due < units.length) return null;
  final decoded = decodeTopicSentences({
    'units': units,
    'summary': {
      'total': units.length,
      'unlocked': units.length,
      'due': units.length,
      'seen': units
          .where(
            (u) =>
                u is Map &&
                u['progress'] is Map &&
                u['progress']['seen'] == true,
          )
          .length,
      'meaningCorrect': units
          .where(
            (u) =>
                u is Map &&
                u['progress'] is Map &&
                u['progress']['meaningCorrect'] == true,
          )
          .length,
    },
  });
  if (decoded == null || decoded.units.any((u) => u.locked)) return null;
  return TopicSentencesData(
    units: decoded.units,
    summary: decoded.summary,
    totalDue: due,
    batchLimit: _positiveInt(value['limit']),
  );
}

CameraSentenceWord? _decodeCameraSentenceWord(Object? value) {
  if (value is! Map) return null;
  if (!isSentenceObjectId(value['entryId'])) return null;
  final word = _nonEmptyTrimmed(value['word']);
  if (word == null) return null;
  final rawTopicId = value['topicId'];
  final topicId = isSentenceObjectId(rawTopicId)
      ? (rawTopicId as String).toLowerCase()
      : null;
  final rawTemplate = value['signTemplate'];
  return CameraSentenceWord(
    entryId: (value['entryId'] as String).toLowerCase(),
    topicId: topicId,
    word: word,
    videoUrl: value['videoUrl'] is String
        ? (value['videoUrl'] as String).trim()
        : '',
    thumbnailUrl: value['thumbnailUrl'] is String
        ? (value['thumbnailUrl'] as String).trim()
        : '',
    signTemplate: rawTemplate is Map
        ? Map<String, dynamic>.from(rawTemplate)
        : null,
    cameraExempt: value['cameraExempt'] == true,
  );
}

CameraSentenceUnit? decodeCameraSentenceUnit(Object? value) {
  final base = _decodeSentenceUnit(value);
  if (base == null || value is! Map) return null;
  final orderApproved = value['orderApproved'] == true;
  final orderReviewStatus = value['orderReviewStatus'] is String
      ? value['orderReviewStatus'] as String
      : null;
  if (base.locked) {
    return CameraSentenceUnit(
      unit: base,
      orderApproved: orderApproved,
      orderReviewStatus: orderReviewStatus,
    );
  }
  final meaning = _nonEmptyTrimmed(value['vietnameseMeaning']) ?? base.title;
  final progressAttempts =
      _nonNegativeInt(value['progressAttempts']) ??
      base.progress?.attempts ??
      0;
  final rawWords = value['words'];
  if (rawWords is! List) return null;
  final words = <CameraSentenceWord>[];
  for (final item in rawWords) {
    final decoded = _decodeCameraSentenceWord(item);
    if (decoded == null) return null;
    words.add(decoded);
  }
  return CameraSentenceUnit(
    unit: base,
    orderApproved: orderApproved,
    orderReviewStatus: orderReviewStatus,
    vietnameseMeaning: meaning,
    progressAttempts: progressAttempts,
    words: List.unmodifiable(words),
  );
}

CameraSentenceListData? decodeTopicCameraSentences(Object? value) {
  if (value is! Map) return null;
  final rawUnits = value['units'];
  if (rawUnits is! List) return null;
  final summary = decodeSentenceSummary(value['summary']);
  if (summary == null) return null;
  final units = <CameraSentenceUnit>[];
  final seenIds = <String>{};
  for (final item in rawUnits) {
    final unit = decodeCameraSentenceUnit(item);
    if (unit == null || !seenIds.add(unit.id)) return null;
    units.add(unit);
  }
  if (summary.total != units.length) return null;
  return CameraSentenceListData(
    units: List.unmodifiable(units),
    summary: summary,
  );
}

CameraSentenceListData? decodeCameraSentenceReviewDue(Object? value) {
  if (value is! Map || value['units'] is! List || value['summary'] is! Map) {
    return null;
  }
  final rawUnits = value['units'] as List;
  final due = _nonNegativeInt((value['summary'] as Map)['due']);
  if (rawUnits.length > 100 || due == null || due < rawUnits.length) {
    return null;
  }
  final units = <CameraSentenceUnit>[];
  final seenIds = <String>{};
  for (final item in rawUnits) {
    final unit = decodeCameraSentenceUnit(item);
    if (unit == null || unit.locked || !seenIds.add(unit.id)) return null;
    units.add(unit);
  }
  final summary = SentenceUnitSummary(
    total: units.length,
    unlocked: units.length,
    due: units.length,
    seen: units.where((u) => u.unit.progress?.seen == true).length,
    meaningCorrect: units
        .where((u) => u.unit.progress?.meaningCorrect == true)
        .length,
  );
  return CameraSentenceListData(
    units: List.unmodifiable(units),
    summary: summary,
    totalDue: due,
    batchLimit: _positiveInt(value['limit']),
  );
}

CameraSentenceReviewResult? decodeCameraSentenceReviewResult(Object? value) {
  if (value is! Map) return null;
  if (!isSentenceObjectId(value['unitId'])) return null;
  final contentVersion = _positiveInt(value['contentVersion']);
  final correct = value['correct'];
  final cameraPass = value['cameraPass'];
  final selfCheck = value['selfCheck'];
  final score = _nonNegativeInt(value['score']);
  final stage = _nonEmptyTrimmed(value['stage']);
  final progressAttempts = _nonNegativeInt(value['progressAttempts']);
  final replayed = value['replayed'];
  final applied = value['applied'];
  if (contentVersion == null ||
      correct is! bool ||
      cameraPass is! bool ||
      selfCheck is! bool ||
      score == null ||
      stage == null ||
      progressAttempts == null ||
      replayed is! bool ||
      applied is! bool) {
    return null;
  }
  return CameraSentenceReviewResult(
    unitId: (value['unitId'] as String).toLowerCase(),
    contentVersion: contentVersion,
    correct: correct,
    cameraPass: cameraPass,
    selfCheck: selfCheck,
    score: score,
    stage: stage,
    reviewStep: _nonNegativeInt(value['reviewStep']),
    nextReviewAt: value['nextReviewAt'] is String
        ? value['nextReviewAt'] as String
        : null,
    progressAttempts: progressAttempts,
    replayed: replayed,
    applied: applied,
  );
}

class SentenceService {
  SentenceService({ApiClient? client}) : _client = client ?? ApiClient.instance;

  final ApiClient _client;

  Future<TopicSentencesData> reviewDue({String? topicId}) async {
    final epoch = _client.sessionEpoch;
    final response = await _client.get(
      '/learning/sentences/review-due${topicId == null ? '' : '?topicId=${topicId.toLowerCase()}'}',
    );
    _client.checkSession(epoch);
    final decoded = decodeSentenceReviewDue(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Dữ liệu ôn tập câu không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<CameraSentenceListData> reviewDueCamera({
    int limit = 30,
    String? topicId,
  }) async {
    final epoch = _client.sessionEpoch;
    final params = <String, String>{
      'limit': '$limit',
      if (topicId != null && topicId.isNotEmpty)
        'topicId': topicId.toLowerCase(),
    };
    final query = Uri(queryParameters: params).query;
    final response = await _client.get(
      '/learning/sentences/camera-review-due?$query',
    );
    _client.checkSession(epoch);
    final decoded = decodeCameraSentenceReviewDue(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Dữ liệu ôn tập câu bằng camera không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<CameraSentenceListData> listTopicCameraSentences(
    String topicId, {
    String? assignmentId,
  }) async {
    final epoch = _client.sessionEpoch;
    final trimmedAssignment = assignmentId?.trim();
    final query = trimmedAssignment != null && trimmedAssignment.isNotEmpty
        ? '?${Uri(queryParameters: {'assignmentId': trimmedAssignment.toLowerCase()}).query}'
        : '';
    final response = await _client.get(
      '/learning/topics/${topicId.toLowerCase()}/sentences/camera$query',
    );
    _client.checkSession(epoch);
    final decoded = decodeTopicCameraSentences(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Dữ liệu bài học câu bằng camera không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<CameraSentenceReviewResult> submitCameraSentenceReview(
    String unitId,
    CameraSentenceReviewRequest request,
  ) async {
    final epoch = _client.sessionEpoch;
    final response = await _client.post(
      '/learning/sentences/${unitId.toLowerCase()}/camera-review',
      body: request.toJson(),
    );
    _client.checkSession(epoch);
    final decoded = decodeCameraSentenceReviewResult(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Kết quả ôn câu bằng camera không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<SentenceExerciseData> startReviewExercise(
    String unitId,
    SentenceExerciseType type,
  ) => _startExercise(unitId, type, review: true);

  Future<TopicSentencesData> listTopicSentences(String topicId) async {
    final epoch = _client.sessionEpoch;
    final response = await _client.get(
      '/learning/topics/${topicId.toLowerCase()}/sentences',
    );
    _client.checkSession(epoch);
    final decoded = decodeTopicSentences(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Dữ liệu bài học câu không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<SentenceUnitSummary> topicSummary(String topicId) async {
    final epoch = _client.sessionEpoch;
    final response = await _client.get(
      '/learning/topics/${topicId.toLowerCase()}/sentences/summary',
    );
    _client.checkSession(epoch);
    final decoded = decodeSentenceSummary(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Dữ liệu tiến độ bài học câu không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<SentenceExerciseData> startExercise(
    String unitId,
    SentenceExerciseType type,
  ) => _startExercise(unitId, type);

  Future<SentenceExerciseData> _startExercise(
    String unitId,
    SentenceExerciseType type, {
    bool review = false,
  }) async {
    final epoch = _client.sessionEpoch;
    final response = await _client.post(
      '/learning/sentences/${unitId.toLowerCase()}/exercises',
      body: {'type': type.apiValue, if (review) 'mode': 'REVIEW'},
    );
    _client.checkSession(epoch);
    final decoded = decodeSentenceExercise(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Dữ liệu lượt câu hỏi không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }

  Future<SentenceAnswerVerdict> submitAnswer(
    String unitId,
    SentenceAnswerPayload payload,
  ) async {
    final epoch = _client.sessionEpoch;
    final response = await _client.post(
      '/learning/sentences/${unitId.toLowerCase()}/answer',
      body: payload.toJson(),
    );
    _client.checkSession(epoch);
    final decoded = decodeSentenceAnswerVerdict(
      response is Map ? response['data'] : null,
    );
    if (decoded == null) {
      throw ApiException(
        message: 'Kết quả chấm đáp án không hợp lệ.',
        code: 'INVALID_RESPONSE',
      );
    }
    return decoded;
  }
}
