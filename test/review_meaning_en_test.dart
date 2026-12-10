import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';

void main() {
  final approved = <String, dynamic>{
    'text': 'A greeting',
    'source': 'EDITOR',
    'status': 'APPROVED',
    'updatedAt': '2026-12-10T00:00:00.000Z',
  };
  test('learning meanings validate approval and remove reviewer identity', () {
    expect(
      decodeLearningMeaningEn({...approved, 'updatedBy': 'private'}),
      approved,
    );
    for (final raw in [
      null,
      {...approved, 'status': 'DRAFT'},
      {...approved, 'text': '<b>Hello</b>'},
      {...approved, 'text': 'A\u061cgreeting'},
      {...approved, 'source': 'INVALID'},
    ]) {
      expect(decodeLearningMeaningEn(raw), isNull);
    }
  });
  test('queue and notebook decode optional approved metadata', () {
    const id = '1123456789abcdef01234567';
    for (final raw in [
      approved,
      {...approved, 'status': 'DRAFT'},
      null,
    ]) {
      final expected = raw?['status'] == 'APPROVED' ? approved : null;
      final queue = ReviewQueue.decode({
        'items': [
          {
            'type': 'WORD',
            'entryId': id,
            'topicId': id,
            'topicTitle': 'Chào',
            'word': 'Chào',
            'stage': 'REVIEW',
            'stubborn': false,
            'dueAt': null,
            'meaningEn': raw,
          },
        ],
        'counts': {
          'words': 1,
          'sentences': 0,
          'total': 1,
          'reviewedToday': 0,
          'remaining': 10,
        },
        'dailyLimit': 10,
        'timeZone': 'Asia/Ho_Chi_Minh',
        'date': '2026-12-11',
        'estimatedMinutes': 1,
        'message': '',
        'degraded': false,
      });
      expect(queue.items.single['meaningEn'], expected);
      final mistakes = MistakesPage.decode({
        'items': [
          {
            '_id': id,
            'entryId': id,
            'topicId': id,
            'topicName': 'Chào',
            'word': 'Chào',
            'attempts': 1,
            'misses': 1,
            'missRate': 100,
            'resolved': false,
            'latestMatched': false,
            'lastWrongAt': '2026-12-10T00:00:00Z',
            'lastReviewedAt': '2026-12-10T00:00:00Z',
            'meaningEn': raw,
          },
        ],
        'windowDays': 90,
        'counts': {'total': 1, 'resolved': 0, 'unresolved': 1},
        'pagination': {'page': 1, 'pageSize': 20, 'total': 1, 'totalPages': 1},
      });
      expect(mistakes.items.single['meaningEn'], expected);
    }
  });
  test(
    'quiz models preserve result/recall metadata and tolerate legacy snapshots',
    () {
      for (final raw in [
        approved,
        {...approved, 'status': 'DRAFT'},
        null,
      ]) {
        final expected = raw?['status'] == 'APPROVED' ? approved : null;
        final quiz = decodeQuizMeanings({
          'questions': [
            {
              'entryId': 'word',
              'response': {'definition': 'Lời chào', 'meaningEn': raw},
            },
          ],
          'result': {
            'score': 10,
            'items': [
              {'word': 'Chào', 'meaningEn': raw},
            ],
          },
        });
        expect(quiz['questions'][0]['response']['meaningEn'], expected);
        expect(quiz['result']['items'][0]['meaningEn'], expected);
        expect(quiz['result']['score'], 10);
        expect(quiz['questions'][0]['response']['definition'], 'Lời chào');
      }
    },
  );
}
