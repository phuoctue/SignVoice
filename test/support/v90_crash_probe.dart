import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_config.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/storage/secure_token_storage.dart';

late Directory root;
late String checkpoint;
bool armed = false;

void killAt(String point) {
  if (!armed || checkpoint != point) return;
  File('${root.path}/checkpoint.json')
      .writeAsStringSync(jsonEncode({'pid': pid, 'point': point}), flush: true);
  Process.killPid(pid);
  while (true) {
    sleep(const Duration(milliseconds: 10));
  }
}

class ProbeTokens extends SecureTokenStorage {
  @override
  Future<bool> isAuthenticated() {
    killAt('authentication-check');
    return super.isAuthenticated();
  }

  @override
  Future<String?> getAccessToken() {
    killAt('access-token');
    return super.getAccessToken();
  }

  @override
  Future<String?> getUserId() {
    killAt('owner-read');
    return super.getUserId();
  }

  @override
  Future<void> clearAll() {
    killAt('credentials-clear');
    return super.clearAll();
  }
}

class ProbeApi extends ApiClient {
  ProbeApi({required super.tokenStorage, required super.client});
  @override
  Future<void> writeSession(int epoch, Future<void> Function() operation) {
    if (epoch > 0) killAt('session-write');
    return super.writeSession(epoch, operation);
  }
}

class ProbeStore extends OfflineTopicStore {
  ProbeStore({required super.directory});
  int initializations = 0;
  @override
  Future<void> initialize({bool purgeWithoutSession = false}) {
    if (armed) killAt('initialize-${++initializations}');
    return super.initialize(purgeWithoutSession: purgeWithoutSession);
  }

  @override
  Future<void> recoverPurges() async {
    killAt('recover-purges');
    await super.recoverPurges();
    killAt('purge-complete');
  }
}

class ProbeFile implements File {
  ProbeFile(this.file);
  final File file;
  @override
  Future<File> writeAsString(
    String contents, {
    FileMode mode = FileMode.write,
    Encoding encoding = utf8,
    bool flush = false,
  }) {
    killAt('manifest-write');
    return file.writeAsString(
      contents,
      mode: mode,
      encoding: encoding,
      flush: flush,
    );
  }

  @override
  Future<File> rename(String newPath) {
    killAt('manifest-rename');
    return file.rename(newPath);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnsupportedError('${invocation.memberName}');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('native logout crash probe', () async {
    root = Directory(Platform.environment['V90_ROOT']!);
    checkpoint = Platform.environment['V90_POINT']!;
    final seed = Platform.environment['V90_MODE'] == 'seed';
    // Replay unchanged platform storage from the killed process, as in V89.
    SharedPreferences.setMockInitialValues({ApiConfig.userIdKey: 'alice'});
    FlutterSecureStorage.setMockInitialValues({
      ApiConfig.accessTokenKey: 'old',
      ApiConfig.refreshTokenKey: 'old-r',
    });
    final tokens = ProbeTokens();
    final entered = Completer<void>();
    final release = Completer<http.Response>();
    final api = ProbeApi(
      tokenStorage: tokens,
      client: MockClient((request) async {
        if (request.url.path.endsWith('/refresh')) {
          entered.complete();
          return release.future;
        }
        killAt('logout-http');
        return http.Response('{"success":true}', 200);
      }),
    );
    final store = ProbeStore(directory: Directory('${root.path}/store'));
    LearningService(client: api, offlineStore: store);
    final alice = offlineOwner('alice');
    if (seed) {
      await store.saveAsset('private-asset', Uint8List.fromList([1, 2, 3]));
      await store.saveTopic(
        alice,
        'private',
        {'secret': 'alice'},
        [],
        ['private-asset'],
      );
      await store.enqueue(alice, 'progress', '/practice', {});
      final refresh = api.refreshToken();
      await entered.future;
      armed = true;
      await IOOverrides.runZoned(
        () async {
          final logout = api.logout();
          killAt('refresh-pending');
          release.complete(
            http.Response(
              jsonEncode({
                'success': true,
                'data': {
                  'accessToken': 'rotated',
                  'refreshToken': 'rotated-r',
                  'user': {'id': 'alice'},
                },
              }),
              200,
            ),
          );
          await refresh;
          expect(await api.authenticatedOfflineOwner(), isNull);
          expect(store.topics(alice), isEmpty);
          await logout;
          killAt('completed');
        },
        createFile: (path) {
          final file = Zone.root.run(() => File(path));
          return path.endsWith('index.next') ? ProbeFile(file) : file;
        },
      );
      fail('Requested checkpoint was never reached: $checkpoint');
    } else {
      await store.initialize();
      expect(store.topics(alice), isEmpty);
      expect(store.pending(alice), isEmpty);
      expect(await store.readAsset('private-asset'), isNull);
      expect(await store.topic(alice, 'private'), isNull);
      expect(store.topics(offlineOwner('bob')), isEmpty);
      expect(store.pending(offlineOwner('bob')), isEmpty);
      final disk = jsonDecode(
        await File('${root.path}/store/index.json').readAsString(),
      );
      expect(disk['topics'], isEmpty);
      expect(disk['queue'], isEmpty);
      expect(store.hasPendingPurge, isFalse);
    }
    api.dispose();
    store.dispose();
  });
}
