import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/features/learning/camera_practice/scoring_report_button.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/api/api_client.dart';

import '../auth_fixtures.dart';

void main() {
  testWidgets(
    'reports any verdict with metadata only and confirms without blocking',
    (tester) async {
      for (final verdict in ['PASS', 'FAIL', 'BYPASS']) {
        final bodies = <Map<String, dynamic>>[];
        final client = ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient((request) async {
            expect(request.url.path, endsWith('/scoring-reports'));
            bodies.add(Map<String, dynamic>.from(jsonDecode(request.body)));
            return http.Response(
              jsonEncode({
                'data': {'received': true, 'duplicate': false},
              }),
              201,
            );
          }),
        );
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: ScoringReportButton(
                key: ValueKey(verdict),
                service: LearningService(client: client),
                template: SignTemplateRef(
                  status: 'READY',
                  url: '/sign-media/tpl/${'a' * 64}.json',
                  version: '1',
                  hash: 'c' * 64,
                ),
                attempt: {
                  'entryId': 'b' * 24,
                  'attemptId': 'attempt',
                  'outcome': verdict,
                  'score': .5,
                  'quality': .8,
                  'reasons': ['LOW_FPS'],
                  'templateVersion': '1',
                  'landmarks': [1, 2],
                },
              ),
            ),
          ),
        );
        await tester.tap(find.text('Báo chấm sai'));
        await tester.pumpAndSettle();
        expect(bodies.single['verdict'], verdict);
        expect(bodies.single['client'], 'app');
        expect(bodies.single['templateHash'], 'c' * 64);
        expect(bodies.single['templateId'], 'a' * 64);
        expect(bodies.single.containsKey('landmarks'), false);
        expect(bodies.single.keys.toSet(), {
          'entryId',
          'templateHash',
          'templateId',
          'templateVersion',
          'verdict',
          'score',
          'quality',
          'reasons',
          'client',
          'appVersion',
        });
        expect(find.text('Đã báo chấm sai'), findsOneWidget);
        expect(find.text('Đã nhận báo cáo. Cảm ơn bạn!'), findsOneWidget);
      }
    },
  );
}
