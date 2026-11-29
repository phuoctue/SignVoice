import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'practice_model_test.dart' show sessionFixture;

void main() {
  test(
    'sends only server session inputs and preserves answer retry payload',
    () async {
      final requests = <http.Request>[];
      final service = LearningService(
        client: ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient((r) async {
            requests.add(r);
            return http.Response.bytes(
              utf8.encode(
                jsonEncode({
                  'data': r.url.path.endsWith('/complete')
                      ? {
                          'summary': {'score': 1, 'total': 2},
                          'updated': [],
                        }
                      : r.url.path.endsWith('/answers')
                      ? {
                          'correct': false,
                          'attempts': 1,
                          'requeue': true,
                          'remaining': 2,
                        }
                      : sessionFixture(),
                }),
              ),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'},
            );
          }),
        ),
      );
      await service.createPracticeSession('topic', page: 2);
      await service.getPracticeSession('session');
      for (var i = 0; i < 2; i++) {
        await service.answerPractice(
          'session',
          questionId: 'q1',
          optionId: 'o3',
          attempt: 1,
        );
      }
      await service.completePractice('session');
      await service.completePractice('session', skipRemaining: true);
      expect(requests.map((r) => r.url.path), [
        '/api/v1/learning/topics/topic/practice-sessions',
        '/api/v1/learning/practice-sessions/session',
        '/api/v1/learning/practice-sessions/session/answers',
        '/api/v1/learning/practice-sessions/session/answers',
        '/api/v1/learning/practice-sessions/session/complete',
        '/api/v1/learning/practice-sessions/session/complete',
      ]);
      expect(jsonDecode(requests.first.body), {'page': 2, 'review': true});
      expect(requests[1].method, 'GET');
      expect(jsonDecode(requests[2].body), {
        'questionId': 'q1',
        'optionId': 'o3',
        'attempt': 1,
      });
      expect(requests[3].body, requests[2].body);
      expect(jsonDecode(requests[4].body), {});
      expect(jsonDecode(requests[5].body), {'skipRemaining': true});
    },
  );
  for (final row in [
    (409, 'PRACTICE_ATTEMPT_CONFLICT'),
    (410, 'PRACTICE_SESSION_EXPIRED'),
    (429, 'TOO_MANY_REQUESTS'),
    (403, 'GUEST_TRIAL_EXPIRED'),
  ]) {
    test('preserves ${row.$1} ${row.$2} for recovery', () async {
      final service = LearningService(
        client: ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient(
            (r) async => http.Response(
              jsonEncode({
                'error': {'code': row.$2, 'message': 'retry'},
              }),
              row.$1,
            ),
          ),
        ),
      );
      await expectLater(
        service.getPracticeSession('session'),
        throwsA(
          isA<ApiException>()
              .having((e) => e.statusCode, 'status', row.$1)
              .having((e) => e.code, 'code', row.$2),
        ),
      );
    });
  }
}
