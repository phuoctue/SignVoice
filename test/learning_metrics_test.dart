import 'package:flutter_test/flutter_test.dart';

import 'dart:convert';
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_metrics.dart';

import 'auth_fixtures.dart' show MemoryTokenStore;

void main() {
  test('account reset discards in-flight measurement', () async {
    final metrics = LearningMetrics();
    final response = Completer<int>();
    final pending = metrics.request(
      '/learning/today',
      'GET',
      null,
      () => response.future,
    );
    metrics.clear();
    response.complete(42);
    expect(await pending, 42);
    expect(metrics.snapshot(), isEmpty);
  });
  test('real Flutter request boundary measures sentence review and cursor conflicts', () async {
    final previous = debugPrint;
    final lines = <String>[];
    debugPrint = (String? message, {int? wrapWidth}) {
      if (message != null) lines.add(message);
    };
    addTearDown(() => debugPrint = previous);
    final transport = MockClient(
      (request) async => request.url.path.endsWith('/cursor')
          ? http.Response(
              jsonEncode({
                'success': false,
                'error': {'code': 'CURSOR_CONFLICT', 'message': 'secret'},
              }),
              409,
            )
          : http.Response(
              jsonEncode({
                'success': true,
                'data': {'exerciseId': 'one', 'replayed': false},
              }),
              200,
            ),
    );
    addTearDown(transport.close);
    final api = ApiClient(
      client: transport,
      tokenStorage: MemoryTokenStore()..accessToken = 'fixture',
    );
    await api.post(
      '/learning/sentences/unit/exercises',
      body: {'mode': 'REVIEW', 'answer': 'secret'},
    );
    await api.post(
      '/learning/sentences/unit/answer',
      body: {'exerciseId': 'one'},
    );
    await expectLater(
      api.patch('/learning/topics/topic/cursor', body: {}),
      throwsA(isA<ApiException>()),
    );
    final rows = lines
        .where((line) => line.startsWith('SIGNVOICE_LEARNING '))
        .map((line) => jsonDecode(line.substring(19)) as Map)
        .toList();
    expect(rows.expand((row) => row['events'] as List), [
      'learning_started',
      'review_completed',
      'request_failed',
      'resume_conflict',
    ]);
    expect(rows[1]['flow'], 'sentence_review');
    expect(lines.join(), isNot(contains('secret')));
  });
  test(
    'completion/replay/retry never serializes input or swallows failure',
    () async {
      final metrics = LearningMetrics();
      const secret = 'private@example.invalid';
      const path = '/learning/words/$secret/progress?video=secret';
      final error = StateError(secret);
      await expectLater(
        metrics.request(path, 'PATCH', {
          'stage': 'REMEMBERED',
          'answer': secret,
        }, () async => throw error),
        throwsA(same(error)),
      );
      await metrics.request(path, 'PATCH', {
        'stage': 'REMEMBERED',
      }, () async => <String, dynamic>{});
      await metrics.request(path, 'PATCH', {
        'stage': 'REMEMBERED',
      }, () async => <String, dynamic>{});
      final rows = metrics.snapshot();
      expect(rows.length, 3);
      expect(rows[1]['retry'], true);
      expect(rows.expand((row) => row['events'] as List), [
        'learning_started',
        'request_failed',
        'lesson_completed',
      ]);
      expect(rows.toString(), isNot(contains(secret)));
      expect(rows.toString(), isNot(contains('video')));
    },
  );
  test(
    'bounds local samples, survives log failures and expires samples',
    () async {
      var now = 0;
      final metrics = LearningMetrics(
        clock: () => now,
        log: (_) => throw StateError('disk'),
      );
      for (var i = 0; i < 65; i++) {
        await metrics.request('/learning/today', 'GET', null, () async => 42);
      }
      expect(metrics.snapshot().length, 60);
      for (var minute = 1; minute < 12; minute++) {
        now = minute * 60000;
        for (var i = 0; i < 60; i++) {
          await metrics.request('/learning/today', 'GET', null, () async => 42);
        }
      }
      expect(metrics.snapshot().length, 500);
      now = 5000000;
      expect(metrics.snapshot(), isEmpty);
    },
  );
}
