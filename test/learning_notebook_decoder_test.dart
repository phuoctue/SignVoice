import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';

Map<String, dynamic> queueFixture() => {
  'items': <dynamic>[],
  'counts': {
    'words': 0,
    'sentences': 0,
    'total': 0,
    'reviewedToday': 0,
    'remaining': 10,
  },
  'dailyLimit': 10,
  'timeZone': 'Asia/Ho_Chi_Minh',
  'date': '2026-12-08',
  'estimatedMinutes': 0,
  'degraded': false,
  'message': 'Chưa có từ đến hạn.',
};

Map<String, dynamic> mistakesFixture() => {
  'items': <dynamic>[],
  'windowDays': 90,
  'counts': {'total': 0, 'unresolved': 0, 'resolved': 0},
  'pagination': {'page': 1, 'pageSize': 20, 'total': 0, 'totalPages': 0},
};

Map<String, dynamic> todayQuizFixture({bool recall = false}) => {
  '_id': '444444444444444444444444',
  'status': 'DRAFT',
  'kind': recall ? 'VIDEO_RECALL' : 'VIDEO_CHOICE',
  'answers': [''],
  'questions': [
    {
      'entryId': '111111111111111111111111',
      'topicId': '222222222222222222222222',
      'contentSource': null,
      'prompt': 'Ký hiệu này có nghĩa là gì?',
      'videoUrl': '',
      'thumbnailUrl': '',
      'imageUrls': <dynamic>[],
      'answerMaskKind': null,
      'answerMasked': true,
      if (recall) 'hint': null,
      if (recall) 'response': null,
      if (!recall)
        'options': List.generate(
          4,
          (i) => {
            'value': '00000000-0000-4000-8000-00000000000$i',
            'label': 'Nghĩa $i',
            'answerMaskKind': null,
            'answerMasked': true,
          },
        ),
    },
  ],
  'result': null,
  'libraryChanged': false,
  'grading': false,
  'createdAt': '2026-12-08T06:00:00.000Z',
};

Map<String, dynamic> notebookPracticeFixture() => {
  'sessionId': '555555555555555555555555',
  'status': 'OPEN',
  'page': 1,
  'expiresAt': '2026-12-08T08:00:00.000Z',
  'cameraRequired': false,
  'remaining': 1,
  'questions': [
    {
      'questionId': '10000000-0000-4000-8000-000000000001',
      'direction': 'WORD_TO_VIDEO',
      'type': 'quiz',
      'prompt': {'label': 'Mẹ'},
      'options': List.generate(
        4,
        (i) => {
          'optionId': '00000000-0000-4000-8000-00000000000$i',
          'videoUrl': '',
          'posterUrl': '',
          'answerMaskKind': null,
          'answerMasked': true,
        },
      ),
      'attempts': 0,
      'lastCorrect': null,
      'solved': false,
      'exhausted': false,
    },
  ],
};

void main() {
  test('queue accepts empty and preserves degraded unknown counts', () {
    expect(ReviewQueue.decode(queueFixture()).items, isEmpty);
    final json = queueFixture()..['degraded'] = true;
    json['counts'] = {
      'words': null,
      'sentences': 0,
      'total': null,
      'reviewedToday': null,
      'remaining': null,
    };
    json['dailyLimit'] = json['timeZone'] = json['date'] = null;
    expect(ReviewQueue.decode(json).total, isNull);
  });
  test('queue rejects missing fields, wrong types and malformed items', () {
    for (final value in [
      <String, dynamic>{},
      queueFixture()..['estimatedMinutes'] = '0',
      queueFixture()..['degraded'] = 'false',
      queueFixture()
        ..['items'] = [
          {'type': 'WORD'},
        ],
    ]) {
      expect(() => ReviewQueue.decode(value), throwsFormatException);
    }
  });
  test('mistakes requires pagination and real boolean resolved state', () {
    expect(MistakesPage.decode(mistakesFixture()).items, isEmpty);
    expect(
      () => MistakesPage.decode(mistakesFixture()..['pagination'] = {}),
      throwsFormatException,
    );
    expect(
      () => MistakesPage.decode(
        mistakesFixture()
          ..['items'] = [
            {'resolved': 'false'},
          ],
      ),
      throwsFormatException,
    );
  });
  test(
    'queue keeps due counts separate from capped items and validates sentences',
    () {
      final value = queueFixture()
        ..['counts'] = {
          'words': 5,
          'sentences': 1,
          'total': 6,
          'reviewedToday': 9,
          'remaining': 1,
        }
        ..['items'] = [
          {
            'type': 'SENTENCE',
            'entryId': null,
            'unitId': '333333333333333333333333',
            'topicId': '222222222222222222222222',
            'topicTitle': 'Gia đình',
            'word': 'Bài học câu 1',
            'stage': 'REVIEW',
            'dueAt': null,
            'stubborn': false,
          },
        ]
        ..['estimatedMinutes'] = 1;
      expect(ReviewQueue.decode(value).total, 6);
      (value['items'] as List).first['entryId'] = '111111111111111111111111';
      expect(() => ReviewQueue.decode(value), throwsFormatException);
    },
  );
  test('queue rejects invalid date and inconsistent budget', () {
    expect(
      () => ReviewQueue.decode(queueFixture()..['date'] = '2026-02-30'),
      throwsFormatException,
    );
    final value = queueFixture();
    (value['counts'] as Map)['remaining'] = 11;
    expect(() => ReviewQueue.decode(value), throwsFormatException);
  });
  test(
    'today quiz supports multi-topic choice and recall without a root topic',
    () {
      final choice = todayQuizFixture();
      (choice['questions'] as List).add({
        ...Map<String, dynamic>.from((choice['questions'] as List).first as Map),
        'topicId': '333333333333333333333333',
      });
      choice['answers'] = ['', ''];
      expect(
        decodeTodayQuiz(choice, 'VIDEO_CHOICE')['questions'],
        hasLength(2),
      );
      expect(
        decodeTodayQuiz(todayQuizFixture(recall: true), 'RECALL')['kind'],
        'VIDEO_RECALL',
      );
      final resumed = todayQuizFixture(recall: true);
      (resumed['questions'] as List).first['hint'] = 'Gồm hai tiếng.';
      expect(decodeTodayQuiz(resumed, 'RECALL')['questions'], hasLength(1));
    },
  );
  test('today quiz rejects mismatched kind, questions, masks and duplicated options', () {
    for (final mutate in <void Function(Map<String, dynamic>)>[
      (j) => j['kind'] = 'CAMERA',
      (j) => j['questions'] = [],
      (j) => j['answers'] = [],
      (j) => (j['questions'] as List).first['topicId'] = 'bad',
      (j) => (j['questions'] as List).first['answerMasked'] = 'true',
      (j) {
        final options = (j['questions'] as List).first['options'] as List;
        options[1]['value'] = options[0]['value'];
      },
    ]) {
      final value = todayQuizFixture();
      mutate(value);
      expect(
        () => decodeTodayQuiz(value, 'VIDEO_CHOICE'),
        throwsFormatException,
      );
    }
  });
  test(
    'mistakes practice rejects invalid direction, counts and duplicate choices',
    () {
      expect(
        decodeMistakesPractice(notebookPracticeFixture()).questions,
        hasLength(1),
      );
      for (final mutate in <void Function(Map<String, dynamic>)>[
        (j) => j['cameraRequired'] = true,
        (j) => j['remaining'] = '1',
        (j) => (j['questions'] as List).first['direction'] = 'CAMERA',
        (j) => (j['questions'] as List).first['solved'] = 'false',
        (j) {
          final options = (j['questions'] as List).first['options'] as List;
          options[1]['optionId'] = options[0]['optionId'];
        },
      ]) {
        final value = notebookPracticeFixture();
        mutate(value);
        expect(() => decodeMistakesPractice(value), throwsFormatException);
      }
    },
  );
  test('hard words uses fractional rates and rejects malformed pagination', () {
    final value = {
      'items': <dynamic>[],
      'pagination': {'page': 1, 'pageSize': 20, 'total': 0, 'totalPages': 0},
    };
    expect(HardWordsPage.decode(value).items, isEmpty);
    expect(
      () => HardWordsPage.decode({
        ...value,
        'pagination': {'page': 0},
      }),
      throwsFormatException,
    );
  });
}
