import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/admin/admin_learning_service.dart';

import 'auth_fixtures.dart';
import 'learning_notebook_decoder_test.dart';
import 'sentence_mistakes_test.dart' show sentenceMistakesFixture;

void main() {
  test(
    'sentence notebook uses paginated read-only endpoint and validates input',
    () async {
      final requests = <http.Request>[];
      final service = LearningService(
        client: ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient((request) async {
            requests.add(request);
            return http.Response(
              jsonEncode({'success': true, 'data': sentenceMistakesFixture()}),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'},
            );
          }),
        ),
      );
      expect((await service.sentenceMistakes()).unresolved, 1);
      expect(requests.single.method, 'GET');
      expect(requests.single.url.path, '/api/v1/learning/mistakes/sentences');
      expect(requests.single.url.queryParameters, {
        'page': '1',
        'pageSize': '20',
      });
      await expectLater(service.sentenceMistakes(page: 0), throwsArgumentError);
      expect(requests.length, 1);
    },
  );
  test(
    'notebook sends exact contracts and hands off the multi-topic quiz once',
    () async {
      final requests = <http.Request>[];
      final api = ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient((request) async {
          requests.add(request);
          final path = request.url.path;
          final data = path.endsWith('/queue')
              ? queueFixture()
              : path.endsWith('/start') || path.contains('/quizzes/')
              ? todayQuizFixture(recall: request.body.contains('RECALL'))
              : path.endsWith('/mistakes')
              ? mistakesFixture()
              : path.endsWith('/hard-words')
              ? {
                  'items': [],
                  'pagination': {
                    'page': 1,
                    'pageSize': 20,
                    'total': 0,
                    'totalPages': 0,
                  },
                }
              : notebookPracticeFixture();
          return http.Response.bytes(
            utf8.encode(jsonEncode({'success': true, 'data': data})),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );
      final service = LearningService(client: api);
      await service.reviewQueue();
      final quiz = await service.startReview(format: 'RECALL', minutes: 15);
      expect(
        (await service.quiz(quiz['_id'] as String))['kind'],
        'VIDEO_RECALL',
      );
      expect(requests, hasLength(2));
      await service.quiz(quiz['_id'] as String);
      await service.mistakes(page: 2);
      await service.startMistakesPractice(
        entryIds: ['111111111111111111111111'],
        limit: 1,
      );
      await ApiAdminLearningService(apiClient: api).hardWords();
      expect(requests.map((r) => r.url.path), [
        '/api/v1/learning/review/queue',
        '/api/v1/learning/review/start',
        '/api/v1/learning/quizzes/444444444444444444444444',
        '/api/v1/learning/mistakes',
        '/api/v1/learning/mistakes/practice',
        '/api/v1/admin/learning/hard-words',
      ]);
      expect(requests.first.url.query, isEmpty);
      expect(jsonDecode(requests[1].body), {'format': 'RECALL', 'minutes': 15});
      expect(requests[3].url.queryParameters, {'page': '2', 'pageSize': '20'});
      expect(jsonDecode(requests[4].body), {
        'entryIds': ['111111111111111111111111'],
        'limit': 1,
      });
      expect(requests.last.url.queryParameters, {
        'page': '1',
        'pageSize': '20',
      });
    },
  );
  test('notebook rejects invalid inputs without network calls', () async {
    var calls = 0;
    final service = LearningService(
      client: ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient((r) async {
          calls++;
          return http.Response('{}', 200);
        }),
      ),
    );
    await expectLater(
      service.startReview(format: 'CAMERA', minutes: 5),
      throwsArgumentError,
    );
    await expectLater(
      service.startReview(format: 'RECALL', minutes: 7),
      throwsArgumentError,
    );
    await expectLater(service.mistakes(page: 0), throwsArgumentError);
    await expectLater(
      service.startMistakesPractice(entryIds: [], limit: 1),
      throwsArgumentError,
    );
    await expectLater(
      service.startMistakesPractice(entryIds: ['bad']),
      throwsArgumentError,
    );
    expect(calls, 0);
  });
  test(
    'notebook preserves daily limit and practice conflicts for recovery',
    () async {
      final service = LearningService(
        client: ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient(
            (r) async => http.Response(
              jsonEncode({
                'success': false,
                'error': {
                  'code': 'REVIEW_DAILY_LIMIT',
                  'message': 'Đã đủ mục tiêu hôm nay.',
                },
              }),
              409,
              headers: {'content-type': 'application/json; charset=utf-8'},
            ),
          ),
        ),
      );
      await expectLater(
        service.startReview(format: 'RECALL', minutes: 5),
        throwsA(
          isA<ApiException>().having(
            (e) => e.code,
            'code',
            'REVIEW_DAILY_LIMIT',
          ),
        ),
      );
    },
  );
}
