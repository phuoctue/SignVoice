// ignore: depend_on_referenced_packages
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';

import 'dart:typed_data';

import 'dart:async';

import 'package:sign_voice/services/learning/offline_topic_download.dart';

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';

File realFile(String path) => Zone.root.run(() => File(path));

class FailedJournal implements File {
  @override
  void writeAsStringSync(
    String contents, {
    FileMode mode = FileMode.write,
    Encoding encoding = utf8,
    bool flush = false,
  }) => throw const FileSystemException(
    'Injected journal disk full',
    'journal.purge',
    OSError('No space', 112),
  );
  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnsupportedError('Unexpected ${invocation.memberName}');
}

class FullDiskManifest implements File {
  FullDiskManifest(this.delegate);
  final File delegate;
  @override
  Future<File> writeAsString(
    String contents, {
    FileMode mode = FileMode.write,
    Encoding encoding = utf8,
    bool flush = false,
  }) => Future.error(
    FileSystemException(
      'Injected manifest disk full',
      delegate.path,
      const OSError('No space', 112),
    ),
  );
  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnsupportedError('Unexpected ${invocation.memberName}');
}

class FailedQuarantinePreferences extends InMemorySharedPreferencesStore {
  FailedQuarantinePreferences(super.data, this.throwOnWrite) : super.withData();
  final bool throwOnWrite;
  bool attempted = false;
  @override
  Future<bool> setValue(String type, String key, Object value) async {
    if (key.contains('offline_quarantine_')) {
      attempted = true;
      if (throwOnWrite) throw StateError('Injected preferences disk full');
      return false;
    }
    return super.setValue(type, key, value);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory root;
  setUp(() async {
    SharedPreferences.setMockInitialValues({'user_id': 'alice'});
    FlutterSecureStorage.setMockInitialValues({});
    root = await Directory.systemTemp.createTemp('v78-offline-');
  });
  tearDown(() async => root.delete(recursive: true));

  Future<SecureTokenStorage> authenticate(String user) async {
    final tokens = SecureTokenStorage();
    await tokens.saveTokens(
      accessToken: 'synthetic',
      refreshToken: 'synthetic',
    );
    await tokens.saveUserInfo(userId: user, role: 'LEARNER');
    return tokens;
  }

  Future<void> seed(OfflineTopicStore store, String user) async {
    final owner = offlineOwner(user);
    await store.saveAsset('asset-$user', Uint8List.fromList([1, 2, 3]));
    await store.saveTopic(
      owner,
      'private',
      {'secret': user},
      [],
      ['asset-$user'],
    );
    await store.enqueue(owner, 'result', '/practice', {'secret': user});
    expect(await store.topic(owner, 'private'), isNotNull);
    expect(store.pending(owner), hasLength(1));
  }

  test(
    'journal creation disk-full failure denies retained identity after restart',
    () async {
      final owner = offlineOwner('alice');
      final tokens = SecureTokenStorage();
      await tokens.saveTokens(
        accessToken: 'synthetic',
        refreshToken: 'synthetic',
      );
      final store = OfflineTopicStore(directory: root);
      await store.saveTopic(owner, 'private', {'secret': 'Alice'}, [], []);
      await store.enqueue(owner, 'result', '/practice', {'secret': 'Alice'});
      expect(store.topics(owner), hasLength(1));
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((_) async => throw http.ClientException('offline')),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: store);
      await IOOverrides.runZoned(
        () async {
          await expectLater(
            api.clearSession(),
            throwsA(isA<FileSystemException>()),
          );
        },
        createFile: (path) =>
            path.endsWith('.purge') ? FailedJournal() : realFile(path),
      );
      expect(await tokens.getAccessToken(), isNull);
      expect(store.topics(owner), isEmpty);
      expect(store.hasPendingPurge, isFalse);
      await (await SharedPreferences.getInstance()).reload();
      expect(
        (await SharedPreferences.getInstance()).containsKey(
          store.quarantineKey,
        ),
        isTrue,
      );
      final restarted = OfflineTopicStore(directory: root);
      await restarted.initialize();
      expect(
        restarted.topics(owner),
        isEmpty,
        reason: 'Retained identity is not a session',
      );
      expect(restarted.pending(owner), isEmpty);
      final api2 = ApiClient(
        tokenStorage: SecureTokenStorage(),
        client: MockClient((_) async => throw http.ClientException('offline')),
      );
      addTearDown(api2.dispose);
      final service = LearningService(client: api2, offlineStore: restarted);
      await expectLater(
        service.topic('private'),
        throwsA(isA<NetworkException>()),
      );
      final manifest = jsonDecode(
        await File('${root.path}/index.json').readAsString(),
      ) as Map;
      expect(manifest['topics'], isEmpty);
      expect(manifest['queue'], isEmpty);
    },
  );

  test(
    'retained identity without tokens cannot read store or service fallback',
    () async {
      final owner = offlineOwner('alice');
      final tokens = await authenticate('alice');
      final seed = OfflineTopicStore(directory: root);
      await seed.saveTopic(owner, 'private', {'secret': 'Alice'}, [], []);
      await seed.enqueue(owner, 'result', '/practice', {});
      expect(seed.topics(owner), hasLength(1));
      await tokens.clearTokens();
      final restarted = OfflineTopicStore(directory: root);
      await restarted.initialize();
      expect(restarted.topics(owner), isEmpty);
      expect(restarted.pending(owner), isEmpty);
      expect(await restarted.topic(owner, 'private'), isNull);
    },
  );
  test(
    'token removal immediately revokes synchronous and asynchronous reads',
    () async {
      final tokens = await authenticate('alice');
      final store = OfflineTopicStore(directory: root);
      await seed(store, 'alice');
      await tokens.clearTokens();
      expect(store.topics(offlineOwner('alice')), isEmpty);
      expect(store.pending(offlineOwner('alice')), isEmpty);
      expect(await store.topic(offlineOwner('alice'), 'private'), isNull);
      expect(await store.readAsset('asset-alice'), isNull);
    },
  );

  for (final missing in [
    'access',
    'refresh',
    'empty-access',
    'empty-refresh',
  ]) {
    test('$missing token cannot authorize retained owner on startup', () async {
      final tokens = await authenticate('alice');
      final store = OfflineTopicStore(directory: root);
      await seed(store, 'alice');
      await tokens.clearTokens();
      if (missing == 'access') {
        await tokens.saveRefreshToken('synthetic');
      }
      if (missing == 'refresh') {
        await tokens.saveAccessToken('synthetic');
      }
      if (missing == 'empty-access') {
        await tokens.saveTokens(accessToken: '', refreshToken: 'synthetic');
      }
      if (missing == 'empty-refresh') {
        await tokens.saveTokens(accessToken: 'synthetic', refreshToken: '');
      }
      final restarted = OfflineTopicStore(directory: root);
      await restarted.initialize();
      expect(restarted.topics(offlineOwner('alice')), isEmpty);
      expect(restarted.pending(offlineOwner('alice')), isEmpty);
      expect(await restarted.readAsset('asset-alice'), isNull);
      expect(
        jsonDecode(
          await File('${root.path}/index.json').readAsString(),
        )['topics'],
        isEmpty,
      );
    });
  }

  test(
    'account switch permits only the current owner including asset reads',
    () async {
      await authenticate('alice');
      final store = OfflineTopicStore(directory: root);
      await seed(store, 'alice');
      await authenticate('bob');
      expect(store.topics(offlineOwner('alice')), isEmpty);
      await seed(store, 'bob');
      expect(await store.topic(offlineOwner('alice'), 'private'), isNull);
      expect(store.pending(offlineOwner('alice')), isEmpty);
      expect(await store.readAsset('asset-alice'), isNull);
      expect(store.topics(offlineOwner('bob')), hasLength(1));
      expect(await store.readAsset('asset-bob'), [1, 2, 3]);
      final restarted = OfflineTopicStore(directory: root);
      await restarted.initialize();
      expect(restarted.topics(offlineOwner('alice')), isEmpty);
      expect(restarted.topics(offlineOwner('bob')), hasLength(1));
      final api = ApiClient(
        tokenStorage: SecureTokenStorage(),
        client: MockClient((_) async => throw http.ClientException('offline')),
      );
      addTearDown(api.dispose);
      final service = LearningService(client: api, offlineStore: restarted);
      expect((await service.topic('private')).topic['secret'], 'bob');
    },
  );

  test(
    'disk full during wipe stays quarantined until restart cleanup commits',
    () async {
      final tokens = await authenticate('alice');
      final store = OfflineTopicStore(directory: root);
      await seed(store, 'alice');
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((_) async => http.Response('{}', 200)),
      );
      addTearDown(api.dispose);
      LearningService(client: api, offlineStore: store);
      final restarted = OfflineTopicStore(directory: root);
      await IOOverrides.runZoned(
        () async {
          await expectLater(
            api.clearSession(),
            throwsA(isA<FileSystemException>()),
          );
          expect(await tokens.getAccessToken(), isNull);
          await expectLater(
            restarted.initialize(),
            throwsA(isA<FileSystemException>()),
          );
          expect(restarted.topics(offlineOwner('alice')), isEmpty);
          expect(restarted.pending(offlineOwner('alice')), isEmpty);
        },
        createFile: (path) => path.endsWith('index.next')
            ? FullDiskManifest(realFile(path))
            : realFile(path),
      );
      await authenticate('bob');
      await restarted.initialize();
      expect(await restarted.topic(offlineOwner('alice'), 'private'), isNull);
      final manifest = jsonDecode(
        await File('${root.path}/index.json').readAsString(),
      );
      expect(manifest['topics'], isEmpty);
      expect(manifest['queue'], isEmpty);
      expect(manifest['assets'], isEmpty);
      expect(
        (await SharedPreferences.getInstance()).containsKey(
          store.quarantineKey,
        ),
        isFalse,
      );
    },
  );

  for (final marker in [
    '',
    'torn',
    false,
    17,
    ['corrupt'],
  ]) {
    test(
      'corrupt independent marker $marker forces cleanup before authenticated read',
      () async {
        await authenticate('alice');
        final store = OfflineTopicStore(directory: root);
        await seed(store, 'alice');
        SharedPreferences.setMockInitialValues({
          'user_id': 'alice',
          store.quarantineKey: marker,
        });
        final restarted = OfflineTopicStore(directory: root);
        await restarted.initialize();
        expect(restarted.topics(offlineOwner('alice')), isEmpty);
        expect(restarted.pending(offlineOwner('alice')), isEmpty);
        expect(await restarted.readAsset('asset-alice'), isNull);
      },
    );
  }

  test('non UTF8 journal denies startup and reads for both accounts', () async {
    await authenticate('alice');
    final store = OfflineTopicStore(directory: root);
    await seed(store, 'alice');
    await File('${root.path}/${'a' * 64}.purge')
        .writeAsBytes([255, 254, 255], flush: true);
    final restarted = OfflineTopicStore(directory: root);
    final corrupt = throwsA(
      anyOf(isA<FormatException>(), isA<FileSystemException>()),
    );
    await expectLater(restarted.initialize(), corrupt);
    expect(restarted.topics(offlineOwner('alice')), isEmpty);
    expect(restarted.pending(offlineOwner('alice')), isEmpty);
    expect(restarted.topics(offlineOwner('bob')), isEmpty);
    await expectLater(
      restarted.topic(offlineOwner('alice'), 'private'),
      corrupt,
    );
    await expectLater(restarted.readAsset('asset-alice'), corrupt);
    await expectLater(restarted.activateOwner(offlineOwner('bob')), corrupt);
  });
  test('journal creation failure wipes all before another authenticated account can read', () async {
    final tokens = await authenticate('alice');
    final store = OfflineTopicStore(directory: root);
    await seed(store, 'alice');
    await authenticate('bob');
    await seed(store, 'bob');
    await authenticate('alice');
    final api = ApiClient(
      tokenStorage: tokens,
      client: MockClient((_) async => http.Response('{}', 200)),
    );
    addTearDown(api.dispose);
    LearningService(client: api, offlineStore: store);
    await IOOverrides.runZoned(
      () async {
        await expectLater(
          api.clearSession(),
          throwsA(isA<FileSystemException>()),
        );
      },
      createFile: (path) =>
          path.endsWith('.purge') ? FailedJournal() : realFile(path),
    );
    await authenticate('bob');
    final restarted = OfflineTopicStore(directory: root);
    await restarted.initialize();
    expect(restarted.topics(offlineOwner('alice')), isEmpty);
    expect(restarted.pending(offlineOwner('alice')), isEmpty);
    expect(restarted.topics(offlineOwner('bob')), isEmpty);
    expect(restarted.pending(offlineOwner('bob')), isEmpty);
    expect(await restarted.readAsset('asset-alice'), isNull);
    expect(await restarted.readAsset('asset-bob'), isNull);
  });
  test(
    'successful logout cannot reactivate retained private asset bytes',
    () async {
      await authenticate('alice');
      final store = OfflineTopicStore(directory: root);
      await seed(store, 'alice');
      await store.purgeOwner(offlineOwner('alice'));
      await store.activateOwner(offlineOwner('alice'));
      expect(await store.readAsset('asset-alice'), isNull);
      expect(await store.topic(offlineOwner('alice'), 'private'), isNull);
      expect(store.pending(offlineOwner('alice')), isEmpty);
    },
  );
  for (final throwOnWrite in [false, true]) {
    test(
      'both journal and preferences fail ($throwOnWrite), absent tokens still deny restart',
      () async {
        final tokens = await authenticate('alice');
        final store = OfflineTopicStore(directory: root);
        await seed(store, 'alice');
        final preferences = FailedQuarantinePreferences(
          await SharedPreferencesStorePlatform.instance.getAll(),
          throwOnWrite,
        );
        SharedPreferencesStorePlatform.instance = preferences;
        final api = ApiClient(
          tokenStorage: tokens,
          client: MockClient((_) async => http.Response('{}', 200)),
        );
        addTearDown(api.dispose);
        LearningService(client: api, offlineStore: store);
        await IOOverrides.runZoned(
          () async {
            await expectLater(
              api.clearSession(),
              throwsA(isA<FileSystemException>()),
            );
          },
          createFile: (path) =>
              path.endsWith('.purge') ? FailedJournal() : realFile(path),
        );
        expect(preferences.attempted, isTrue);
        expect(store.topics(offlineOwner('alice')), isEmpty);
        expect(await tokens.getAccessToken(), isNull);
        // A fresh process sees only persisted preferences, without the failed write's cache.
        SharedPreferences.setMockInitialValues({'user_id': 'alice'});
        final restarted = OfflineTopicStore(directory: root);
        await restarted.initialize();
        expect(restarted.topics(offlineOwner('alice')), isEmpty);
        expect(restarted.pending(offlineOwner('alice')), isEmpty);
        expect(await restarted.readAsset('asset-alice'), isNull);
        expect(
          jsonDecode(
            await File('${root.path}/index.json').readAsString(),
          )['topics'],
          isEmpty,
        );
      },
    );
  }
  test('no session purges private manifest even when an unidentified journal is corrupt', () async {
    final tokens = await authenticate('alice');
    final store = OfflineTopicStore(directory: root);
    await seed(store, 'alice');
    await tokens.clearTokens();
    await File('${root.path}/unknown.purge').writeAsString('');
    final restarted = OfflineTopicStore(directory: root);
    await expectLater(restarted.initialize(), throwsFormatException);
    expect(restarted.topics(offlineOwner('alice')), isEmpty);
    final manifest = jsonDecode(
      await File('${root.path}/index.json').readAsString(),
    );
    expect(manifest['topics'], isEmpty);
    expect(manifest['queue'], isEmpty);
    expect(manifest['assets'], isEmpty);
  });
  test('session end without a retained identity wipes an already initialized store', () async {
    final tokens = await authenticate('alice');
    final store = OfflineTopicStore(directory: root);
    await seed(store, 'alice');
    await (await SharedPreferences.getInstance()).remove('user_id');
    final api = ApiClient(
      tokenStorage: tokens,
      client: MockClient((_) async => http.Response('{}', 200)),
    );
    addTearDown(api.dispose);
    LearningService(client: api, offlineStore: store);
    await api.clearSession();
    final manifest = jsonDecode(
      await File('${root.path}/index.json').readAsString(),
    );
    expect(manifest['topics'], isEmpty);
    expect(manifest['queue'], isEmpty);
    expect(manifest['assets'], isEmpty);
  });
}
