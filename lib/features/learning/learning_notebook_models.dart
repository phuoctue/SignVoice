import 'dart:math' as math;

import 'package:shared_preferences/shared_preferences.dart';

import 'practice_model.dart';
import '../../models/dictionary_entry_model.dart';

/// Optional legacy fields and unapproved translations never block learning.
Map<String, dynamic>? decodeLearningMeaningEn(Object? value) {
  if (value is! Map<String, dynamic> || value['status'] != 'APPROVED') {
    return null;
  }
  final text = value['text'];
  if (text is! String ||
      text.trim().isEmpty ||
      text.trim().length > 300 ||
      RegExp(
        r'[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|&(?:#x?[\da-f]+|[a-z]+);',
        caseSensitive: false,
        unicode: true,
      ).hasMatch(text) ||
      !['AI_DRAFT', 'EDITOR', 'IMPORT'].contains(value['source']) ||
      value['updatedAt'] is! String ||
      DateTime.tryParse(value['updatedAt'] as String) == null) {
    return null;
  }
  return DictionaryMeaningEn.fromJson({
    'text': text,
    'source': value['source'],
    'status': 'APPROVED',
    'updatedAt': value['updatedAt'],
  }).toJson();
}

Map<String, dynamic> decodeLearningWordMeaning(Map<String, dynamic> value) => {
  ...value,
  'meaningEn': decodeLearningMeaningEn(value['meaningEn']),
};

Map<String, dynamic> decodeQuizMeanings(Map<String, dynamic> value) {
  final quiz = Map<String, dynamic>.from(value);
  if (value['questions'] is List) {
    quiz['questions'] = (value['questions'] as List).map((raw) {
      final question = decodeLearningWordMeaning(
        Map<String, dynamic>.from(raw as Map),
      );
      if (question['response'] is Map) {
        question['response'] = decodeLearningWordMeaning(
          Map<String, dynamic>.from(question['response'] as Map),
        );
      }
      return question;
    }).toList();
  }
  if (value['result'] is Map) {
    final result = Map<String, dynamic>.from(value['result'] as Map);
    if (result['items'] is List) {
      result['items'] = (result['items'] as List)
          .map(
            (raw) => decodeLearningWordMeaning(
              Map<String, dynamic>.from(raw as Map),
            ),
          )
          .toList();
    }
    quiz['result'] = result;
  }
  return quiz;
}

/// Strict readers for the notebook endpoints; unknown additive fields are allowed.
class NotebookJson {
  static Never invalid() =>
      throw const FormatException('Dữ liệu học tập không hợp lệ.');
  static Map<String, dynamic> object(Object? value) =>
      value is Map<String, dynamic> ? value : invalid();
  static List<dynamic> list(Object? value) => value is List ? value : invalid();
  static String text(Object? value) => value is String ? value : invalid();
  static String id(Object? value) {
    final result = text(value);
    if (!RegExp(r'^[a-fA-F0-9]{24}$').hasMatch(result)) invalid();
    return result;
  }

  static int integer(Object? value, {int min = 0, int? max}) =>
      value is int && value >= min && (max == null || value <= max)
      ? value
      : invalid();
  static bool boolean(Object? value) => value is bool ? value : invalid();
  static DateTime date(Object? value) {
    final raw = text(value);
    final result = DateTime.tryParse(raw);
    if (!RegExp(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$')
            .hasMatch(raw) ||
        result == null ||
        result.toUtc().toIso8601String().substring(0, 19) !=
            raw.substring(0, 19)) {
      invalid();
    }
    return result;
  }

  static double rate(Object? value) =>
      value is num && value.isFinite && value >= 0 && value <= 1
      ? value.toDouble()
      : invalid();
}

class NotebookPagination {
  NotebookPagination.decode(Object? value) {
    final json = NotebookJson.object(value);
    page = NotebookJson.integer(json['page'], min: 1, max: 10000);
    pageSize = NotebookJson.integer(json['pageSize'], min: 1, max: 50);
    total = NotebookJson.integer(json['total']);
    totalPages = NotebookJson.integer(json['totalPages']);
    if (totalPages != (total / pageSize).ceil()) NotebookJson.invalid();
  }
  late final int page, pageSize, total, totalPages;
}

class ReviewQueue {
  ReviewQueue.decode(Object? value) {
    final json = NotebookJson.object(value),
        counts = NotebookJson.object(json['counts']);
    degraded = NotebookJson.boolean(json['degraded']);
    int? count(String key) {
      if (!counts.containsKey(key)) NotebookJson.invalid();
      return counts[key] == null && degraded
          ? null
          : NotebookJson.integer(counts[key]);
    }

    words = count('words');
    sentences = count('sentences');
    total = count('total');
    reviewedToday = count('reviewedToday');
    remaining = count('remaining');
    if (words != null && sentences != null && total != words! + sentences!) {
      NotebookJson.invalid();
    }
    dailyLimit = json['dailyLimit'] == null && degraded
        ? null
        : NotebookJson.integer(json['dailyLimit'], min: 1, max: 200);
    for (final key in ['dailyLimit', 'timeZone', 'date']) {
      if (!json.containsKey(key)) NotebookJson.invalid();
    }
    if (json['timeZone'] != null) {
      if (NotebookJson.text(json['timeZone']).isEmpty) NotebookJson.invalid();
    } else if (!degraded) {
      NotebookJson.invalid();
    }
    if (json['date'] != null) {
      final raw = NotebookJson.text(json['date']);
      if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(raw)) NotebookJson.invalid();
      NotebookJson.date('${raw}T00:00:00Z');
    } else if (!degraded) {
      NotebookJson.invalid();
    }
    estimatedMinutes = NotebookJson.integer(json['estimatedMinutes']);
    message = NotebookJson.text(json['message']);
    items = NotebookJson.list(json['items'])
        .map((raw) {
          final row = Map<String, dynamic>.from(NotebookJson.object(raw));
          if (!['WORD', 'SENTENCE'].contains(row['type']) ||
              !['REVIEW', 'REMEMBERED'].contains(row['stage'])) {
            NotebookJson.invalid();
          }
          NotebookJson.id(row['topicId']);
          NotebookJson.text(row['topicTitle']);
          NotebookJson.text(row['word']);
          final stubborn = NotebookJson.boolean(row['stubborn']);
          if (row['type'] == 'WORD') {
            NotebookJson.id(row['entryId']);
          } else {
            if (!row.containsKey('entryId') ||
                row['entryId'] != null ||
                stubborn) {
              NotebookJson.invalid();
            }
            NotebookJson.id(row['unitId']);
          }
          if (!row.containsKey('dueAt')) NotebookJson.invalid();
          if (row['dueAt'] != null) NotebookJson.date(row['dueAt']);
          return row['type'] == 'WORD' ? decodeLearningWordMeaning(row) : row;
        })
        .toList(growable: false);
    if (estimatedMinutes != (items.length / 2).ceil() ||
        (remaining != null && items.length > remaining!) ||
        (dailyLimit != null &&
            reviewedToday != null &&
            remaining !=
                (dailyLimit! - reviewedToday!).clamp(0, dailyLimit!))) {
      NotebookJson.invalid();
    }
  }
  late final List<Map<String, dynamic>> items;
  late final int? words, sentences, total, reviewedToday, remaining, dailyLimit;
  late final int estimatedMinutes;
  late final bool degraded;
  late final String message;
  int get stubborn => items.where((row) => row['stubborn'] == true).length;
  int get wordItemCount => items.where((row) => row['type'] == 'WORD').length;
  int get sentenceItemCount =>
      items.where((row) => row['type'] == 'SENTENCE').length;
  bool get hasWords => wordItemCount > 0;
  bool get hasSentences => sentenceItemCount > 0;
  bool get remainingAllowsReview => remaining == null || remaining! > 0;
  bool get canStartWordSession => hasWords && remainingAllowsReview;
  bool get canStartSentenceSession => hasSentences && remainingAllowsReview;
  bool get isLimitReached =>
      !degraded && words != null && remaining == 0 && items.isEmpty;
  bool get isMixed => canStartWordSession && canStartSentenceSession;
  bool get isSentencesOnly => !canStartWordSession && canStartSentenceSession;
  bool get isWordsOnly => canStartWordSession && !canStartSentenceSession;
  int get totalDueSentences => sentences ?? sentenceItemCount;

  static const int sentenceBatchLimit = 30;
  static const String mobileDefaultReviewFormat = 'RECALL';

  int get availableWordsForSession {
    if (!canStartWordSession) return 0;
    if (remaining != null && items.length >= remaining! && words != null) {
      return math.max(wordItemCount, math.min(words!, remaining!));
    }
    return wordItemCount;
  }

  int estimateWordQuestions(int minutes) {
    if (!canStartWordSession) return 0;
    final byMinutes = math.min(minutes * 2, 20);
    final byRemaining = remaining ?? byMinutes;
    return math.max(
      0,
      math.min(byMinutes, math.min(byRemaining, availableWordsForSession)),
    );
  }

  int? remainingAfterWords(int minutes) {
    if (remaining == null) return null;
    return math.max(0, remaining! - estimateWordQuestions(minutes));
  }

  int get sentenceBatchCount {
    if (!canStartSentenceSession) return 0;
    final cap = remaining ?? sentenceBatchLimit;
    final pool = math.max(sentenceItemCount, totalDueSentences);
    return math.min(sentenceBatchLimit, math.min(cap, pool));
  }

  int sentenceStepCount(int minutes) {
    if (!canStartSentenceSession) return 0;
    if (!canStartWordSession) return sentenceBatchCount;
    final cap = remainingAfterWords(minutes) ?? sentenceBatchLimit;
    final pool = math.max(sentenceItemCount, totalDueSentences);
    return math.min(sentenceBatchLimit, math.min(cap, pool));
  }

  bool get hasSentenceOverflowBeyondBatch =>
      totalDueSentences > sentenceBatchLimit;
  bool get sentenceCappedByDailyGoal =>
      remaining != null && totalDueSentences > remaining!;
}

const String _todayReviewFormatPrefsKey = 'signvoice_today_review_format';
const String _todayReviewModePrefsKey = 'signvoice_today_review_mode';

const String defaultTodayReviewMode = 'COMBINED';
const List<String> allowedTodayReviewModes = [
  'COMBINED',
  'WORD_CAMERA',
  'SENTENCE_CAMERA',
];

Future<({String mode, bool remembered})> readPreferredTodayReviewMode() async {
  try {
    final prefs = await SharedPreferences.getInstance();
    final stored = prefs.getString(_todayReviewModePrefsKey);
    if (stored != null && allowedTodayReviewModes.contains(stored)) {
      return (mode: stored, remembered: true);
    }
  } catch (_) {
    // Keep default mode when SharedPreferences is unavailable (e.g. unit tests).
  }
  return (mode: defaultTodayReviewMode, remembered: false);
}

Future<void> writePreferredTodayReviewMode(String mode) async {
  if (!allowedTodayReviewModes.contains(mode)) return;
  try {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_todayReviewModePrefsKey, mode);
  } catch (_) {
    // Ignore storage failures cleanly.
  }
}

/// Legacy TodayReview format preference helpers retained for existing
/// decoder/widget compatibility tests; `TodayReviewScreen` uses
/// `readPreferredTodayReviewMode` and `writePreferredTodayReviewMode`.
Future<({String format, bool remembered})> readPreferredReviewFormat() async {
  try {
    final prefs = await SharedPreferences.getInstance();
    final stored = prefs.getString(_todayReviewFormatPrefsKey);
    if (stored != null && (stored == 'RECALL' || stored == 'VIDEO_CHOICE')) {
      return (format: stored, remembered: true);
    }
  } catch (_) {
    // Keep default format when SharedPreferences is unavailable (e.g. unit tests).
  }
  return (format: ReviewQueue.mobileDefaultReviewFormat, remembered: false);
}

/// Legacy companion to [readPreferredReviewFormat]; kept for compatibility tests.
Future<void> writePreferredReviewFormat(String format) async {
  if (format != 'RECALL' && format != 'VIDEO_CHOICE') return;
  try {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_todayReviewFormatPrefsKey, format);
  } catch (_) {
    // Ignore storage failures cleanly.
  }
}

class SentenceMistakesPage {
  SentenceMistakesPage.decode(Object? value) {
    final json = NotebookJson.object(value);
    if (json['windowDays'] != 7) NotebookJson.invalid();
    final counts = NotebookJson.object(json['counts']);
    total = NotebookJson.integer(counts['total']);
    resolved = NotebookJson.integer(counts['resolved']);
    unresolved = NotebookJson.integer(counts['unresolved']);
    unavailable = NotebookJson.integer(counts['unavailable']);
    pagination = NotebookPagination.decode(json['pagination']);
    if (total != resolved + unresolved ||
        pagination.total != total + unavailable) {
      NotebookJson.invalid();
    }
    items = NotebookJson.list(json['items'])
        .map((raw) {
          final row = Map<String, dynamic>.from(NotebookJson.object(raw));
          NotebookJson.id(row['unitId']);
          if (row['topicId'] != null) NotebookJson.id(row['topicId']);
          NotebookJson.text(row['title']);
          NotebookJson.text(row['topicName']);
          final types = NotebookJson.list(row['exerciseTypes']);
          if (types.isEmpty ||
              types.toSet().length != types.length ||
              types.any(
                (type) =>
                    !['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS'].contains(type),
              )) {
            NotebookJson.invalid();
          }
          NotebookJson.integer(row['contentVersion'], min: 1);
          NotebookJson.boolean(row['resolved']);
          final available = NotebookJson.boolean(row['available']);
          if (available
              ? row['unavailableReason'] != null || row['topicId'] == null
              : ![
                  'VERSION_CHANGED',
                  'CONTENT_UNAVAILABLE',
                  'PROGRESS_RESET',
                ].contains(row['unavailableReason'])) {
            NotebookJson.invalid();
          }
          final attempts = NotebookJson.integer(row['attempts'], min: 1);
          NotebookJson.integer(row['misses'], min: 1, max: attempts);
          NotebookJson.date(row['lastWrongAt']);
          NotebookJson.date(row['lastReviewedAt']);
          return row;
        })
        .toList(growable: false);
    if (items.length > pagination.pageSize) NotebookJson.invalid();
  }
  late final List<Map<String, dynamic>> items;
  late final int total, resolved, unresolved, unavailable;
  late final NotebookPagination pagination;
}

class MistakesPage {
  MistakesPage.decode(Object? value) {
    final json = NotebookJson.object(value),
        counts = NotebookJson.object(json['counts']);
    windowDays = NotebookJson.integer(json['windowDays'], min: 1);
    total = NotebookJson.integer(counts['total']);
    unresolved = NotebookJson.integer(counts['unresolved']);
    resolved = NotebookJson.integer(counts['resolved']);
    if (total != unresolved + resolved) NotebookJson.invalid();
    pagination = NotebookPagination.decode(json['pagination']);
    if (pagination.total != total) NotebookJson.invalid();
    items = NotebookJson.list(json['items'])
        .map((raw) {
          final row = Map<String, dynamic>.from(NotebookJson.object(raw));
          if (NotebookJson.id(row['_id']) != NotebookJson.id(row['entryId'])) {
            NotebookJson.invalid();
          }
          NotebookJson.id(row['topicId']);
          NotebookJson.text(row['word']);
          NotebookJson.text(row['topicName']);
          final attempts = NotebookJson.integer(row['attempts'], min: 1);
          NotebookJson.integer(row['misses'], min: 1, max: attempts);
          NotebookJson.integer(row['missRate'], max: 100);
          if (NotebookJson.boolean(row['resolved']) !=
              NotebookJson.boolean(row['latestMatched'])) {
            NotebookJson.invalid();
          }
          NotebookJson.date(row['lastWrongAt']);
          NotebookJson.date(row['lastReviewedAt']);
          for (final key in [
            'definition',
            'usageExample',
            'notes',
            'videoUrl',
            'thumbnailUrl',
          ]) {
            if (row.containsKey(key)) NotebookJson.text(row[key]);
          }
          if (row.containsKey('imageUrls')) {
            for (final url in NotebookJson.list(row['imageUrls'])) {
              NotebookJson.text(url);
            }
          }
          for (final key in ['cameraExempt', 'mediaUnavailable']) {
            if (row.containsKey(key)) NotebookJson.boolean(row[key]);
          }
          if (row['signTemplate'] != null) {
            NotebookJson.object(row['signTemplate']);
          }
          return decodeLearningWordMeaning(row);
        })
        .toList(growable: false);
    if (items.length > pagination.pageSize) NotebookJson.invalid();
  }
  late final List<Map<String, dynamic>> items;
  late final int windowDays, total, unresolved, resolved;
  late final NotebookPagination pagination;
}

Map<String, dynamic> decodeTodayQuiz(Object? value, String format) {
  final json = Map<String, dynamic>.from(NotebookJson.object(value));
  NotebookJson.id(json['_id']);
  final expectedKind = switch (format) {
    'CAMERA' => 'CAMERA',
    'RECALL' => 'VIDEO_RECALL',
    _ => 'VIDEO_CHOICE',
  };
  if (json['status'] != 'DRAFT' || json['kind'] != expectedKind) {
    NotebookJson.invalid();
  }
  NotebookJson.boolean(json['libraryChanged']);
  NotebookJson.boolean(json['grading']);
  NotebookJson.date(json['createdAt']);
  if (!json.containsKey('result') || json['result'] != null) {
    NotebookJson.invalid();
  }
  final questions = NotebookJson.list(json['questions']);
  if (questions.isEmpty || questions.length > 20) {
    NotebookJson.invalid();
  }
  if (format == 'CAMERA') {
    for (final raw in questions) {
      final q = NotebookJson.object(raw);
      final qType = q['type'];
      if (qType == 'SENTENCE') {
        NotebookJson.id(q['unitId']);
        NotebookJson.id(q['topicId']);
        NotebookJson.object(q['sentence']);
        NotebookJson.boolean(q['captured']);
        continue;
      }
      NotebookJson.id(q['entryId']);
      NotebookJson.id(q['topicId']);
      NotebookJson.text(q['word']);
      if (q.containsKey('captured')) NotebookJson.boolean(q['captured']);
      if (q.containsKey('selfCheck')) NotebookJson.boolean(q['selfCheck']);
      if (q.containsKey('cameraExempt')) {
        NotebookJson.boolean(q['cameraExempt']);
      }
    }
    return decodeQuizMeanings(json);
  }
  final answers = NotebookJson.list(json['answers']);
  if (answers.length != questions.length) {
    NotebookJson.invalid();
  }
  for (final answer in answers) {
    NotebookJson.text(answer);
  }
  for (final raw in questions) {
    final q = NotebookJson.object(raw);
    NotebookJson.id(q['entryId']);
    NotebookJson.id(q['topicId']);
    NotebookJson.text(q['prompt']);
    if (!['AI_DRAFT', 'HUMAN', null].contains(q['contentSource'])) {
      NotebookJson.invalid();
    }
    for (final key in ['videoUrl', 'thumbnailUrl']) {
      NotebookJson.text(q[key]);
    }
    for (final image in NotebookJson.list(q['imageUrls'])) {
      NotebookJson.text(image);
    }
    if (![
      'QIPEDC_TOP_RIGHT',
      'VIESIGN_BOTTOM_RIGHT',
      null,
    ].contains(q['answerMaskKind'])) {
      NotebookJson.invalid();
    }
    NotebookJson.boolean(q['answerMasked']);
    if (format == 'VIDEO_CHOICE') {
      final options = NotebookJson.list(q['options']);
      if (options.length != 4) NotebookJson.invalid();
      final ids = <String>{};
      for (final raw in options) {
        final option = NotebookJson.object(raw);
        if (!ids.add(NotebookJson.text(option['value'])) ||
            option['value'] == '') {
          NotebookJson.invalid();
        }
        NotebookJson.text(option['label']);
        NotebookJson.boolean(option['answerMasked']);
        if (![
          'QIPEDC_TOP_RIGHT',
          'VIESIGN_BOTTOM_RIGHT',
          null,
        ].contains(option['answerMaskKind'])) {
          NotebookJson.invalid();
        }
      }
    } else {
      if (!q.containsKey('hint') || !q.containsKey('response')) {
        NotebookJson.invalid();
      }
      if (q['hint'] != null) NotebookJson.text(q['hint']);
      if (q['response'] != null) NotebookJson.object(q['response']);
    }
  }
  return decodeQuizMeanings(json);
}

class HardWordsPage {
  HardWordsPage.decode(Object? value) {
    final json = NotebookJson.object(value);
    pagination = NotebookPagination.decode(json['pagination']);
    items = NotebookJson.list(json['items'])
        .map((raw) {
          final row = Map<String, dynamic>.from(NotebookJson.object(raw));
          NotebookJson.id(row['entryId']);
          NotebookJson.id(row['topicId']);
          NotebookJson.text(row['word']);
          NotebookJson.text(row['topicTitle']);
          final attempts = NotebookJson.integer(row['attempts']);
          NotebookJson.integer(row['wrong'], max: attempts);
          final cameras = NotebookJson.integer(row['cameraAttempts']);
          NotebookJson.integer(row['cameraFailures'], max: cameras);
          NotebookJson.rate(row['wrongRate']);
          NotebookJson.rate(row['cameraFailureRate']);
          final reasons = NotebookJson.list(row['topCameraReasons']);
          if (reasons.length > 5) NotebookJson.invalid();
          for (final raw in reasons) {
            final reason = NotebookJson.object(raw);
            NotebookJson.text(reason['reason']);
            NotebookJson.integer(reason['count'], min: 1);
          }
          return row;
        })
        .toList(growable: false);
    if (items.length > pagination.pageSize) NotebookJson.invalid();
  }
  late final List<Map<String, dynamic>> items;
  late final NotebookPagination pagination;
}

PracticeSession decodeMistakesPractice(Object? value) {
  final json = NotebookJson.object(value);
  NotebookJson.id(json['sessionId']);
  if (json['status'] != 'OPEN' || json['cameraRequired'] != false) {
    NotebookJson.invalid();
  }
  NotebookJson.integer(json['page'], min: 1, max: 1);
  NotebookJson.date(json['expiresAt']);
  NotebookJson.integer(json['remaining'], min: 1, max: 20);
  final questions = NotebookJson.list(json['questions']);
  if (questions.isEmpty || questions.length > 20) NotebookJson.invalid();
  final questionIds = <String>{};
  for (final raw in questions) {
    final q = NotebookJson.object(raw);
    final id = NotebookJson.text(q['questionId']);
    if (id.isEmpty ||
        !questionIds.add(id) ||
        !['WORD_TO_VIDEO', 'VIDEO_TO_MEANING'].contains(q['direction'])) {
      NotebookJson.invalid();
    }
    NotebookJson.integer(q['attempts'], max: 5);
    for (final key in ['solved', 'exhausted']) {
      NotebookJson.boolean(q[key]);
    }
    if (!q.containsKey('lastCorrect')) NotebookJson.invalid();
    if (q['lastCorrect'] != null) NotebookJson.boolean(q['lastCorrect']);
    final prompt = NotebookJson.object(q['prompt']);
    NotebookJson.text(
      prompt[q['direction'] == 'WORD_TO_VIDEO' ? 'label' : 'videoUrl'],
    );
    final options = NotebookJson.list(q['options']);
    if (options.length != 4) NotebookJson.invalid();
    final ids = <String>{};
    for (final raw in options) {
      final option = NotebookJson.object(raw);
      final id = NotebookJson.text(option['optionId']);
      if (id.isEmpty || !ids.add(id)) NotebookJson.invalid();
      NotebookJson.text(
        option[q['direction'] == 'WORD_TO_VIDEO' ? 'videoUrl' : 'label'],
      );
    }
  }
  try {
    return PracticeSession.fromJson(json);
  } catch (_) {
    NotebookJson.invalid();
  }
}
