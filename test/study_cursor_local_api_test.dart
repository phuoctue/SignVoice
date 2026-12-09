import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_config.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';
import 'package:sign_voice/services/learning/study_cursor.dart';

import 'auth_fixtures.dart' show MemoryTokenStore;

class _LocalHttp extends HttpOverrides {}

class _RecordingClient extends http.BaseClient {
  final http.Client delegate = IOClient();
  final requests = <String>[];
  bool offline = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    requests.add(
      '${request.method} ${request.url.path}${request.url.hasQuery ? '?${request.url.query}' : ''}',
    );
    if (offline) throw const SocketException('QA offline');
    return delegate.send(request);
  }

  @override
  void close() => delegate.close();
}

void main() {
  const configPath = String.fromEnvironment('RESUME_QA_CONFIG');
  test(
    'web to Flutter word21/current20, Flutter to web word22, offline and account isolation',
    () async {
      await HttpOverrides.runWithHttpOverrides(() async {
        final config = jsonDecode(File(configPath).readAsStringSync()) as Map;
        final origin = Uri.parse(ApiConfig.baseUrl);
        expect(origin.scheme, 'http');
        expect(origin.host, '127.0.0.1');
        SharedPreferences.setMockInitialValues({});
        final directory = await Directory.systemTemp.createTemp(
          'signvoice-resume-flutter-',
        );
        final transport = _RecordingClient();
        final tokens = MemoryTokenStore()
          ..accessToken = config['accessToken'] as String;
        final api = ApiClient(client: transport, tokenStorage: tokens);
        final service = LearningService(
          client: api,
          offlineStore: OfflineTopicStore(directory: directory),
        );
        final topic = config['topicId'] as String;
        final ids = (config['ids'] as List).cast<String>();
        try {
          final sync = StudyCursorSync(service, topic);
          final cursor = await sync.load();
          expect(cursor?.entryId, ids[20]);
          expect(cursor?.version, 1);
          expect(cursor?.ordinal, 21);
          expect(cursor?.pageSize, 20);
          final page = await service.topic(topic, page: cursor!.page);
          expect(page.items.first['_id'], ids[20]);
          expect(
            transport.requests.where(
              (r) => RegExp(r'/topics/[^/]+\?').hasMatch(r),
            ),
            hasLength(1),
          );

          transport.offline = true;
          await sync.save(ids[21]);
          expect(sync.status, contains('đồng bộ'));
          expect(sync.current?.version, 1);
          transport.offline = false;
          await sync.save(ids[21]);
          expect(sync.current?.entryId, ids[21]);
          expect(sync.current?.version, 2);
          sync.dispose();

          // A real stale writer receives the latest cursor and requires a choice.
          await expectLater(
            service.saveStudyCursor(topic, ids[22], 1),
            throwsA(
              isA<ApiException>()
                  .having((e) => e.code, 'code', 'CURSOR_CONFLICT')
                  .having((e) => e.statusCode, 'status', 409),
            ),
          );
          final reloaded = StudyCursorSync(service, topic);
          expect((await reloaded.load())?.entryId, ids[21]);
          reloaded.dispose();

          api.beginAuthentication();
          tokens.accessToken = config['otherAccessToken'] as String;
          await expectLater(
            service.studyCursor(topic),
            throwsA(
              isA<ApiException>().having((e) => e.statusCode, 'status', 404),
            ),
          );
          expect(service.cachedTopic(topic, page: 2, stage: 'ALL'), isNull);
          tokens.accessToken = null;
          api.beginAuthentication();
          await expectLater(
            service.studyCursor(topic),
            throwsA(
              isA<ApiException>().having((e) => e.statusCode, 'status', 401),
            ),
          );
          // Only cursor PATCHes were issued; browsing sends no completion/score writes.
          expect(
            transport.requests.where(
              (r) => !r.startsWith('GET ') && !r.contains('/cursor'),
            ),
            isEmpty,
          );
        } finally {
          transport.close();
          await directory.delete(recursive: true);
        }
      }, _LocalHttp());
    },
    skip: configPath.isEmpty
        ? 'Run apps/website/e2e/resume-acceptance.cjs with the disposable local API'
        : false,
  );
}
