import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:sign_voice/services/api/api_config.dart';

import 'dart:io';
import 'dart:convert';
import 'dart:typed_data';
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/auth/auth_service.dart';
import 'package:sign_voice/services/user/user_data_service.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';

import 'auth_fixtures.dart';
import 'v68c_offline_test.dart' as fixtures;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory root;
  late OfflineTopicStore store;
  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({
      ApiConfig.accessTokenKey: 'synthetic',
      ApiConfig.refreshTokenKey: 'synthetic',
    });
    SharedPreferences.setMockInitialValues({'user_id': 'alice'});
    root = await Directory.systemTemp.createTemp('v70-probe-');
    store = OfflineTopicStore(directory: root, maxBytes: 100);
    await store.initialize();
  });
  tearDown(() async => root.delete(recursive: true));

  test(
    'manifest purge failure still clears credentials and signals session end',
    () async {
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'topic', {}, [], []);
      await Directory('${root.path}/index.next').create();
      final tokens = MemoryTokenStore()..accessToken = 'synthetic';
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((_) async => http.Response('{}', 200)),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: store);
      await expectLater(
        api.clearSession(),
        throwsA(isA<FileSystemException>()),
      );
      expect(tokens.accessToken, isNull);
      expect(api.sessionInvalidated.value, 1);
      expect(store.topics(owner), isEmpty);
    },
  );

  for (final transition in [
    'session end',
    'missing credentials',
    'unauthorized',
    'account switch',
    'account deletion',
    'registration',
  ]) {
    test('$transition durably purges only the previous user', () async {
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'topic', {'private': true}, [], []);
      await store.enqueue(owner, 'practice_123', '/practice', {});
      await store.saveTopic('other-owner', 'retained', {}, [], []);
      final tokens = MemoryTokenStore();
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((request) async {
          if (transition == 'unauthorized') {
            return http.Response('{"message":"Session ended"}', 401);
          }
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'loginRequired': true,
                'user': testUser().toJson(),
                'tokens': {
                  'accessToken': 'synthetic-access',
                  'refreshToken': 'synthetic-refresh',
                },
              },
            }),
            200,
          );
        }),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: store);
      switch (transition) {
        case 'session end':
          await api.clearSession();
        case 'missing credentials':
          expect(
            await AuthService(
              apiClient: api,
              tokenStorage: tokens,
            ).restoreSession(),
            isNull,
          );
        case 'unauthorized':
          await expectLater(api.get('/private'), throwsA(isA<Exception>()));
        case 'account switch':
          await AuthService(
            apiClient: api,
            tokenStorage: tokens,
          ).login(email: 'bob@example.test', password: 'synthetic');
        case 'account deletion':
          await UserDataService(apiClient: api).deleteAccount();
        case 'registration':
          await AuthService(apiClient: api, tokenStorage: tokens).register(
            email: 'bob@example.test',
            password: 'synthetic',
            displayName: 'Bob',
          );
          expect(api.sessionInvalidated.value, 0);
      }
      final reopened = OfflineTopicStore(directory: root);
      await reopened.initialize();
      expect(reopened.topics(owner), isEmpty);
      expect(reopened.pending(owner), isEmpty);
      expect(
        reopened.topics('other-owner'),
        isEmpty,
        reason: 'Another owner is never authorized by the current session',
      );
      expect(
        await File('${root.path}/index.json').readAsString(),
        isNot(contains('alice')),
      );
      await expectLater(
        store.saveTopic(owner, 'late', {}, [], []),
        throwsStateError,
      );
      await expectLater(
        store.enqueue(owner, 'late', '/practice', {}),
        throwsStateError,
      );
    });
  }

  test(
    'purging an owner stops an in-flight download from publishing',
    () async {
      final entered = Completer<void>(), release = Completer<void>();
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient((request) async {
          if (!entered.isCompleted) entered.complete();
          await release.future;
          return http.Response.bytes(
            request.url.path.endsWith('.json') ? utf8.encode('{}') : [1],
            200,
          );
        }),
      );
      final downloading = download.download(
        fixtures.FixtureLearning(),
        offlineOwner('alice'),
        'topic',
        wifiOnly: false,
      );
      await entered.future;
      await store.purgeOwner(offlineOwner('alice'));
      release.complete();
      await downloading;
      expect(download.cancelled, isTrue);
      expect(download.error, isNotNull);
      final reopened = OfflineTopicStore(directory: root);
      await reopened.initialize();
      expect(reopened.topics(offlineOwner('alice')), isEmpty);
    },
  );

  test(
    'purging an owner stops remaining sync requests and retains no results',
    () async {
      await store.enqueue(offlineOwner('alice'), 'one', '/practice', {});
      await store.enqueue(offlineOwner('alice'), 'two', '/practice', {});
      final entered = Completer<void>(), release = Completer<void>();
      var sent = 0;
      final syncing = store.sync(offlineOwner('alice'), (_, _) async {
        sent++;
        entered.complete();
        await release.future;
      });
      final stopped = expectLater(syncing, throwsStateError);
      await entered.future;
      await store.purgeOwner(offlineOwner('alice'));
      release.complete();
      await stopped;
      expect(sent, 1);
      final reopened = OfflineTopicStore(directory: root);
      await reopened.initialize();
      expect(reopened.pending(offlineOwner('alice')), isEmpty);
    },
  );

  test('template version changes refresh bytes even without a hash', () async {
    final source = VersionFixture();
    final download = OfflineTopicDownload(
      store: store,
      client: MockClient(
        (request) async => request.url.path.endsWith('.json')
            ? http.Response('{"generation":${source.revision}}', 200)
            : http.Response.bytes([1], 200),
      ),
    );
    await download.download(
      source,
      offlineOwner('alice'),
      'topic',
      wifiOnly: false,
    );
    source.revision = 2;
    await download.download(
      source,
      offlineOwner('alice'),
      'topic',
      wifiOnly: false,
    );
    expect(download.error, isNull);
    final bytes = await store.readAsset(
      offlineAssetUrl('/sign-media/tpl/${'c' * 64}.json'),
    );
    expect(jsonDecode(utf8.decode(bytes!))['generation'], 2);
  });

  test(
    'download rejects bytes that disagree with the advertised template hash',
    () async {
      final source = HashFixture();
      final download = OfflineTopicDownload(
        store: store,
        client: MockClient(
          (request) async => request.url.path.endsWith('.json')
              ? http.Response('{"generation":1}', 200)
              : http.Response.bytes([1], 200),
        ),
      );
      await download.download(
        source,
        offlineOwner('alice'),
        'topic',
        wifiOnly: false,
      );
      source.revision = 2;
      await download.download(
        source,
        offlineOwner('alice'),
        'topic',
        wifiOnly: false,
      );
      expect(download.error, isNotNull);
      expect(
        store.topics(offlineOwner('alice')).single['metadata']['revision'],
        1,
      );
    },
  );

  test(
    'online template reads reject an offline asset with a different version',
    () async {
      store = OfflineTopicStore(directory: root, maxBytes: 1024 * 1024);
      final packed = await File(
        'apps/website/lib/sign-practice/__fixtures__/d1-packed.json',
      ).readAsBytes();
      final url = '/sign-media/tpl/${'d' * 64}.json';
      await store.saveAsset(
        offlineAssetUrl(url),
        packed,
        revision: jsonEncode(['v1', null]),
      );
      final api = ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient((_) async => http.Response('{}', 200)),
      );
      addTearDown(api.dispose);
      final service = LearningService(client: api, offlineStore: store);
      await expectLater(
        service.getSignTemplate(
          SignTemplateRef(status: 'READY', url: url, version: 'v2'),
        ),
        throwsFormatException,
      );
    },
  );

  test(
    'P1 logout must purge personal downloads and pending progress from disk',
    () async {
      final owner = offlineOwner('alice');
      await store.saveTopic(
        owner,
        'topic',
        {'name': 'Private learning'},
        [
          {'word': 'Private snapshot'},
        ],
        [],
      );
      await store.enqueue(
        owner,
        'practice_123',
        '/learning/topics/topic/practice-results',
        {'practiceId': 'practice_123'},
      );
      final api = ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient(
          (_) async => http.Response(
            '{"success":true}',
            200,
            headers: {'content-type': 'application/json'},
          ),
        ),
      );
      addTearDown(api.dispose);
      final service = LearningService(client: api, offlineStore: store);
      await api.logout();
      service.invalidatePages();
      final reopened = OfflineTopicStore(directory: root);
      await reopened.initialize();
      expect(
        {
          'topics': reopened.topics(owner).length,
          'queue': reopened.pending(owner).length,
        },
        {'topics': 0, 'queue': 0},
        reason: 'Logout left private snapshot and progress in index.json',
      );
      expect(reopened.pending(owner), isEmpty);
    },
  );

  test('P2 inability to persist LRU timestamp must not prevent reading intact topic', () async {
    await store.saveAsset('asset', Uint8List.fromList([1, 2]));
    await store.saveTopic(offlineOwner('alice'), 'topic', {}, [], ['asset']);
    await Directory('${root.path}/index.next').create();
    expect(await store.topic(offlineOwner('alice'), 'topic'), isNotNull);
  });

  test(
    'P2 failed manifest write must not publish replacement snapshot',
    () async {
      await store.saveTopic(
        offlineOwner('alice'),
        'topic',
        {'revision': 1},
        [],
        [],
      );
      await Directory('${root.path}/index.next').create();
      await expectLater(
        store.saveTopic(
          offlineOwner('alice'),
          'topic',
          {'revision': 2},
          [],
          [],
        ),
        throwsA(isA<FileSystemException>()),
      );
      expect(
        store.topics(offlineOwner('alice')).single['metadata']['revision'],
        1,
      );
    },
  );

  test('P2 duplicate enqueue cannot acknowledge before original persistence', () async {
    await Directory('${root.path}/index.next').create();
    var acknowledged = 0;
    Future<void> enqueue() async {
      try {
        await store.enqueue(
          offlineOwner('alice'),
          'practice_123',
          '/practice',
          {'practiceId': 'practice_123'},
        );
        acknowledged++;
      } on FileSystemException {
        /* intentionally injected disk fault */
      }
    }

    await Future.wait([enqueue(), enqueue()]);
    expect(
      acknowledged,
      0,
      reason:
          'At least one caller got success but queue is ${store.pending(offlineOwner('alice'))}',
    );
  });

  test('P1 explicit update must refresh template when hash changes at stable URL', () async {
    final source = HashFixture();
    var templateRequests = 0;
    final download = OfflineTopicDownload(
      store: store,
      client: MockClient((r) async {
        if (r.url.path.endsWith('.json')) {
          templateRequests++;
          return http.Response('{"generation":${source.revision}}', 200);
        }
        return http.Response.bytes([1, 2], 200);
      }),
    );
    await download.download(
      source,
      offlineOwner('alice'),
      'topic',
      wifiOnly: false,
    );
    expect(download.error, isNull);
    source.revision = 2;
    await download.download(
      source,
      offlineOwner('alice'),
      'topic',
      wifiOnly: false,
    );
    expect(download.error, isNull);
    final topic = (await store.topic(offlineOwner('alice'), 'topic'))!;
    expect(
      topic['words'][0]['signTemplate']['hash'],
      '1a8b638ae979fac2184d4fbab8d647828af012c6bba062efa6cf5a215c6187c5',
    );
    final bytes = (await store.readAsset(
      offlineAssetUrl('/sign-media/tpl/${'c' * 64}.json'),
    ))!;
    expect(
      jsonDecode(utf8.decode(bytes))['generation'],
      2,
      reason:
          'Updated metadata retained stale template; requests=$templateRequests',
    );
  });
  test('safe encoded asset filenames cannot escape store', () {
    for (final key in [
      '../../outside',
      r'..\..\outside',
      'C:/escape',
      '/absolute',
      'https://host/a?x=../outside',
    ]) {
      expect(store.assetFile(key).parent.absolute.path, root.absolute.path);
      expect(store.assetFile(key).path.endsWith('.asset'), isTrue);
    }
  });

  test(
    'download rejects traversal and query credentials before requesting media',
    () async {
      for (final url in [
        '/sign-media/../secret.mp4',
        '/sign-media/${'a' * 64}.mp4?token=secret',
      ]) {
        var calls = 0;
        final download = OfflineTopicDownload(
          store: store,
          client: MockClient((_) async {
            calls++;
            return http.Response.bytes([1], 200);
          }),
        );
        await download.download(
          UnsafeFixture(url),
          offlineOwner('alice'),
          'topic',
          wifiOnly: false,
        );
        expect(download.error, isNotNull);
        expect(calls, 0);
        expect(store.topics(offlineOwner('alice')), isEmpty);
      }
    },
  );

  test(
    'partial files are cleaned on restart without erasing queued work',
    () async {
      await store.enqueue(
        offlineOwner('alice'),
        'practice_123',
        '/practice',
        {},
      );
      final part = File('${root.path}/orphan.asset.part');
      await part.writeAsBytes([1, 2]);
      final reopened = OfflineTopicStore(directory: root);
      await reopened.initialize();
      expect(await part.exists(), isFalse);
      expect(reopened.pending(offlineOwner('alice')), hasLength(1));
    },
  );
}

class UnsafeFixture extends fixtures.FixtureLearning {
  UnsafeFixture(this.url);
  final String url;
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async => LearningPage(
    enrolled: true,
    topic: {'name': 'Unsafe'},
    items: [
      {'_id': 'a' * 24, 'videoUrl': url},
    ],
  );
}

class HashFixture extends fixtures.FixtureLearning {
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
    (result.items.first['signTemplate'] as Map)['hash'] = revision == 1
        ? 'fa02354bd70e0b908b245c66be4bbc6626f0e5c7dae4b4953d802d0b647b1ffb'
        : '1a8b638ae979fac2184d4fbab8d647828af012c6bba062efa6cf5a215c6187c5';
    return result;
  }
}

class VersionFixture extends fixtures.FixtureLearning {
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
    (result.items.first['signTemplate'] as Map)['version'] = 'v$revision';
    return result;
  }
}
