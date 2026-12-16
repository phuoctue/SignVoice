import 'package:sign_voice/services/api/api_config.dart';

import 'dart:io';
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/auth/auth_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';

import 'auth_fixtures.dart';
import 'v68c_offline_test.dart' as fixtures;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() {
    SharedPreferences.setMockInitialValues({'user_id': 'owner'});
    FlutterSecureStorage.setMockInitialValues({
      ApiConfig.accessTokenKey: 'synthetic',
      ApiConfig.refreshTokenKey: 'synthetic',
    });
  });
  test(
    'interrupted template update preserves prior downloaded revision',
    () async {
      final root = await Directory.systemTemp.createTemp('v74-interrupted-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      final source = RevisionFixture();
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient((request) async {
          if (source.revision == 2 && request.url.path.endsWith('.jpg')) {
            return http.Response('unavailable', 500);
          }
          return request.url.path.endsWith('.json')
              ? http.Response('{"generation":${source.revision}}', 200)
              : http.Response.bytes([1], 200);
        }),
      );
      await download.download(
        source,
        offlineOwner('owner'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNull);
      final url = offlineAssetUrl('/sign-media/tpl/${'c' * 64}.json');
      expect(
        await store.readAsset(url, revision: jsonEncode(['v1', null])),
        isNotNull,
      );
      source.revision = 2;
      await download.download(
        source,
        offlineOwner('owner'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNotNull);
      expect(
        store.topics(offlineOwner('owner')).single['metadata']['revision'],
        1,
      );
      expect(
        await store.readAsset(url, revision: jsonEncode(['v2', null])),
        isNull,
      );
      expect(
        await store.readAsset(url, revision: jsonEncode(['v1', null])),
        isNotNull,
        reason: 'Unpublished update replaced the template required by the still-published revision',
      );
    },
  );
  test(
    'failed logout purge is retried before reactivating the same owner',
    () async {
      SharedPreferences.setMockInitialValues({'user_id': 'alice'});
      final root = await Directory.systemTemp.createTemp('v74-purge-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'private', {'secret': 'private'}, [], []);
      await store.enqueue(owner, 'result', '/practice', {});
      FlutterSecureStorage.setMockInitialValues({});
      final tokens = SecureTokenStorage();
      await tokens.saveTokens(
        accessToken: 'old-access',
        refreshToken: 'old-refresh',
      );
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'user': {...testUser().toJson(), '_id': 'alice', 'id': 'alice'},
                'tokens': {'accessToken': 'a', 'refreshToken': 'r'},
              },
            }),
            200,
          ),
        ),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: store);
      final fault = Directory('${root.path}/index.next');
      await fault.create();
      await expectLater(
        api.clearSession(),
        throwsA(isA<FileSystemException>()),
      );
      expect(await tokens.getAccessToken(), isNull);
      expect(await tokens.getUserId(), 'alice');
      final restarted = OfflineTopicStore(directory: root);
      try {
        await restarted.initialize();
      } on FileSystemException {
        /* still unwritable */
      }
      expect(
        restarted.topics(owner),
        isEmpty,
        reason: 'Crash recovery exposed a pending purge',
      );
      expect(restarted.pending(owner), isEmpty);
      await fault.delete();
      await AuthService(
        apiClient: api,
        tokenStorage: tokens,
      ).login(email: 'alice@example.test', password: 'synthetic');
      expect(await tokens.getUserId(), 'alice');
      final disk = OfflineTopicStore(directory: root);
      await disk.initialize();

      expect(
        store.topics(owner),
        isEmpty,
        reason: 'Successful login reactivated private data after a failed logout purge',
      );
      expect(store.pending(owner), isEmpty);
      final reopened = OfflineTopicStore(directory: root);
      await reopened.initialize();
      expect(reopened.topics(owner), isEmpty);
      expect(reopened.pending(owner), isEmpty);
    },
  );
  test(
    'failed asset replacement preserves previously committed lesson bytes',
    () async {
      final root = await Directory.systemTemp.createTemp('v74-asset-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      final bytes = utf8.encode('{"generation":1}');
      await store.saveAsset('template', bytes, revision: 'v1');
      await store.saveTopic(offlineOwner('owner'), 'topic', {}, [], [
        'template',
      ]);
      expect(await store.topic(offlineOwner('owner'), 'topic'), isNotNull);
      // Fault begins after makeRoom commits but before saveAsset commits metadata.
      var armed = true;
      store.addListener(() {
        if (armed) {
          armed = false;
          Directory('${root.path}/index.next').createSync();
        }
      });
      await expectLater(
        store.saveAsset(
          'template',
          utf8.encode('{"generation":2}'),
          revision: 'v2',
        ),
        throwsA(isA<FileSystemException>()),
      );
      expect(
        await store.topic(offlineOwner('owner'), 'topic'),
        isNotNull,
        reason: 'Failed update corrupted the prior committed download',
      );
    },
  );
  test(
    'account switch waits for a pending purge after credentials are lost',
    () async {
      SharedPreferences.setMockInitialValues({'user_id': 'alice'});
      FlutterSecureStorage.setMockInitialValues({});
      final root = await Directory.systemTemp.createTemp('v75-switch-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      final alice = offlineOwner('alice'), bob = offlineOwner('bob');
      await store.saveTopic(alice, 'private', {'private': 'Alice'}, [], []);
      await store.enqueue(alice, 'result', '/practice', {'private': 'Alice'});
      await store.saveTopic(bob, 'retained', {'private': 'Bob'}, [], []);
      final fault = Directory('${root.path}/index.next');
      await fault.create();
      await expectLater(
        store.purgeOwner(alice),
        throwsA(isA<FileSystemException>()),
      );
      final tokens = SecureTokenStorage();
      await tokens
          .clearAll(); // Simulate a crash after credentials were removed.
      final restarted = OfflineTopicStore(directory: root);
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'user': {...testUser().toJson(), '_id': 'bob', 'id': 'bob'},
                'tokens': {
                  'accessToken': 'synthetic',
                  'refreshToken': 'synthetic',
                },
              },
            }),
            200,
          ),
        ),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: restarted);
      final auth = AuthService(apiClient: api, tokenStorage: tokens);
      await expectLater(
        auth.login(email: 'bob@example.test', password: 'synthetic'),
        throwsA(isA<FileSystemException>()),
      );
      expect(await tokens.getAccessToken(), isNull);
      expect(restarted.topics(alice), isEmpty);
      expect(restarted.pending(alice), isEmpty);
      await expectLater(
        restarted.topic(alice, 'private'),
        throwsA(isA<FileSystemException>()),
      );
      await fault.delete();
      await auth.login(email: 'bob@example.test', password: 'synthetic');
      expect(await tokens.getUserId(), 'bob');
      expect(restarted.topics(alice), isEmpty);
      expect(restarted.pending(alice), isEmpty);
      expect(await restarted.topic(bob, 'private'), isNull);
      expect(
        restarted.topics(bob),
        isEmpty,
        reason: 'Failed purge quarantines and wipes all accounts',
      );
      final disk = OfflineTopicStore(directory: root);
      await disk.initialize();
      expect(disk.topics(alice), isEmpty);
      expect(disk.pending(alice), isEmpty);
      expect(disk.topics(bob), isEmpty);
    },
  );

  test('torn purge marker blocks startup and every offline read', () async {
    final root = await Directory.systemTemp.createTemp('v75-torn-');
    addTearDown(() => root.delete(recursive: true));
    final store = OfflineTopicStore(directory: root);
    await store.saveTopic(offlineOwner('owner'), 'private', {}, [], []);
    await File('${root.path}/torn.purge').writeAsString('');
    final restarted = OfflineTopicStore(directory: root);
    await expectLater(restarted.initialize(), throwsFormatException);
    expect(restarted.topics(offlineOwner('owner')), isEmpty);
    expect(restarted.pending(offlineOwner('owner')), isEmpty);
    await expectLater(
      restarted.topic(offlineOwner('owner'), 'private'),
      throwsFormatException,
    );
    await expectLater(restarted.readAsset('template'), throwsFormatException);
    await expectLater(
      restarted.activateOwner(offlineOwner('owner')),
      throwsFormatException,
    );
  });

  test(
    'quota failure during update keeps the prior download readable',
    () async {
      final root = await Directory.systemTemp.createTemp('v75-capacity-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root, maxBytes: 33);
      final source = RevisionFixture();
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient(
          (r) async => r.url.path.endsWith('.json')
              ? http.Response('{"generation":${source.revision}}', 200)
              : http.Response.bytes([1], 200),
        ),
      );
      await download.download(
        source,
        offlineOwner('owner'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNull);
      source.revision = 2;
      await download.download(
        source,
        offlineOwner('owner'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNotNull);
      expect(
        (await store.topic(
          offlineOwner('owner'),
          'topic',
        ))!['metadata']['revision'],
        1,
      );
      expect(
        await store.readAsset(
          offlineAssetUrl('/sign-media/tpl/${'c' * 64}.json'),
          revision: '["v1",null]',
        ),
        isNotNull,
      );
    },
  );
  test(
    'same-account login retries retained identity when credentials are absent',
    () async {
      SharedPreferences.setMockInitialValues({'user_id': 'alice'});
      FlutterSecureStorage.setMockInitialValues({});
      final root = await Directory.systemTemp.createTemp('v75-identity-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'private', {}, [], []);
      await store.enqueue(owner, 'result', '/practice', {});
      final tokens = SecureTokenStorage();
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'user': {...testUser().toJson(), '_id': 'alice', 'id': 'alice'},
                'tokens': {
                  'accessToken': 'synthetic',
                  'refreshToken': 'synthetic',
                },
              },
            }),
            200,
          ),
        ),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: store);
      await AuthService(
        apiClient: api,
        tokenStorage: tokens,
      ).login(email: 'alice@example.test', password: 'synthetic');
      expect(store.topics(owner), isEmpty);
      expect(store.pending(owner), isEmpty);
    },
  );

  test(
    'failed final manifest swap retains the old template and snapshot together',
    () async {
      final root = await Directory.systemTemp.createTemp('v75-swap-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      final source = RevisionFixture();
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient(
          (r) async => r.url.path.endsWith('.json')
              ? http.Response('{"generation":${source.revision}}', 200)
              : http.Response.bytes([1], 200),
        ),
      );
      await download.download(
        source,
        offlineOwner('owner'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNull);
      source.revision = 2;
      final fault = Directory('${root.path}/index.next');
      download.addListener(() {
        if (source.revision == 2 &&
            download.busy &&
            download.total > 0 &&
            download.completed == download.total) {
          fault.createSync();
        }
      });
      await download.download(
        source,
        offlineOwner('owner'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNotNull);
      expect(
        (await store.topic(
          offlineOwner('owner'),
          'topic',
        ))!['metadata']['revision'],
        1,
      );
      final url = offlineAssetUrl('/sign-media/tpl/${'c' * 64}.json');
      expect(
        jsonDecode(
          utf8.decode((await store.readAsset(url, revision: '["v1",null]'))!),
        ),
        {'generation': 1},
      );
      await fault.delete();
      final restarted = OfflineTopicStore(directory: root);
      await restarted.initialize();
      expect(
        (await restarted.topic(
          offlineOwner('owner'),
          'topic',
        ))!['metadata']['revision'],
        1,
      );
      expect(
        await restarted.readAsset(url, revision: '["v1",null]'),
        isNotNull,
      );
    },
  );
  test(
    'restart completes a purge whose tombstone contents were torn by a crash',
    () async {
      final root = await Directory.systemTemp.createTemp('v75-torn-owner-');
      addTearDown(() => root.delete(recursive: true));
      final store = OfflineTopicStore(directory: root);
      await store.saveTopic('alice', 'private', {}, [], []);
      await store.enqueue('alice', 'result', '/practice', {});
      await store.saveTopic('bob', 'retained', {}, [], []);
      final fault = Directory('${root.path}/index.next');
      await fault.create();
      await expectLater(
        store.purgeOwner('alice'),
        throwsA(isA<FileSystemException>()),
      );
      final marker = root.listSync().whereType<File>().singleWhere(
        (f) => f.path.endsWith('.purge'),
      );
      await marker.writeAsString('', flush: true);
      await fault.delete();
      final restarted = OfflineTopicStore(directory: root);
      await restarted.initialize();
      expect(restarted.topics('alice'), isEmpty);
      expect(restarted.pending('alice'), isEmpty);
      expect(
        restarted.topics('bob'),
        isEmpty,
        reason: 'Quarantine all survives a torn owner journal',
      );
      expect(await marker.exists(), isFalse);
    },
  );
}

class RevisionFixture extends fixtures.FixtureLearning {
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    final result = await super.topic(
      id,
      page: page,
      stage: stage,
      assignmentId: assignmentId,
    );
    result.items.first['signTemplate']['version'] = 'v$revision';
    result.items.first['imageUrls'] = [
      '/sign-media/${(revision == 1 ? 'b' : 'd') * 64}-1.jpg',
    ];
    return result;
  }
}
