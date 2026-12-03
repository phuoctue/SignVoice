import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';
import 'package:sign_voice/features/learning/offline_topic_screen.dart';

class PausedRotationStorage extends SecureTokenStorage {
  Completer<void>? written;
  final release = Completer<void>.sync();

  @override
  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
    bool rotatingSession = false,
  }) async {
    await super.saveTokens(
      accessToken: accessToken,
      refreshToken: refreshToken,
      rotatingSession: rotatingSession,
    );
    if (written != null) {
      written!.complete();
      await release.future;
    }
  }
}

class PausedOwnerCheckStorage extends SecureTokenStorage {
  bool paused = false;
  final entered = Completer<void>();
  final release = Completer<void>();

  @override
  Future<String?> getRefreshToken() async {
    if (paused) {
      entered.complete();
      await release.future;
      paused = false;
    }
    return super.getRefreshToken();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets(
    'valid token refresh retains downloaded topics on the open offline library',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      late Directory root;
      late OfflineTopicStore store;
      late ApiClient api;
      late LearningService service;
      final tokens = PausedRotationStorage();
      await tester.runAsync(() async {
        root = await Directory.systemTemp.createTemp('v79-refresh-ui-');
        await tokens.saveTokens(accessToken: 'old', refreshToken: 'old-r');
        await tokens.saveUserInfo(userId: 'alice', role: 'USER');
        api = ApiClient(
          tokenStorage: tokens,
          client: MockClient(
            (_) async => http.Response(
              jsonEncode({
                'success': true,
                'data': {'accessToken': 'new', 'refreshToken': 'new-r'},
              }),
              200,
            ),
          ),
        );
        store = OfflineTopicStore(directory: root);
        service = LearningService(client: api, offlineStore: store);
        await store.saveTopic(
          offlineOwner('alice'),
          'private',
          {'name': 'Alice downloaded topic'},
          [],
          [],
        );
      });
      Widget screen(Brightness brightness) => MaterialApp(
        theme: ThemeData(brightness: brightness),
        home: OfflineLibraryScreen(
          owner: offlineOwner('alice'),
          service: service,
          store: store,
          download: OfflineTopicDownload(store: store),
        ),
      );
      addTearDown(() async {
        api.dispose();
        await root.delete(recursive: true);
      });
      await tester.pumpWidget(screen(Brightness.light));
      await tester.runAsync(() async {
        await store.initialize();
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pumpAndSettle();
      expect(find.text('Alice downloaded topic'), findsOneWidget);
      final mountedState = tester.state(find.byType(OfflineLibraryScreen));
      tokens.written = Completer<void>.sync();
      late Future<void> refreshing;
      await tester.runAsync(() async {
        refreshing = api.refreshToken();
        await tokens.written!.future;
      });
      await tester.pumpWidget(screen(Brightness.dark));
      expect(
        find.text('Alice downloaded topic'),
        findsOneWidget,
        reason: 'Rotation must stay readable while token storage is in flight',
      );
      tokens.release.complete();
      await tester.runAsync(() => refreshing);
      await tester.pumpWidget(screen(Brightness.light));
      await tester.pumpAndSettle();
      expect(
        tester.state(find.byType(OfflineLibraryScreen)),
        same(mountedState),
      );
      final afterRefresh = find
          .text('Alice downloaded topic')
          .evaluate()
          .length;
      final storedTopics =
          (jsonDecode(
                (await tester.runAsync(
                  () => File('${root.path}/index.json').readAsString(),
                ))!,
              ) as Map)['topics']
              as Map;
      debugPrint(
        'V79 refresh: visible=$afterRefresh persisted=${storedTopics.length} authorized=${store.topics(offlineOwner('alice')).length}',
      );
      await tester.tap(find.byIcon(Icons.sync));
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pumpAndSettle();
      expect(
        find.text('Alice downloaded topic'),
        findsOneWidget,
        reason: 'Manual sync should restore same-account authorization',
      );
      await tester.pumpWidget(const SizedBox.shrink());
      expect(
        afterRefresh,
        1,
        reason: 'Valid same-account token rotation must not hide downloaded lessons on the mounted library',
      );
    },
  );
  for (final scenario in [
    'success',
    'same-user',
    'storage-timeout',
    'failure',
    'network',
    'logout',
    'different-user',
    'clear',
    'direct-token-removal',
  ]) {
    test('refresh $scenario keeps only the authenticated owner readable', () async {
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      final root = await Directory.systemTemp.createTemp('v81-refresh-');
      final tokens = scenario == 'storage-timeout'
          ? PausedRotationStorage()
          : SecureTokenStorage();
      final succeeds = scenario == 'success' || scenario == 'same-user';
      await tokens.saveTokens(accessToken: 'old', refreshToken: 'old-r');
      await tokens.saveUserInfo(userId: 'alice', role: 'USER');
      final entered = Completer<void>();
      final reply = Completer<http.Response>();
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((request) async {
          if (request.url.path.endsWith('/refresh')) {
            if (scenario == 'network' && entered.isCompleted) {
              return http.Response(
                '{"success":true,"data":{"accessToken":"retry","refreshToken":"retry-r"}}',
                200,
              );
            }
            entered.complete();
            return reply.future;
          }
          return http.Response('{"success":true}', 200);
        }),
      );
      final store = OfflineTopicStore(directory: root);
      LearningService(client: api, offlineStore: store);
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'private', {'name': 'Alice'}, [], []);
      await store.enqueue(owner, 'practice', '/practice', {});
      addTearDown(() async {
        api.dispose();
        store.dispose();
        await root.delete(recursive: true);
      });
      if (tokens is PausedRotationStorage) {
        tokens.written = Completer<void>.sync();
      }
      final refreshing = api.refreshToken();
      final result = expectLater(
        refreshing,
        succeeds || scenario == 'logout'
            ? completes
            : throwsA(isA<ApiException>()),
      );
      await entered.future;
      expect(store.topics(owner), hasLength(1));
      Future<void>? logout;
      if (scenario == 'logout') logout = api.logout();
      if (scenario == 'clear') await api.clearSession();
      if (scenario == 'direct-token-removal') await tokens.clearTokens();
      if (logout != null ||
          scenario == 'clear' ||
          scenario == 'direct-token-removal') {
        expect(store.topics(owner), isEmpty);
      }
      final access = scenario == 'different-user' || scenario == 'same-user'
          ? 'header.${base64Url.encode(utf8.encode(jsonEncode({'userId': scenario == 'same-user' ? 'alice' : 'bob'}))).replaceAll('=', '')}.signature'
          : 'new';
      if (scenario == 'network') {
        reply.completeError(http.ClientException('offline'));
      } else {
        reply.complete(
          http.Response(
            jsonEncode({
              'success': true,
              'data': {'accessToken': access, 'refreshToken': 'new-r'},
            }),
            scenario == 'failure' ? 401 : 200,
          ),
        );
      }
      if (tokens is PausedRotationStorage) {
        await tokens.written!.future;
        await Future<void>.delayed(const Duration(seconds: 31));
        expect(
          store.topics(owner),
          isEmpty,
          reason: 'The lease must expire even after the HTTP request finished',
        );
        tokens.release.complete();
      }
      await result;
      await logout;
      expect(store.topics(owner), succeeds ? hasLength(1) : isEmpty);
      expect(store.pending(owner), succeeds ? hasLength(1) : isEmpty);
      if (scenario == 'network') {
        await api.refreshToken();
        expect(await tokens.getAccessToken(), 'retry');
        expect(
          store.topics(owner),
          isEmpty,
          reason: 'A retry must not revive the failed offline lease',
        );
      }
      if (['failure', 'logout', 'different-user', 'clear'].contains(scenario)) {
        final manifest = jsonDecode(
          await File('${root.path}/index.json').readAsString(),
        );
        expect(manifest['topics'], isEmpty);
        expect(manifest['queue'], isEmpty);
        expect(await tokens.getAccessToken(), isNull);
      }
    }, timeout: const Timeout(Duration(seconds: 60)));
  }

  test(
    'refresh lease expires during its initial secure-storage owner check',
    () async {
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      final root = await Directory.systemTemp.createTemp('v81-owner-check-');
      final tokens = PausedOwnerCheckStorage();
      await tokens.saveTokens(accessToken: 'old', refreshToken: 'old-r');
      await tokens.saveUserInfo(userId: 'alice', role: 'USER');
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient(
          (_) async => http.Response(
            '{"success":true,"data":{"accessToken":"new","refreshToken":"new-r"}}',
            200,
          ),
        ),
      );
      final store = OfflineTopicStore(directory: root);
      LearningService(client: api, offlineStore: store);
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'private', {'name': 'Alice'}, [], []);
      addTearDown(() async {
        api.dispose();
        store.dispose();
        await root.delete(recursive: true);
      });
      tokens.paused = true;
      final refreshing = api.refreshToken();
      final result = expectLater(refreshing, throwsA(isA<ApiException>()));
      await tokens.entered.future;
      await Future<void>.delayed(const Duration(seconds: 31));
      final visibleAfterDeadline = store.topics(owner).length;
      tokens.release.complete();
      await result;
      expect(
        visibleAfterDeadline,
        0,
        reason: 'Native storage must not extend the refresh lease',
      );
      expect(store.topics(owner), isEmpty);
    },
    timeout: const Timeout(Duration(seconds: 60)),
  );
  testWidgets('refresh lease expires while the network is stalled', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    late Directory root;
    late ApiClient api;
    late OfflineTopicStore store;
    final entered = Completer<void>();
    final reply = Completer<http.Response>();
    await tester.runAsync(() async {
      root = await Directory.systemTemp.createTemp('v81-deadline-');
      final tokens = SecureTokenStorage();
      await tokens.saveTokens(accessToken: 'old', refreshToken: 'old-r');
      await tokens.saveUserInfo(userId: 'alice', role: 'USER');
      api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((_) {
          entered.complete();
          return reply.future;
        }),
      );
      store = OfflineTopicStore(directory: root);
      LearningService(client: api, offlineStore: store);
      await store.saveTopic(
        offlineOwner('alice'),
        'private',
        {'name': 'Alice'},
        [],
        [],
      );
    });
    final refreshing = api.refreshToken();
    var completed = false;
    final result = expectLater(
      refreshing,
      throwsA(isA<ApiException>()),
    ).then((_) => completed = true);
    for (var attempt = 0; attempt < 20 && !entered.isCompleted; attempt++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 1)),
      );
      await tester.pump();
    }
    expect(entered.isCompleted, isTrue);
    expect(store.topics(offlineOwner('alice')), hasLength(1));
    await tester.pump(const Duration(seconds: 31));
    expect(store.topics(offlineOwner('alice')), isEmpty);
    reply.complete(
      http.Response(
        '{"success":true,"data":{"accessToken":"new","refreshToken":"new-r"}}',
        200,
      ),
    );
    // Expiry now awaits native purge I/O as well as the fake-zone timeout.
    for (var attempt = 0; attempt < 100 && !completed; attempt++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 10)),
      );
      await tester.pump();
    }
    expect(completed, isTrue);
    await result;
    expect(store.topics(offlineOwner('alice')), isEmpty);
    api.dispose();
    store.dispose();
    await tester.runAsync(() => root.delete(recursive: true));
  });
}
