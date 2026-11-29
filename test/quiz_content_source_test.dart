import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

void main() {
  test(
    'quiz JSON preserves optional sources on questions, responses and results',
    () async {
      for (final source in ['AI_DRAFT', 'HUMAN', null]) {
        final api = ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient(
            (_) async => http.Response(
              jsonEncode({
                'data': {
                  'questions': [
                    {
                      'contentSource': source,
                      'response': {'contentSource': source},
                      'options': [{}],
                    },
                  ],
                  'result': {
                    'items': [
                      {'contentSource': source},
                    ],
                  },
                },
              }),
              200,
            ),
          ),
        );
        final quiz = await LearningService(client: api).quiz('quiz');
        final question = (quiz['questions'] as List).first as Map;
        expect(question['contentSource'], source);
        expect((question['response'] as Map)['contentSource'], source);
        expect(
          ((quiz['result'] as Map)['items'] as List).first['contentSource'],
          source,
        );
        expect((question['options'] as List).first['contentSource'], isNull);
        api.dispose();
      }
    },
  );
}
