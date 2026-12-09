import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/user/user_data_service.dart';

import 'auth_fixtures.dart';

void main() {
  for (final version in [1, 2]) {
    test(
      'existing Flutter export parser saves streamed JSON v$version',
      () async {
        final data = <String, dynamic>{
          'profile': {'id': 'a' * 24},
          'settings': {},
          for (final key in [
            'favorites',
            'searchHistory',
            'learningHistory',
            'learningProgress',
            'signCollections',
            'signNotes',
            'personalWords',
            'enrollments',
            'reviews',
            'practiceSessions',
            'rewards',
          ])
            key: [],
          'conversations': [
            {'content': 'Dữ liệu của tôi'},
          ],
          'exportedAt': '2026-12-10T00:00:00.000Z',
          if (version == 2) ...{
            'exportVersion': 2,
            'sentenceProgress': [
              {'unitId': 'b' * 24, 'attempts': 2},
            ],
            'sentenceExercises': [
              {'submission': 'my-answer', 'correct': false},
            ],
          },
        };
        final bytes = utf8.encode(jsonEncode({'success': true, 'data': data}));
        final api = ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient.streaming((request, _) async {
            expect(request.url.path, endsWith('/users/data/export'));
            return http.StreamedResponse(
              Stream.fromIterable([
                for (var i = 0; i < bytes.length; i += 37)
                  bytes.sublist(
                    i,
                    i + 37 < bytes.length ? i + 37 : bytes.length,
                  ),
              ]),
              200,
              headers: {'content-type': 'application/json'},
            );
          }),
        );
        final parsed = await UserDataService(apiClient: api).exportData();
        expect(
          jsonDecode(const JsonEncoder.withIndent('  ').convert(parsed)),
          data,
        );
      },
    );
  }
  test(
    'existing Flutter parser rejects a partial export before saving',
    () async {
      final api = ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient(
          (_) async => http.Response(
            '{"success":true,"data":{"conversations":[',
            200,
            headers: {'content-type': 'application/json'},
          ),
        ),
      );
      await expectLater(
        UserDataService(apiClient: api).exportData(),
        throwsA(anything),
      );
    },
  );
}
