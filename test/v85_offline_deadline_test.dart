import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

// Already installed through flutter_test; no dependency change.
// ignore: depend_on_referenced_packages
import 'package:clock/clock.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';

class LeaseClock extends Stopwatch {
  Duration time = Duration.zero;
  @override
  Duration get elapsed => time;
}

http.Response sameOwnerReply() => http.Response(
  jsonEncode({
    'success': true,
    'data': {
      'accessToken':
          'header.${base64Url.encode(utf8.encode('{"userId":"alice"}')).replaceAll('=', '')}.signature',
      'refreshToken': 'new-r',
    },
  }),
  200,
);

Future<
  ({
    ApiClient api,
    OfflineTopicStore store,
    Directory root,
    SecureTokenStorage tokens,
  })
>
seed({
  Stopwatch? clock,
  required Future<http.Response> Function(http.Request) reply,
}) async {
  SharedPreferences.setMockInitialValues({});
  FlutterSecureStorage.setMockInitialValues({});
  final root = await Directory.systemTemp.createTemp('v85-deadline-');
  final tokens = SecureTokenStorage();
  await tokens.saveTokens(accessToken: 'old', refreshToken: 'r');
  await tokens.saveUserInfo(userId: 'alice', role: 'USER');
  final api = ApiClient(
    tokenStorage: tokens,
    client: MockClient(reply),
    offlineClock: clock,
  );
  final store = OfflineTopicStore(directory: root);
  LearningService(client: api, offlineStore: store);
  final owner = offlineOwner('alice');
  await store.saveAsset('private', Uint8List.fromList([1, 2, 3]));
  await store.saveTopic(owner, 'private', {'name': 'Alice'}, [], ['private']);
  await store.enqueue(owner, 'practice', '/practice', {});
  expect(await store.readAsset('private'), [1, 2, 3]);
  addTearDown(() async {
    api.dispose();
    store.dispose();
    await root.delete(recursive: true);
  });
  return (api: api, store: store, root: root, tokens: tokens);
}

Future<void> expectPurged(Directory root, SecureTokenStorage tokens) async {
  final manifest = jsonDecode(
    await File('${root.path}/index.json').readAsString(),
  );
  expect(manifest['topics'], isEmpty);
  expect(manifest['queue'], isEmpty);
  expect(manifest['assets'], isEmpty);
  expect(await tokens.getAccessToken(), isNull);
  expect(await tokens.getRefreshToken(), isNull);
}

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  final owner = offlineOwner('alice');

  // V83 probe A: a real event-loop stall, with paused/resumed notifications.
  test('read deadline enforced before overdue timer dispatch', () async {
    final entered = Completer<void>();
    final reply = Completer<http.Response>();
    final fixture = await seed(
      reply: (_) {
        entered.complete();
        return reply.future;
      },
    );
    final completion = expectLater(
      fixture.api.refreshToken(),
      throwsA(isA<ApiException>()),
    );
    await entered.future;
    binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    sleep(const Duration(seconds: 31));
    binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final visible = fixture.store.topics(owner).length;
    reply.complete(sameOwnerReply());
    await completion;
    expect(
      visible,
      0,
      reason: 'Read must deny before the overdue Timer dispatches',
    );
    expect(fixture.store.pending(owner), isEmpty);
    await expectPurged(fixture.root, fixture.tokens);
  }, timeout: const Timeout(Duration(seconds: 65)));

  // V83 probe B: completion microtasks race the undelivered deadline timer.
  test(
    'overdue refresh completion cannot cancel undelivered deadline',
    () async {
      final fixture = await seed(
        reply: (_) async {
          sleep(const Duration(seconds: 31));
          return sameOwnerReply();
        },
      );
      await expectLater(
        fixture.api.refreshToken(),
        throwsA(isA<ApiException>()),
      );
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(fixture.store.topics(owner), isEmpty);
      await expectPurged(fixture.root, fixture.tokens);
    },
    timeout: const Timeout(Duration(seconds: 65)),
  );

  for (final gate in [
    'topics',
    'pending',
    'owner',
    'session',
    'topic',
    'asset',
  ]) {
    test(
      'expired monotonic lease rejects $gate without dispatching timers',
      () async {
        final clock = LeaseClock();
        final entered = Completer<void>();
        final reply = Completer<http.Response>();
        final fixture = await seed(
          clock: clock,
          reply: (_) {
            entered.complete();
            return reply.future;
          },
        );
        final epoch = fixture.api.sessionEpoch;
        final completion = expectLater(
          fixture.api.refreshToken(),
          throwsA(isA<ApiException>()),
        );
        await entered.future;
        clock.time = const Duration(seconds: 30);
        switch (gate) {
          case 'topics':
            expect(fixture.store.topics(owner), isEmpty);
          case 'pending':
            expect(fixture.store.pending(owner), isEmpty);
          case 'owner':
            expect(await fixture.api.authenticatedOfflineOwner(), isNull);
          case 'session':
            expect(
              () => fixture.api.checkSession(epoch),
              throwsA(isA<ApiException>()),
            );
          case 'topic':
            expect(await fixture.store.topic(owner, 'private'), isNull);
          case 'asset':
            expect(await fixture.store.readAsset('private'), isNull);
        }
        reply.complete(sameOwnerReply());
        await completion;
        await expectPurged(fixture.root, fixture.tokens);
      },
    );
  }

  test(
    'late same-owner completion expires without any intervening read',
    () async {
      final clock = LeaseClock();
      final fixture = await seed(
        clock: clock,
        reply: (_) async {
          clock.time = const Duration(seconds: 31);
          return sameOwnerReply();
        },
      );
      await expectLater(
        fixture.api.refreshToken(),
        throwsA(isA<ApiException>()),
      );
      await expectPurged(fixture.root, fixture.tokens);
    },
  );

  test('wall clock jumps cannot extend the monotonic deadline', () async {
    var wallTime = DateTime.utc(2026);
    await withClock(Clock(() => wallTime), () async {
      final monotonic = LeaseClock();
      final entered = Completer<void>();
      final reply = Completer<http.Response>();
      final fixture = await seed(
        clock: monotonic,
        reply: (_) {
          entered.complete();
          return reply.future;
        },
      );
      final completion = expectLater(
        fixture.api.refreshToken(),
        throwsA(isA<ApiException>()),
      );
      await entered.future;
      monotonic.time = const Duration(seconds: 29);
      wallTime = DateTime.utc(2036);
      expect(clock.now(), wallTime);
      expect(fixture.store.topics(owner), hasLength(1));
      wallTime = DateTime.utc(2000);
      monotonic.time = const Duration(seconds: 30);
      expect(clock.now(), wallTime);
      expect(fixture.store.topics(owner), isEmpty);
      reply.complete(sameOwnerReply());
      await completion;
      await expectPurged(fixture.root, fixture.tokens);
    });
  });

  test(
    'same-owner completion before deadline preserves the existing read grant',
    () async {
      final clock = LeaseClock();
      final fixture = await seed(
        clock: clock,
        reply: (_) async {
          clock.time = const Duration(seconds: 29);
          return sameOwnerReply();
        },
      );
      await fixture.api.refreshToken();
      clock.time = const Duration(days: 1);
      expect(fixture.store.topics(owner), hasLength(1));
      expect(fixture.store.pending(owner), hasLength(1));
    },
  );

  test('expiry cleanup cannot invalidate a newly started session', () async {
    final clock = LeaseClock();
    final entered = Completer<void>();
    final reply = Completer<http.Response>();
    final fixture = await seed(
      clock: clock,
      reply: (_) {
        entered.complete();
        return reply.future;
      },
    );
    final completion = expectLater(
      fixture.api.refreshToken(),
      throwsA(isA<ApiException>()),
    );
    await entered.future;
    var restarted = false;
    fixture.store.addListener(() {
      if (restarted) return;
      restarted = true;
      final epoch = fixture.api.beginAuthentication();
      fixture.api.sessionStarted(expectedEpoch: epoch);
    });
    clock.time = const Duration(seconds: 30);
    expect(fixture.store.topics(owner), isEmpty);
    reply.complete(sameOwnerReply());
    await completion;
    expect(await fixture.tokens.getAccessToken(), 'old');
    expect(await fixture.api.authenticatedOfflineOwner(), owner);
  });

  test(
    'default store enforces expiry before LearningService is created',
    () async {
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      final tokens = SecureTokenStorage();
      await tokens.saveTokens(accessToken: 'old', refreshToken: 'r');
      await tokens.saveUserInfo(userId: 'alice', role: 'USER');
      final clock = LeaseClock();
      final entered = Completer<void>();
      final reply = Completer<http.Response>();
      final api = ApiClient(
        tokenStorage: tokens,
        offlineClock: clock,
        client: MockClient((_) {
          entered.complete();
          return reply.future;
        }),
      );
      final store = OfflineTopicStore.instance;
      await store.activateOwner(owner);
      await store.saveTopic(owner, 'private', {'name': 'Alice'}, [], []);
      addTearDown(api.dispose);
      final completion = expectLater(
        api.refreshToken(),
        throwsA(isA<ApiException>()),
      );
      await entered.future;
      clock.time = const Duration(seconds: 30);
      final visible = store.topics(owner).length;
      reply.complete(sameOwnerReply());
      await completion;
      expect(visible, 0);
      await expectPurged(store.directory, tokens);
    },
  );
}
