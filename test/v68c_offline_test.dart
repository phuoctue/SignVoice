import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:sign_voice/services/api/api_config.dart';

import 'dart:io';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/offline_topic_screen.dart';

import 'dart:typed_data';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';

import 'auth_fixtures.dart';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory root;
  late OfflineTopicStore store;
  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({
      ApiConfig.accessTokenKey: 'synthetic',
      ApiConfig.refreshTokenKey: 'synthetic',
    });
    SharedPreferences.setMockInitialValues({'user_id': 'account'});
    root = await Directory.systemTemp.createTemp('sv-offline-test');
    store = OfflineTopicStore(directory: root, maxBytes: 10);
    await store.initialize();
  });
  tearDown(() async => root.delete(recursive: true));
  test('V102 offline topic uses the same twenty-word pages for thirteen and twenty-three words', () async {
    final api = ApiClient(
      tokenStorage: MemoryTokenStore()
        ..accessToken = 'synthetic'
        ..refreshToken = 'synthetic',
      client: MockClient((_) async => throw http.ClientException('offline')),
    );
    addTearDown(api.dispose);
    final service = LearningService(client: api, offlineStore: store);
    for (final count in [13, 23]) {
      await store.saveTopic(
        offlineOwner('account'),
        'v102-$count',
        {'name': 'V102'},
        List.generate(
          count,
          (i) => {'_id': 'w-$i', 'word': 'Word $i', 'stage': 'LEARNING'},
        ),
        [],
      );
      final first = await service.topic('v102-$count');
      expect(first.items.length, count > 20 ? 20 : count);
      expect(first.pageSize, 20);
      expect(first.pages, (count / 20).ceil());
      if (count > 20) {
        expect((await service.topic('v102-$count', page: 2)).items.length, 3);
      }
    }
  });
  test(
    'camera template loads from disk and its result stays provisional',
    () async {
      final url = '/sign-media/tpl/${'d' * 64}.json';
      store = OfflineTopicStore(directory: root, maxBytes: 1024 * 1024);
      await store.initialize();
      final packed = await File(
        'apps/website/lib/sign-practice/__fixtures__/d1-packed.json',
      ).readAsBytes();
      await store.saveAsset(
        offlineAssetUrl(url),
        packed,
        revision: jsonEncode(['v1', null]),
      );
      final base = FixtureLearning();
      final service = OfflinePracticeService(
        owner: offlineOwner('account'),
        store: store,
        base: base,
        policy: await base.getCameraPolicy(),
      );
      expect(
        (await service.getSignTemplate(
          SignTemplateRef(status: 'READY', url: url, version: 'v1'),
        )).usable,
        isTrue,
      );
      final verdict = await service.postCameraAttempt('topic', {
        'attemptId': 'attempt_123',
        'entryId': 'entry',
        'score': .8,
        'outcome': 'PASS',
      });
      expect(verdict.passed, isTrue);
      expect(verdict.unlocked, isFalse);
      expect(store.pending(offlineOwner('account')), hasLength(1));
    },
  );
  test('camera gates sync in lesson order before practice and conflicts retain the queue', () async {
    await store.saveTopic(offlineOwner('account'), 'topic', {}, [
      {'_id': 'first'},
      {'_id': 'second'},
    ], []);
    const path = '/learning/topics/topic/camera-attempts';
    await store.enqueue(
      offlineOwner('account'),
      'practice_1',
      '/learning/topics/topic/practice-results',
      {},
    );
    await store.enqueue(offlineOwner('account'), 'attempt_2', path, {
      'entryId': 'second',
    });
    await store.enqueue(offlineOwner('account'), 'attempt_1', path, {
      'entryId': 'first',
    });
    final sent = <String>[];
    await expectLater(
      store.sync(offlineOwner('account'), (path, body) async {
        sent.add(body['entryId'] as String? ?? 'practice');
        if (sent.length == 2) {
          throw ApiException(message: 'revision conflict', statusCode: 409);
        }
      }),
      throwsA(isA<ApiException>()),
    );
    expect(sent, ['first', 'second']);
    expect(store.pending(offlineOwner('account')), hasLength(2));
    expect(
      store
          .pending(offlineOwner('account'))
          .where((e) => e['conflict'] == true),
      hasLength(1),
    );
    await expectLater(
      store.enqueue(offlineOwner('account'), 'attempt_2', path, {
        'entryId': 'different',
      }),
      throwsStateError,
    );
    await store.discardConflict('other-owner', 'attempt_2');
    expect(store.pending(offlineOwner('account')), hasLength(2));
    await store.discardConflict(offlineOwner('account'), 'attempt_2');
    await store.sync(offlineOwner('account'), (_, _) async {});
    expect(store.pending(offlineOwner('account')), isEmpty);
  });
  test('download cancel resumes at file boundaries and revision reuses immutable assets', () async {
    final calls = <String>[];
    final source = FixtureLearning();
    final downloader = OfflineTopicDownload(
      store: store,
      client: MockClient((r) async {
        calls.add(r.url.path);
        return http.Response.bytes(
          r.url.path.endsWith('.json') ? utf8.encode('{}') : [1, 2, 3],
          200,
        );
      }),
    );
    // The fixture's assets exceed the tiny eviction-test cap.
    store = OfflineTopicStore(directory: root, maxBytes: 100);
    await store.initialize();
    final download = OfflineTopicDownload(
      store: store,
      client: downloader.client,
    );
    void cancel() {
      if (download.completed == 1) download.cancel();
    }

    download.addListener(cancel);
    await download.download(
      source,
      offlineOwner('account'),
      'topic',
      wifiOnly: false,
    );
    expect(download.cancelled, isTrue);
    expect(store.topics(offlineOwner('account')), isEmpty);
    download.removeListener(cancel);
    await download.download(
      source,
      offlineOwner('account'),
      'topic',
      wifiOnly: false,
    );
    expect(download.error, isNull);
    expect(calls.where((p) => p.endsWith('.mp4')), hasLength(1));
    expect(calls.any((p) => p.endsWith('-1.jpg')), isTrue);
    expect(calls.any((p) => p.contains('/tpl/')), isTrue);
    final before = (await store.topic(
      offlineOwner('account'),
      'topic',
    ))!['revision'];
    source.revision++;
    await download.download(
      source,
      offlineOwner('account'),
      'topic',
      wifiOnly: false,
    );
    expect(
      (await store.topic(offlineOwner('account'), 'topic'))!['revision'],
      isNot(before),
    );
    expect(calls, hasLength(3));
    await store
        .assetFile(offlineAssetUrl('/sign-media/${'a' * 64}.mp4'))
        .writeAsBytes([3, 2, 1]);
    await download.download(
      source,
      offlineOwner('account'),
      'topic',
      wifiOnly: false,
    );
    expect(download.error, isNull);
    expect(calls, hasLength(4));
  });

  test(
    'network failure serves the downloaded lesson and cached camera policy',
    () async {
      final owner = offlineOwner('account');
      await store.saveTopic(
        owner,
        'topic',
        {'name': 'Topic'},
        [
          {'_id': 'word', 'word': 'Hello', 'stage': 'LEARNING'},
        ],
        [],
        policy: {
          'enabled': true,
          'requiredForProgress': true,
          'thresholds': {'score': .5, 'quality': .8},
          'scorerVersion': 'v1',
          'bypassReasons': [],
        },
      );
      final api = ApiClient(
        tokenStorage: MemoryTokenStore()
          ..accessToken = 'synthetic'
          ..refreshToken = 'synthetic',
        client: MockClient((_) async {
          throw http.ClientException('offline');
        }),
      );
      addTearDown(api.dispose);
      final service = LearningService(client: api, offlineStore: store);
      final page = await service.topic('topic');
      expect(page.items.single['word'], 'Hello');
      expect(store.offline, isTrue);
      expect((await service.getCameraPolicy()).scorerVersion, 'v1');
      await expectLater(
        service.topic('missing'),
        throwsA(isA<NetworkException>()),
      );
    },
  );
  test('wifi-only refuses to download without a Wi-Fi interface', () async {
    final download = OfflineTopicDownload(
      store: store,
      client: MockClient((_) async => throw StateError('Must not download')),
    );
    await download.download(
      FixtureLearning(),
      offlineOwner('account'),
      'topic',
    );
    expect(download.error, contains('Wi-Fi'));
    expect(store.topics(offlineOwner('account')), isEmpty);
  });
  test('truncated transport never publishes an offline topic', () async {
    final download = OfflineTopicDownload(
      store: store,
      client: TruncatedClient(),
    );
    await download.download(
      FixtureLearning(),
      offlineOwner('account'),
      'topic',
      wifiOnly: false,
    );
    expect(download.error, isNotNull);
    expect(store.topics(offlineOwner('account')), isEmpty);
  });

  test('completed assets survive restart and corruption is rejected', () async {
    await store.saveAsset('/sign-media/a.mp4', Uint8List.fromList([1, 2, 3]));
    store = OfflineTopicStore(directory: root, maxBytes: 10);
    await store.initialize();
    expect(await store.readAsset('/sign-media/a.mp4'), [1, 2, 3]);
    await store.assetFile('/sign-media/a.mp4').writeAsBytes([3, 2, 1]);
    expect(await store.readAsset('/sign-media/a.mp4'), isNull);
  });
  test('LRU evicts complete topics without deleting queued attempts', () async {
    await store.saveAsset('a', Uint8List(6));
    await store.saveTopic(
      offlineOwner('account'),
      'one',
      {'name': 'One'},
      [],
      ['a'],
    );
    await store.enqueue(offlineOwner('account'), 'attempt_1', '/camera', {
      'score': .8,
    });
    await store.makeRoom(6);
    expect(store.topics(offlineOwner('account')), isEmpty);
    expect(store.pending(offlineOwner('account')), hasLength(1));
  });
  test('resume reuses downloaded assets and enforces byte limit', () async {
    await store.saveAsset('a', Uint8List(6));
    expect(await store.readAsset('a'), hasLength(6));
    await expectLater(store.saveAsset('b', Uint8List(11)), throwsStateError);
  });
  test(
    'queue replays stable keys after lost acknowledgement and serializes sync',
    () async {
      await store.enqueue(offlineOwner('account'), 'attempt_1', '/camera', {
        'attemptId': 'attempt_1',
      });
      await store.enqueue(offlineOwner('account'), 'attempt_1', '/camera', {
        'attemptId': 'attempt_1',
      });
      var calls = 0;
      final remoteLedger = <String>{};
      Future<void> send(String path, Map<String, dynamic> body) async {
        calls++;
        expect(body['attemptId'], 'attempt_1');
        remoteLedger.add(body['attemptId'] as String);
        if (calls == 1) throw const SocketException('lost acknowledgement');
      }

      await expectLater(
        store.sync(offlineOwner('account'), send),
        throwsA(isA<SocketException>()),
      );
      expect(store.pending(offlineOwner('account')), hasLength(1));
      await Future.wait([
        store.sync(offlineOwner('account'), send),
        store.sync(offlineOwner('account'), send),
      ]);
      expect(calls, 2);
      expect(remoteLedger, hasLength(1));
      expect(store.pending(offlineOwner('account')), isEmpty);
    },
  );
  test(
    'offline lesson is isolated by owner and detects missing media',
    () async {
      await store.saveAsset('a', Uint8List(3));
      await store.saveTopic(
        offlineOwner('account'),
        'one',
        {'name': 'One'},
        [
          {'word': 'Hello'},
        ],
        ['a'],
      );
      expect(
        (await store.topic(offlineOwner('account'), 'one'))?['words'],
        hasLength(1),
      );
      expect(await store.topic('other', 'one'), isNull);
      await store.assetFile('a').delete();
      expect(await store.topic(offlineOwner('account'), 'one'), isNull);
    },
  );
}

class FixtureLearning extends LearningService {
  int revision = 1;
  @override
  Future<CameraPolicy> getCameraPolicy() async => const CameraPolicy(
    enabled: true,
    requiredForProgress: true,
    scoreThreshold: .5,
    qualityThreshold: .8,
    scorerVersion: 'v1',
    bypassReasons: ['NO_TEMPLATE'],
  );
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async => LearningPage(
    topic: {'name': 'Topic', 'revision': revision},
    enrolled: true,
    items: [
      {
        '_id': 'a' * 24,
        'word': 'Hello',
        'videoUrl': '/sign-media/${'a' * 64}.mp4',
        'imageUrls': ['/sign-media/${'b' * 64}-1.jpg'],
        'signTemplate': {
          'status': 'READY',
          'url': '/sign-media/tpl/${'c' * 64}.json',
          'version': 'v1',
        },
      },
    ],
  );
}

class TruncatedClient extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async =>
      http.StreamedResponse(Stream.value([1, 2]), 200, contentLength: 3);
}
