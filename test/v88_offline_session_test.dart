import 'dart:async';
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
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';

class PausedSessionRead extends SecureTokenStorage {
  bool pause = false;
  final entered = Completer<void>();
  final resume = Completer<void>();

  @override
  Future<String?> getRefreshToken() async {
    if (pause) {
      pause = false;
      entered.complete();
      await resume.future;
    }
    return super.getRefreshToken();
  }
}

String accessFor(String user, {int expiry = 1}) =>
    'header.${base64Url.encode(utf8.encode(jsonEncode({'sub': user, 'exp': expiry}))).replaceAll('=', '')}.signature';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory root;
  late PausedSessionRead tokens;
  late ApiClient api;
  late OfflineTopicStore store;
  final owner = offlineOwner('alice');

  Future<void> seed(Future<http.Response> Function(http.Request) reply) async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    root = await Directory.systemTemp.createTemp('v88-session-');
    tokens = PausedSessionRead();
    await tokens.saveTokens(accessToken: accessFor('alice'), refreshToken: 'r');
    await tokens.saveUserInfo(userId: 'alice', role: 'USER');
    api = ApiClient(tokenStorage: tokens, client: MockClient(reply));
    store = OfflineTopicStore(directory: root);
    LearningService(client: api, offlineStore: store);
    await store.saveTopic(owner, 'private', {'name': 'Alice'}, [], []);
    await store.enqueue(owner, 'practice', '/practice', {});
    addTearDown(() async {
      api.dispose();
      store.dispose();
      await root.delete(recursive: true);
    });
  }

  test(
    'authorization recheck keeps verified owner readable until atomic swap',
    () async {
      await seed((_) async => throw http.ClientException('offline'));
      tokens.pause = true;
      final reading = store.topic(owner, 'private');
      await tokens.entered.future;
      final visibleDuringRead = store.topics(owner).length;
      tokens.resume.complete();
      expect(await reading, isNotNull);
      expect(visibleDuringRead, 1);
      expect(store.topics(offlineOwner('bob')), isEmpty);
    },
  );

  for (final failure in [
    'network',
    'invalid',
    'other-user',
    'missing-owner',
    'malformed',
  ]) {
    test('refresh $failure signs out and durably purges owner', () async {
      final entered = Completer<void>();
      final response = Completer<http.Response>();
      await seed((_) {
        entered.complete();
        return response.future;
      });
      final result = expectLater(
        api.refreshToken(),
        throwsA(isA<ApiException>()),
      );
      await entered.future;
      expect(store.topics(owner), hasLength(1));
      if (failure == 'network') {
        response.completeError(http.ClientException('offline'));
      } else {
        response.complete(
          http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'accessToken': failure == 'malformed'
                    ? 'bad.jwt.signature'
                    : failure == 'missing-owner'
                    ? 'opaque'
                    : accessFor(failure == 'other-user' ? 'bob' : 'alice'),
                'refreshToken': 'new-r',
              },
            }),
            failure == 'invalid' ? 401 : 200,
          ),
        );
      }
      await result;
      expect(store.topics(owner), isEmpty);
      expect(store.pending(owner), isEmpty);
      expect(await tokens.getAccessToken(), isNull);
      expect(await tokens.getRefreshToken(), isNull);
      final manifest = jsonDecode(
        await File('${root.path}/index.json').readAsString(),
      );
      expect(manifest['topics'], isEmpty);
      expect(manifest['queue'], isEmpty);
      expect(api.sessionInvalidated.value, 1);
    });
  }

  test('expired persisted session reads offline and refresh during read stays authorized', () async {
    final entered = Completer<void>();
    final response = Completer<http.Response>();
    await seed((_) {
      entered.complete();
      return response.future;
    });
    final reopened = OfflineTopicStore(directory: root);
    await reopened.initialize();
    expect(reopened.topics(owner), hasLength(1));
    reopened.dispose();
    tokens.pause = true;
    final reading = store.topic(owner, 'private');
    await tokens.entered.future;
    final refreshing = api.refreshToken();
    await entered.future;
    expect(store.topics(owner), hasLength(1));
    response.complete(
      http.Response(
        jsonEncode({
          'success': true,
          'data': {
            'accessToken': accessFor('alice', expiry: 4102444800),
            'refreshToken': 'new-r',
          },
        }),
        200,
      ),
    );
    await refreshing;
    expect(store.topics(owner), hasLength(1));
    tokens.resume.complete();
    expect(await reading, isNotNull);
    expect(store.pending(owner), hasLength(1));
  });
}
