import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/screens/admin/admin_learning_screen.dart';
import 'package:sign_voice/screens/admin/admin_dashboard_screen.dart';
import 'package:sign_voice/services/admin/admin_learning_service.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_client.dart';

import 'auth_fixtures.dart';

Future<void> pumpLearning(
  WidgetTester tester, {
  List<String> permissions = const ['staff:access', 'learning:read'],
  AdminLearningService? service,
  bool settle = true,
}) async {
  tester.view.physicalSize = const Size(360, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final auth = AuthProvider(
    authService: FakeAuthService(
      restoredUser: testUser(role: UserRole.staff)
          .copyWith(customRoleId: 'learning-editor', permissions: permissions),
    ),
  );
  await auth.initialize();
  addTearDown(auth.dispose);
  await tester.pumpWidget(
    ChangeNotifierProvider.value(
      value: auth,
      child: MaterialApp(
        theme: ThemeData.dark(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: const TextScaler.linear(1.5)),
          child: child!,
        ),
        home: AdminLearningScreen(
          service: service ?? FixtureAdminLearningService(),
        ),
      ),
    ),
  );
  if (settle) await tester.pumpAndSettle();
}

void main() {
  testWidgets('masked learner email is revealed only by an explicit action', (
    tester,
  ) async {
    final service = RevealLearningService();
    await pumpLearning(tester, service: service);
    await tester.tap(find.text('Học viên').first);
    await tester.pumpAndSettle();
    expect(find.text('a***@example.test'), findsOneWidget);
    expect(find.text('alice@example.test'), findsNothing);
    await tester.ensureVisible(find.text('Tiến độ Alice'));
    await tester.tap(find.text('Tiến độ Alice'));
    await tester.pumpAndSettle();
    expect(service.reveals, 0);
    await tester.tap(find.text('Xem email (có ghi nhật ký)'));
    await tester.pumpAndSettle();
    expect(service.reveals, 1);
    expect(find.text('alice@example.test'), findsOneWidget);
    await tester.tap(find.byTooltip('Đóng tiến độ'));
    await tester.pumpAndSettle();
    expect(find.text('alice@example.test'), findsNothing);
  });
  test(
    'default STAFF is read-only and a learning-only role can enter management',
    () {
      final staff = testUser(role: UserRole.staff);
      expect(staff.hasPermission('learning:read'), isTrue);
      expect(staff.hasPermission('learning:write'), isFalse);
      expect(
        testUser()
            .copyWith(customRoleId: 'learning', permissions: ['learning:read'])
            .isStaff,
        isTrue,
      );
    },
  );

  testWidgets('dashboard menu follows learning read permission', (
    tester,
  ) async {
    await pumpDashboard(tester, ['staff:access', 'learning:read']);
    await tester.scrollUntilVisible(
      find.widgetWithText(ListTile, 'Học tập'),
      180,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.widgetWithText(ListTile, 'Học tập'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await pumpDashboard(tester, ['staff:access']);
    expect(find.widgetWithText(ListTile, 'Học tập'), findsNothing);
  });

  testWidgets('STAFF sees topics read-only at 360dp and large text', (
    tester,
  ) async {
    await pumpLearning(tester);
    expect(
      find.text('Chỉ xem · Bạn chưa có quyền chỉnh sửa học tập.'),
      findsOneWidget,
    );
    await tester.tap(find.text('Chủ đề'));
    await tester.pumpAndSettle();
    expect(find.text('Chào hỏi'), findsOneWidget);
    expect(find.byType(Switch), findsNothing);
    expect(find.byTooltip('Sửa Chào hỏi'), findsNothing);
    expect(tester.takeException(), isNull);
    final semantics = tester.ensureSemantics();
    expect(tester, meetsGuideline(androidTapTargetGuideline));
    expect(tester, meetsGuideline(labeledTapTargetGuideline));
    semantics.dispose();
  });

  testWidgets('write permission exposes edit and visibility controls', (
    tester,
  ) async {
    await pumpLearning(
      tester,
      permissions: ['staff:access', 'learning:read', 'learning:write'],
    );
    await tester.tap(find.text('Chủ đề'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Sửa Chào hỏi'), findsOneWidget);
    expect(find.byType(Switch), findsWidgets);
    await tester.tap(find.byTooltip('Sửa Chào hỏi'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Tên chủ đề'),
      'Lời chào',
    );
    await tester.ensureVisible(find.text('Lưu thay đổi'));
    await tester.tap(find.text('Lưu thay đổi'));
    await tester.pumpAndSettle();
    expect(find.text('Lời chào'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('no learning read permission denies screen without fetching', (
    tester,
  ) async {
    final service = CountingLearningService();
    await pumpLearning(tester, permissions: ['staff:access'], service: service);
    expect(
      find.text('Bạn chưa có quyền xem quản trị học tập.'),
      findsOneWidget,
    );
    expect(service.calls, 0);
  });

  testWidgets('friendly error can retry overview', (tester) async {
    final service = CountingLearningService()..fail = true;
    await pumpLearning(tester, service: service);
    expect(find.text('Thử lại'), findsOneWidget);
    service.fail = false;
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(find.text('Chủ đề được học nhiều'), findsOneWidget);
    expect(service.calls, 2);
    expect(tester.takeException(), isNull);
  });

  testWidgets('loading state has an accessible label', (tester) async {
    final service = PendingLearningService();
    await pumpLearning(tester, service: service, settle: false);
    await tester.pump();
    expect(find.bySemanticsLabel('Đang tải dữ liệu học tập'), findsOneWidget);
    service.pending.complete(await FixtureAdminLearningService().overview());
    await tester.pumpAndSettle();
  });

  testWidgets(
    'topic search and pagination preserve empty and error distinction',
    (tester) async {
      final service = ListFailureService();
      await pumpLearning(tester, service: service);
      await tester.tap(find.text('Chủ đề'));
      await tester.pumpAndSettle();
      expect(find.text('Thử lại'), findsOneWidget);
      service.fail = false;
      await tester.tap(find.text('Thử lại'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Trang sau'),
        500,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Trang sau'));
      await tester.pumpAndSettle();
      await tester.drag(find.byType(CustomScrollView), const Offset(0, 600));
      await tester.pumpAndSettle();
      expect(find.text('Chủ đề 11'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'không tồn tại');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(
        find.text('Chưa có kết quả phù hợp. Hãy thử từ khóa khác.'),
        findsOneWidget,
      );
      expect(find.text('Thử lại'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'learner detail shows per-topic progress and can close at large scale',
    (tester) async {
      await pumpLearning(tester);
      await tester.tap(find.text('Học viên').first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Tiến độ Nguyễn An'));
      await tester.tap(find.text('Tiến độ Nguyễn An'));
      await tester.pumpAndSettle();
      expect(find.text('13/20 từ đã nhớ'), findsNWidgets(3));
      expect(find.text('Hoàn thành 65%'), findsNWidgets(3));
      await tester.tap(find.byTooltip('Đóng tiến độ'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'write failures retain visibility and reorder swaps neighboring topics',
    (tester) async {
      final service = WriteFailureService();
      await pumpLearning(
        tester,
        service: service,
        permissions: ['learning:read', 'learning:write'],
      );
      await tester.tap(find.text('Chủ đề'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(Switch).first);
      await tester.tap(find.byType(Switch).first);
      await tester.pumpAndSettle();
      expect(tester.widget<Switch>(find.byType(Switch).first).value, isTrue);
      service.fail = false;
      await tester.ensureVisible(find.text('Xuống').first);
      await tester.tap(find.text('Xuống').first);
      await tester.pumpAndSettle();
      final result = await service.topics();
      expect(result.items.take(2).map((t) => t.title), [
        'Gia đình',
        'Chào hỏi',
      ]);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('failed second reorder write restores the first topic order', (
    tester,
  ) async {
    final service = SecondWriteFailureService();
    await pumpLearning(
      tester,
      service: service,
      permissions: ['learning:read', 'learning:write'],
    );
    await tester.tap(find.text('Chủ đề'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Xuống').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xuống').first);
    await tester.pumpAndSettle();
    final result = await service.topics();
    expect(result.items.take(2).map((t) => t.title), ['Chào hỏi', 'Gia đình']);
    expect(result.items.take(2).map((t) => t.order), [0, 10]);
    expect(service.calls, 3);
    expect(
      find.text('Chưa đổi được thứ tự. Vui lòng thử lại.'),
      findsOneWidget,
    );
  });

  testWidgets('open learner sheet hides personal data after logout', (
    tester,
  ) async {
    await pumpLearning(tester);
    await tester.tap(find.text('Học viên').first);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Tiến độ Nguyễn An'));
    await tester.tap(find.text('Tiến độ Nguyễn An'));
    await tester.pumpAndSettle();
    final auth = tester
        .element(find.byType(AdminLearningScreen))
        .read<AuthProvider>();
    await auth.logout();
    await tester.pumpAndSettle();
    expect(find.text('Nguyễn An'), findsNothing);
    expect(
      find.text('Bạn chưa có quyền xem tiến độ học viên.'),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });

  test(
    'real service uses Q2 envelope, query fields, PATCH and learner detail',
    () async {
      final requests = <http.Request>[];
      const topic = {
        'id': 'a',
        'title': 'Chào hỏi',
        'description': '',
        'wordCount': 2,
        'learners': 1,
        'completionRate': .5,
        'status': 'PUBLISHED',
        'order': 1,
      };
      const learner = {
        'userId': 'b',
        'displayName': 'An',
        'email': null,
        'wordsRemembered': 1,
        'streak': 2,
        'lastActiveAt': null,
        'topicsCompleted': 0,
      };
      final service = ApiAdminLearningService(
        apiClient: ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient((r) async {
            requests.add(r);
            final path = r.url.path;
            final Object data = path.endsWith('/reveal-email')
                ? {'email': 'alice@example.test'}
                : path.endsWith('/overview')
                ? {
                    'learners': 1,
                    'activeLast7Days': 1,
                    'wordsRemembered': 1,
                    'cameraPassRate': .5,
                    'topTopics': [],
                  }
                : path.endsWith('/topics/a')
                ? topic
                : path.endsWith('/topics')
                ? {
                    'items': [topic],
                    'total': 11,
                  }
                : path.endsWith('/learners')
                ? {
                    'items': [learner],
                    'total': 1,
                  }
                : {
                    'learner': learner,
                    'topics': [
                      {
                        'topicId': 'a',
                        'title': 'Chào hỏi',
                        'wordCount': 2,
                        'remembered': 1,
                        'progress': .5,
                        'status': 'HIDDEN',
                      },
                    ],
                  };
            return http.Response(
              jsonEncode({'success': true, 'data': data}),
              200,
              headers: {'content-type': 'application/json'},
            );
          }),
        ),
      );
      expect((await service.overview()).cameraPassRate, .5);
      expect(
        (await service.topics(page: 2, search: 'Chào', status: 'HIDDEN')).total,
        11,
      );
      expect(requests.last.url.path, '/api/v1/admin/learning/topics');
      expect(requests.last.url.queryParameters, {
        'page': '2',
        'limit': '10',
        'search': 'Chào',
        'status': 'HIDDEN',
      });
      await service.updateTopic(
        'a',
        title: 'Gia đình',
        description: '',
        status: 'HIDDEN',
        order: 0,
      );
      expect(requests.last.method, 'PATCH');
      expect(jsonDecode(requests.last.body), {
        'title': 'Gia đình',
        'description': '',
        'status': 'HIDDEN',
        'order': 0,
      });
      expect((await service.learners(search: 'An')).items.single.email, isNull);
      expect((await service.learner('b')).topics.single.progress, .5);
      expect(await service.revealLearnerEmail('b'), 'alice@example.test');
      expect(requests.last.method, 'POST');
      expect(
        requests.last.url.path,
        '/api/v1/admin/learning/learners/b/reveal-email',
      );
      expect(createAdminLearningService(), isA<ApiAdminLearningService>());
    },
  );
}

Future<void> pumpDashboard(
  WidgetTester tester,
  List<String> permissions,
) async {
  final auth = AuthProvider(
    authService: FakeAuthService(
      restoredUser: testUser(role: UserRole.staff)
          .copyWith(customRoleId: 'learning-role', permissions: permissions),
    ),
  );
  await auth.initialize();
  addTearDown(auth.dispose);
  await tester.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: auth),
        Provider<AdminWorkspaceService>(
          create: (_) => LearningDashboardService(),
        ),
      ],
      child: const MaterialApp(home: AdminDashboardScreen()),
    ),
  );
  await tester.pumpAndSettle();
}

class LearningDashboardService extends AdminWorkspaceService {
  @override
  Future<AdminRecord> stats({bool staff = false}) async => {};
}

class PendingLearningService extends FixtureAdminLearningService {
  final pending = Completer<AdminLearningOverview>();
  @override
  Future<AdminLearningOverview> overview() => pending.future;
}

class RevealLearningService extends FixtureAdminLearningService {
  int reveals = 0;
  static const row = AdminLearningLearner(
    userId: 'alice',
    displayName: 'Alice',
    email: 'a***@example.test',
    emailMasked: true,
    wordsRemembered: 0,
    streak: 0,
    topicsCompleted: 0,
  );
  @override
  Future<AdminLearningPage<AdminLearningLearner>> learners({
    int page = 1,
    String search = '',
  }) async => AdminLearningPage([row], 1);
  @override
  Future<AdminLearningDetail> learner(String userId) async =>
      AdminLearningDetail(row, []);
  @override
  Future<String?> revealLearnerEmail(String userId) async {
    reveals++;
    return 'alice@example.test';
  }
}

class SecondWriteFailureService extends FixtureAdminLearningService {
  int calls = 0;
  @override
  Future<AdminLearningTopic> updateTopic(
    String id, {
    String? title,
    String? description,
    String? status,
    int? order,
  }) {
    if (++calls == 2) return Future.error(StateError('offline'));
    return super.updateTopic(
      id,
      title: title,
      description: description,
      status: status,
      order: order,
    );
  }
}

class ListFailureService extends FixtureAdminLearningService {
  bool fail = true;
  @override
  Future<AdminLearningPage<AdminLearningTopic>> topics({
    int page = 1,
    String search = '',
    String? status,
  }) {
    if (fail) return Future.error(StateError('offline'));
    return super.topics(page: page, search: search, status: status);
  }
}

class WriteFailureService extends FixtureAdminLearningService {
  bool fail = true;
  @override
  Future<AdminLearningTopic> updateTopic(
    String id, {
    String? title,
    String? description,
    String? status,
    int? order,
  }) {
    if (fail) return Future.error(StateError('offline'));
    return super.updateTopic(
      id,
      title: title,
      description: description,
      status: status,
      order: order,
    );
  }
}

class CountingLearningService extends FixtureAdminLearningService {
  int calls = 0;
  bool fail = false;
  @override
  Future<AdminLearningOverview> overview() async {
    calls++;
    if (fail) throw StateError('offline');
    return super.overview();
  }
}
