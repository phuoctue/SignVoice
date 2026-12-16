import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/offline_topic_screen.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_config.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/auth/auth_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';

import 'auth_fixtures.dart';

class _FakeLearningService extends LearningService {
  _FakeLearningService({required super.client, required super.offlineStore});

  final List<String> fetchedTopics = [];

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    fetchedTopics.add(id);
    return LearningPage(
      items: [
        {
          '_id': 'a' * 24,
          'word': 'Xin chào',
          'definition': 'Lời chào thân thiện khi gặp nhau.',
          'stage': 'LEARNING',
        },
        {
          '_id': 'b' * 24,
          'word': 'Cảm ơn',
          'definition': 'Lời bày tỏ lòng biết ơn.',
          'stage': 'LEARNING',
        },
      ],
      topic: {'_id': id, 'name': 'Giao tiếp cơ bản'},
      page: 1,
      pages: 1,
      total: 2,
      pageSize: 20,
      enrolled: true,
    );
  }

  @override
  Future<CameraPolicy> getCameraPolicy() async => CameraPolicy.fromJson({
    'enabled': false,
    'requiredForProgress': false,
    'thresholds': {'score': 0.5, 'quality': 0.8},
    'scorerVersion': 'v1',
    'bypassReasons': <String>[],
    'allowedTemplateStatuses': <String>['READY'],
  });
}

class _FakeAuthProvider extends AuthProvider {
  _FakeAuthProvider(UserModel? initial)
    : _user = initial,
      super(authService: AuthService());

  UserModel? _user;

  @override
  UserModel? get user => _user;

  @override
  bool get isAuthenticated => _user != null;

  void switchUser(UserModel? next) {
    _user = next;
    notifyListeners();
  }
}

void main() {
  late Directory root;
  late OfflineTopicStore store;
  late ApiClient api;
  late _FakeLearningService service;
  final aliceOwner = offlineOwner('alice');
  final bobOwner = offlineOwner('bob');

  setUp(() async {
    SharedPreferences.setMockInitialValues({'user_id': 'alice'});
    FlutterSecureStorage.setMockInitialValues({
      ApiConfig.accessTokenKey: 'synthetic',
      ApiConfig.refreshTokenKey: 'synthetic',
    });
    root = await Directory.systemTemp.createTemp('sv-w5-offline-');
    store = OfflineTopicStore(directory: root);
    api = ApiClient(
      tokenStorage: MemoryTokenStore()
        ..accessToken = 'synthetic'
        ..refreshToken = 'synthetic',
      client: MockClient((_) async => http.Response('{}', 200)),
    );
    service = _FakeLearningService(client: api, offlineStore: store);
    await store.initialize();
  });

  tearDown(() async {
    api.dispose();
    store.dispose();
    if (await root.exists()) {
      await root.delete(recursive: true);
    }
  });

  testWidgets(
    'download -> airplane mode -> reopen downloaded word lesson with honest scope note',
    (tester) async {
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient((_) async => http.Response.bytes([1, 2, 3], 200)),
      );
      await tester.runAsync(
        () => download.download(
          service,
          aliceOwner,
          'topic-greet',
          wifiOnly: false,
        ),
      );
      expect(download.error, isNull);
      expect(store.hasTopic(aliceOwner, 'topic-greet'), isTrue);

      // Simulate airplane mode.
      store.setOffline(true);

      final auth = _FakeAuthProvider(
        UserModel.fromJson({
          ...testUser().toJson(),
          '_id': 'alice',
          'id': 'alice',
        }),
      );

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: auth),
            Provider<LearningService>.value(value: service),
          ],
          child: MaterialApp(
            home: OfflineLibraryScreen(
              owner: aliceOwner,
              service: service,
              store: store,
              download: download,
            ),
          ),
        ),
      );
      await tester.runAsync(() => store.initialize());
      await tester.pumpAndSettle();

      // Honest scope note: never promises offline sentence or Today grading.
      expect(
        find.textContaining(
          'Ôn tập hôm nay (Today), luyện câu và chấm điểm chính thức cần có mạng',
        ),
        findsOneWidget,
      );
      expect(find.text('Ngoại tuyến · Dùng bản đã tải'), findsOneWidget);
      expect(find.text('Giao tiếp cơ bản'), findsOneWidget);

      // Reopen downloaded word lesson in airplane mode.
      final studyBtn = find.byKey(const ValueKey('offline-study-topic-greet'));
      await tester.scrollUntilVisible(studyBtn, 200);
      await tester.pumpAndSettle();
      await tester.tap(studyBtn);
      await tester.pump();
      for (var i = 0; i < 40 && find.text('Xin chào').evaluate().isEmpty; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 25)),
        );
        await tester.pump();
      }
      await tester.pumpAndSettle();

      expect(find.text('Xin chào'), findsOneWidget);
      expect(
        find.textContaining('Luyện câu và Ôn tập hôm nay (Today) chỉ thực hiện khi có mạng'),
        findsOneWidget,
      );
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'pending count and last sync timestamp update clearly after sync',
    (tester) async {
      await tester.runAsync(() async {
        await store.saveTopic(
          aliceOwner,
          'topic-greet',
          {'name': 'Giao tiếp cơ bản'},
          [
            {'_id': 'a' * 24, 'word': 'Xin chào', 'definition': 'Lời chào.'},
          ],
          [],
          policy: {
            'enabled': false,
            'requiredForProgress': false,
            'thresholds': {'score': 0.5, 'quality': 0.8},
            'scorerVersion': 'v1',
            'bypassReasons': <String>[],
          },
        );
        await store.enqueue(
          aliceOwner,
          'evt-1',
          '/learning/topics/topic-greet/practice-results',
          {'practiceId': 'evt-1', 'results': []},
        );
        await store.enqueue(
          aliceOwner,
          'evt-2',
          '/learning/topics/topic-greet/practice-results',
          {'practiceId': 'evt-2', 'results': []},
        );
      });

      final syncedPaths = <String>[];
      await tester.pumpWidget(
        MaterialApp(
          home: OfflineLibraryScreen(
            owner: aliceOwner,
            service: service,
            store: store,
            download: OfflineTopicDownload(store: store),
            syncSender: (path, _) async {
              syncedPaths.add(path);
            },
          ),
        ),
      );
      await tester.runAsync(() => store.initialize());
      await tester.pumpAndSettle();

      expect(find.text('2 kết quả chờ đồng bộ'), findsOneWidget);
      expect(
        find.text('Đồng bộ gần nhất: Chưa có lượt đồng bộ nào'),
        findsOneWidget,
      );

      final syncBtn = find.byKey(const ValueKey('offline-sync-btn'));
      await tester.scrollUntilVisible(syncBtn, 200);
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        await tester.tap(syncBtn);
        for (var i = 0; i < 60 && store.pending(aliceOwner).isNotEmpty; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 25));
        }
      });
      await tester.pumpAndSettle();

      expect(store.pending(aliceOwner), isEmpty);
      expect(syncedPaths, hasLength(2));
      await tester.scrollUntilVisible(
        find.byKey(const ValueKey('offline-pending-count')),
        -200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      expect(find.text('0 kết quả chờ đồng bộ'), findsOneWidget);
      expect(store.lastSyncedAt(aliceOwner), isNotNull);
      expect(
        find.text('Đồng bộ gần nhất: Chưa có lượt đồng bộ nào'),
        findsNothing,
      );
      expect(find.textContaining('Đồng bộ gần nhất: '), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'sync conflict provides open topic, reload topic, and confirmed discard',
    (tester) async {
      await tester.runAsync(() async {
        await store.saveTopic(
          aliceOwner,
          'topic-conflict',
          {'name': 'Gia đình'},
          [
            {'_id': 'c' * 24, 'word': 'Mẹ', 'definition': 'Người mẹ.'},
          ],
          [],
          policy: {
            'enabled': false,
            'requiredForProgress': false,
            'thresholds': {'score': 0.5, 'quality': 0.8},
            'scorerVersion': 'v1',
            'bypassReasons': <String>[],
          },
        );
        await store.enqueue(
          aliceOwner,
          'evt-conflict',
          '/learning/topics/topic-conflict/practice-results',
          {'practiceId': 'evt-conflict', 'results': []},
        );
        try {
          await store.sync(aliceOwner, (_, _) async {
            throw ApiException(message: 'version conflict', statusCode: 409);
          });
        } on ApiException {
          // Expected conflict marker.
        }
      });

      final openedTopicIds = <String>[];
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient((_) async => http.Response.bytes([1], 200)),
      );

      await tester.pumpWidget(
        MaterialApp(
          home: OfflineLibraryScreen(
            owner: aliceOwner,
            service: service,
            store: store,
            download: download,
            topicId: 'topic-conflict',
            wordCount: 2,
            onOpenTopic: (topicId) async {
              openedTopicIds.add(topicId);
            },
          ),
        ),
      );
      await tester.runAsync(() => store.initialize());
      await tester.pumpAndSettle();

      final conflictHeader = find.text('Xung đột đồng bộ · Gia đình');
      await tester.scrollUntilVisible(conflictHeader, 240);
      await tester.pumpAndSettle();
      expect(conflictHeader, findsOneWidget);
      expect(
        find.textContaining(
          'Nội dung hoặc chính sách chủ đề trên máy chủ đã thay đổi.',
        ),
        findsOneWidget,
      );

      // 1. Open exact topic.
      final openBtn = find.byKey(const ValueKey('conflict-open-evt-conflict'));
      await tester.scrollUntilVisible(openBtn, 200);
      await tester.pumpAndSettle();
      await tester.tap(openBtn);
      await tester.pumpAndSettle();
      expect(openedTopicIds, ['topic-conflict']);

      // 2. Reload topic download (turn off Wi-Fi-only switch in test environment).
      final wifiSwitch = find.byType(SwitchListTile);
      await tester.scrollUntilVisible(
        wifiSwitch,
        -240,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await tester.tap(wifiSwitch);
      await tester.pumpAndSettle();
      final reloadBtn = find.byKey(
        const ValueKey('conflict-reload-evt-conflict'),
      );
      await tester.scrollUntilVisible(reloadBtn, 240);
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        await tester.tap(reloadBtn);
        for (var i = 0; i < 50 && (download.busy || service.fetchedTopics.isEmpty); i++) {
          await Future<void>.delayed(const Duration(milliseconds: 25));
        }
      });
      await tester.pumpAndSettle();
      expect(service.fetchedTopics, contains('topic-conflict'));

      // 3. Discard requires confirmation: cancel keeps it, confirm removes it.
      final discardBtn = find.byKey(
        const ValueKey('conflict-discard-evt-conflict'),
      );
      await tester.scrollUntilVisible(discardBtn, 200);
      await tester.pumpAndSettle();
      await tester.tap(discardBtn);
      await tester.pumpAndSettle();
      expect(find.text('Bỏ kết quả đang xung đột?'), findsOneWidget);
      await tester.tap(find.text('Giữ lại'));
      await tester.pumpAndSettle();
      expect(store.conflictCount(aliceOwner), 1);

      await tester.tap(discardBtn);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Xác nhận bỏ'));
      await tester.pumpAndSettle();
      for (var i = 0; i < 30 && store.conflictCount(aliceOwner) > 0; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 25)),
        );
        await tester.pump();
      }
      await tester.pumpAndSettle();
      expect(
        store.conflictCount(aliceOwner),
        0,
        reason: 'pending=${store.pending(aliceOwner)}',
      );
      expect(find.text('Xung đột đồng bộ · Gia đình'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'account switch hides previous account topics, pending items, and lastSyncedAt',
    (tester) async {
      await tester.runAsync(() async {
        await store.saveTopic(
          aliceOwner,
          'secret-topic',
          {'name': 'Chủ đề riêng Alice'},
          [
            {'_id': 'a' * 24, 'word': 'Bí mật', 'definition': 'Dữ liệu Alice.'},
          ],
          [],
          policy: {
            'enabled': false,
            'requiredForProgress': false,
            'thresholds': {'score': 0.5, 'quality': 0.8},
            'scorerVersion': 'v1',
            'bypassReasons': <String>[],
          },
        );
        await store.enqueue(
          aliceOwner,
          'evt-a',
          '/learning/topics/secret-topic/practice-results',
          {'practiceId': 'evt-a', 'results': []},
        );
        await store.sync(aliceOwner, (_, _) async {});
        expect(store.lastSyncedAt(aliceOwner), isNotNull);

        // Switch active session to Bob and purge Alice.
        await store.purgeOwner(aliceOwner);
        SharedPreferences.setMockInitialValues({'user_id': 'bob'});
        await store.initialize();
      });

      expect(store.topics(bobOwner), isEmpty);
      expect(store.pending(bobOwner), isEmpty);
      expect(store.conflictCount(bobOwner), 0);
      expect(store.lastSyncedAt(bobOwner), isNull);

      final bobAuth = _FakeAuthProvider(
        UserModel.fromJson({
          ...testUser().toJson(),
          '_id': 'bob',
          'id': 'bob',
        }),
      );

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: bobAuth),
            Provider<LearningService>.value(value: service),
          ],
          child: MaterialApp(
            home: OfflineLibraryScreen(
              owner: bobOwner,
              service: service,
              store: store,
              download: OfflineTopicDownload(store: store),
            ),
          ),
        ),
      );
      await tester.runAsync(() => store.initialize());
      await tester.pumpAndSettle();

      expect(find.text('Chủ đề riêng Alice'), findsNothing);
      expect(find.text('0 kết quả chờ đồng bộ'), findsOneWidget);
      expect(
        find.text('Đồng bộ gần nhất: Chưa có lượt đồng bộ nào'),
        findsOneWidget,
      );

      // Switching AuthProvider while OfflineLibraryScreen is open closes the view.
      bobAuth.switchUser(null);
      await tester.pumpAndSettle();
      expect(find.textContaining('Phiên tài khoản đã thay đổi'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'discovery banner and topic chip show clear offline status and stay layout-safe at 375px + 200% dark mode',
    (tester) async {
      tester.view.physicalSize = const Size(375, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.runAsync(() async {
        await store.saveTopic(
          aliceOwner,
          'topic-greet',
          {'name': 'Giao tiếp cơ bản'},
          [
            {'_id': 'a' * 24, 'word': 'Xin chào', 'definition': 'Lời chào.'},
          ],
          [],
          policy: {
            'enabled': false,
            'requiredForProgress': false,
            'thresholds': {'score': 0.5, 'quality': 0.8},
            'scorerVersion': 'v1',
            'bypassReasons': <String>[],
          },
        );
        await store.enqueue(
          aliceOwner,
          'evt-c',
          '/learning/topics/topic-greet/camera-attempts',
          {'attemptId': 'evt-c', 'entryId': 'a' * 24},
        );
        try {
          await store.sync(aliceOwner, (_, _) async {
            throw ApiException(message: 'stale', statusCode: 409);
          });
        } on ApiException {
          // Conflict recorded.
        }
      });

      final aliceAuth = _FakeAuthProvider(
        UserModel.fromJson({
          ...testUser().toJson(),
          '_id': 'alice',
          'id': 'alice',
        }),
      );

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: aliceAuth),
            Provider<LearningService>.value(value: service),
          ],
          child: MaterialApp(
            theme: ThemeData.dark(useMaterial3: true),
            home: MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(2)),
              child: Scaffold(
                body: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    OfflineDiscoveryBanner(store: store),
                    TopicOfflineChip(
                      topicId: 'topic-greet',
                      wordCount: 10,
                      store: store,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const ValueKey('hub-offline-banner')), findsOneWidget);
      expect(find.text('Có 1 xung đột đồng bộ ngoại tuyến'), findsOneWidget);
      expect(find.text('Xử lý xung đột'), findsOneWidget);
      expect(find.text('Có xung đột đồng bộ · Mở xử lý'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    },
  );
}
