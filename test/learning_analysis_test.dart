import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/features/learning/learning_analysis_card.dart';

import 'auth_fixtures.dart';

LearningRecord analysisResult(String source) => {
  'source': source,
  'summary': {
    'total': 22,
    'learning': 19,
    'remembered': 1,
    'review': 2,
    'topicCount': 11,
    'rememberedPercent': 5,
  },
  'topics': [
    {
      'name': 'Chào hỏi',
      'total': 2,
      'remembered': 1,
      'learning': 0,
      'review': 1,
      'rememberedPercent': 50,
    },
  ],
  'analysis': 'Bạn cần củng cố các chủ đề có nhiều từ đang học.',
  'generatedAt': '2026-10-25T00:00:00.000Z',
};

void main() {
  testWidgets('analysis card wraps long topics at 360px and large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final result = analysisResult('rules');
    (result['topics'] as List)[0]['name'] =
        'Chủ đề giao tiếp, văn hóa và những tình huống sinh hoạt hằng ngày';
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MediaQuery(
            data: const MediaQueryData(
              size: Size(360, 800),
              textScaler: TextScaler.linear(1.8),
            ),
            child: SingleChildScrollView(
              child: LearningAnalysisCard(result: result),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('analysis polls short requests while a 45 second model runs', (
    tester,
  ) async {
    http.Request? sent;
    var ready = false;
    final pollPaths = <String>[];
    final transport = MockClient((request) async {
      if (request.method == 'POST') {
        sent = request;
        Timer(const Duration(seconds: 45), () => ready = true);
        return http.Response(
          '{"data":{"id":"slow-analysis","state":"pending"}}',
          202,
        );
      }
      pollPaths.add(request.url.path);
      return http.Response(
        jsonEncode({
          'success': true,
          'data': ready
              ? {
                  'id': 'slow-analysis',
                  'state': 'completed',
                  'result': analysisResult('lm-studio'),
                }
              : {'id': 'slow-analysis', 'state': 'pending'},
        }),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    });
    final client = ApiClient(
      client: transport,
      tokenStorage: MemoryTokenStore(),
    );
    LearningRecord? result;
    Object? error;
    final pending = LearningService(client: client)
        .analyzeProgress()
        .then<void>(
          (value) {
            result = value;
          },
          onError: (Object failure) {
            error = failure;
          },
        );
    await tester.pump();
    expect(sent?.url.path, endsWith('/learning/analysis'));
    expect(sent?.method, 'POST');
    await tester.pump(const Duration(seconds: 31));
    expect(error, isNull);
    await tester.pump(const Duration(seconds: 15));
    await tester.pump(const Duration(seconds: 3));
    await pending;
    expect(result?['source'], 'lm-studio');
    expect(pollPaths, isNotEmpty);
    expect(
      pollPaths,
      everyElement(endsWith('/learning/ai-jobs/slow-analysis')),
    );
    client.dispose();
  });
}
