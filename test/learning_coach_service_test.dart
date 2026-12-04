import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

void main() {
  testWidgets('coach waits for a slow model and uses the new learning API', (
    tester,
  ) async {
    http.Request? sent;
    var ready = false;
    final transport = MockClient((request) async {
      if (request.method == 'POST') {
        sent = request;
        Timer(const Duration(seconds: 45), () => ready = true);
        return http.Response(
          '{"data":{"id":"slow-coach","state":"pending"}}',
          202,
        );
      }
      return http.Response(
        jsonEncode({
          'success': true,
          'data': ready
              ? {
                  'id': 'slow-coach',
                  'state': 'completed',
                  'result': {
                    'source': 'lm-studio',
                    'advice': 'Ôn lại nhóm từ cần luyện tập.',
                  },
                }
              : {'id': 'slow-coach', 'state': 'pending'},
        }),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    });
    final client = ApiClient(
      client: transport,
      tokenStorage: MemoryTokenStore(),
    );
    final service = LearningService(client: client);
    LearningRecord? result;
    Object? failure;
    final pending = service.coach().then<void>(
      (value) {
        result = value;
      },
      onError: (Object error) {
        failure = error;
      },
    );
    await tester.pump();
    expect(sent?.method, 'POST');
    expect(sent?.url.path, endsWith('/learning/coach'));
    expect(jsonDecode(sent!.body)['async'], true);
    await tester.pump(const Duration(seconds: 31));
    expect(failure, isNull);
    expect(result, isNull);
    await tester.pump(const Duration(seconds: 15));
    await tester.pump(const Duration(seconds: 3));
    await pending;
    expect(result?['source'], 'lm-studio');
    expect(result?['advice'], contains('Ôn lại'));
    client.dispose();
  });
}
