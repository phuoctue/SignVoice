import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';

final class _HostIO extends IOOverrides {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'session end without retained identity wipes the implicit default store',
    () async {
      SharedPreferences.setMockInitialValues({'user_id': 'alice'});
      FlutterSecureStorage.setMockInitialValues({});
      final tokens = SecureTokenStorage();
      await tokens.saveTokens(
        accessToken: 'synthetic',
        refreshToken: 'synthetic',
      );
      final api = ApiClient(
        tokenStorage: tokens,
        client: MockClient((_) async => http.Response('{}', 200)),
      );
      addTearDown(api.dispose);
      LearningService(client: api);
      final store = OfflineTopicStore.instance;
      expect(
        store.directory.parent.absolute.uri.normalizePath(),
        isNot(_HostIO().getSystemTempDirectory().absolute.uri.normalizePath()),
        reason: 'implicit stores must be isolated from the host shared TEMP',
      );
      final owner = offlineOwner('alice');
      await store.saveTopic(owner, 'private', {'secret': 'alice'}, [], []);
      await store.enqueue(owner, 'result', '/practice', {'secret': 'alice'});
      expect(await store.topic(owner, 'private'), isNotNull);
      expect(store.pending(owner), hasLength(1));
      await (await SharedPreferences.getInstance()).remove('user_id');
      await api.clearSession();
      final manifest = jsonDecode(
        await File('${store.directory.path}/index.json').readAsString(),
      );
      expect(manifest['topics'], isEmpty);
      expect(manifest['queue'], isEmpty);
      expect(manifest['assets'], isEmpty);
      expect(store.hasPendingPurge, isFalse);
      expect(await tokens.getAccessToken(), isNull);
      final restarted = OfflineTopicStore(directory: store.directory);
      await restarted.initialize();
      expect(await restarted.topic(owner, 'private'), isNull);
      expect(restarted.pending(owner), isEmpty);
    },
  );
}
