import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/topic_hierarchy.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

class _SummaryLearningService extends DemoLearningService {
  final stages = <String>[];
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    stages.add(stage);
    return LearningPage(
      topic: {'_id': id, 'name': 'Chủ đề kiểm thử'},
      enrolled: true,
      items: [
        {
          '_id': 'word',
          'word': 'Xin chào',
          'stage': 'LEARNING',
          'displayStage': 'UNSEEN',
        },
      ],
      summary: {
        'total': 14,
        'learning': 12,
        'unseen': 11,
        'remembered': 1,
        'review': 1,
      },
      total: stage == 'UNSEEN' ? 11 : 14,
      pages: 2,
    );
  }
}

class _EmptyCategories extends AdminWorkspaceService {
  @override
  Future<List<AdminRecord>> activeCategories() async => [];
}

void main() {
  testWidgets(
    'Chưa học uses server total across pages and requests the server filter',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
      addTearDown(state.dispose);
      final service = _SummaryLearningService();
      await tester.pumpWidget(
        SignVoiceApp(
          auth: auth,
          state: state,
          learningService: service,
          adminService: _EmptyCategories(),
          initialScreen: '/learn/topic/650000000000000000000001',
        ),
      );
      await tester.pumpAndSettle();
      final learning = find.byKey(const ValueKey('topic-stage-LEARNING'));
      await tester.ensureVisible(learning);
      await tester.tap(learning);
      await tester.pumpAndSettle();
      final unseen = find.widgetWithText(ChoiceChip, 'Chưa học (11)');
      expect(unseen, findsOneWidget);
      await tester.ensureVisible(unseen);
      await tester.tap(unseen);
      await tester.pumpAndSettle();
      expect(service.stages.last, 'UNSEEN');
    },
  );
  test('summary fetch scopes a parent and reads every bounded page', () async {
    final requests = <Uri>[];
    final api = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient((request) async {
        requests.add(request.url);
        final page = int.parse(request.url.queryParameters['page']!);
        return http.Response(
          jsonEncode({
            'data': {
              'items': [
                {
                  'topic': {'_id': 'child-$page'},
                  'enrolled': false,
                  'summary': {'total': 12, 'unseen': 12},
                },
              ],
              'pagination': {'page': page, 'pages': 9},
            },
          }),
          200,
        );
      }),
    );
    addTearDown(api.dispose);
    final rows = await LearningService(client: api)
        .progressSummary(parentId: 'parent');
    expect(rows.length, 9);
    expect(requests.length, 9);
    expect(
      requests.every(
        (uri) =>
            uri.path.endsWith('/progress/summary') &&
            uri.queryParameters['parentId'] == 'parent',
      ),
      true,
    );
  });
  test('summary merges 200 children with server default 25 and additive cap metadata', () async {
    var calls = 0;
    final api = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient((request) async {
        calls++;
        final page = int.parse(request.url.queryParameters['page']!);
        return http.Response(jsonEncode({'data': {
          'items': List.generate(25, (i) => {
            'topic': {'_id': ((page - 1) * 25 + i + 1).toRadixString(16).padLeft(24, '0')},
            'enrolled': false, 'summary': {'total': 100, 'unseen': 100},
          }),
          'pagination': {'page': page, 'pageSize': 25, 'maxPageSize': 50, 'total': 200, 'pages': 8},
        }}), 200);
      }),
    );
    addTearDown(api.dispose);
    expect((await LearningService(client: api).progressSummary(parentId: 'parent')).length, 200);
    expect(calls, 8);
  });
  test('old backend fallback reads more than eight pages; forbidden is not retried', () async {
    var calls = 0;
    final api = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient((request) async {
        calls++;
        if (request.url.path.endsWith('/summary')) {
          return http.Response('{"error":{"code":"NOT_FOUND"}}', 404);
        }
        final page = int.parse(request.url.queryParameters['page']!);
        return http.Response(
          jsonEncode({
            'data': {
              'items': [
                {'_id': '$page'},
              ],
              'pagination': {'page': page, 'pages': 9},
            },
          }),
          200,
        );
      }),
    );
    addTearDown(api.dispose);
    expect((await LearningService(client: api).progressSummary()).length, 9);
    expect(calls, 10);
    var deniedCalls = 0;
    final denied = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient((_) async {
        deniedCalls++;
        return http.Response('{"error":{"code":"GUEST_TRIAL_EXPIRED"}}', 403);
      }),
    );
    addTearDown(denied.dispose);
    await expectLater(
      LearningService(client: denied).progressSummary(),
      throwsA(
        isA<ApiException>().having((error) => error.statusCode, 'status', 403),
      ),
    );
    expect(deniedCalls, 1);
  });
  test('server display stage overrides stale local seen IDs', () {
    expect(
      deriveWordDisplayStage(
        {'_id': 'word', 'stage': 'LEARNING', 'displayStage': 'UNSEEN'},
        {'word'},
      ),
      WordDisplayStage.unseen,
    );
    expect(
      deriveWordDisplayStage({
        '_id': 'word',
        'stage': 'LEARNING',
        'displayStage': 'LEARNING',
      }, {}),
      WordDisplayStage.learning,
    );
    expect(
      deriveWordDisplayStage({'_id': 'word', 'stage': 'LEARNING'}, {'word'}),
      WordDisplayStage.learning,
    );
  });
  test('unenrolled summary rows do not enroll topics in the category tree', () {
    final progress = decodeTopicProgressMap([
      {
        'topic': {'_id': 'child'},
        'enrolled': false,
        'completed': false,
        'summary': {'total': 12, 'unseen': 12, 'learning': 0},
      },
    ]);
    expect(progress['child']!.unseen, 12);
    expect(progress['child']!.enrolled, false);
    final groups = buildCategoryTree([
      const CategoryTreeNode(id: 'child', name: 'Chủ đề', wordCount: 12),
    ], progress: progress);
    expect(groups.single.enrolledCount, 0);
    expect(groups.single.items.single.enrolled, false);
  });
}
