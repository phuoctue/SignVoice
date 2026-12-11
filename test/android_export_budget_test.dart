import 'package:sign_voice/services/user/data_export.dart';

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';
import 'package:http/testing.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/profile/account_data_actions.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/user/user_data_service.dart';

import 'auth_fixtures.dart';

class RealHttpOverrides extends HttpOverrides {}

class ExportService extends UserDataService {
  ExportService({super.apiClient});
  @override
  Future<UserBootstrap> bootstrap() async => UserBootstrap(
    profile: testUser().toJson(),
    settings: {},
    conversations: {'items': [], 'total': 0, 'page': 1, 'pages': 1},
    favorites: [],
  );
}

class ExportTransport extends http.BaseClient {
  ExportTransport(this.delay);
  final Duration delay;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    await Future<void>.delayed(delay);
    return http.StreamedResponse(
      Stream.value(utf8.encode('{"success":true,"data":{"exportVersion":2}}')),
      200,
    );
  }
}

class LocalTransport extends http.BaseClient {
  LocalTransport(this.uri);
  final Uri uri;
  final client = IOClient();
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) => client.send(
    http.AbortableRequest(
      request.method,
      uri,
      abortTrigger: request is http.Abortable ? request.abortTrigger : null,
    ),
  );
  @override
  void close() => client.close();
}

class PendingTransport extends http.BaseClient {
  final started = Completer<void>();
  final aborted = Completer<void>();
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (!request.url.path.endsWith('/users/data/export')) {
      return http.StreamedResponse(
        Stream.value(utf8.encode('{"data":{}}')),
        200,
      );
    }
    started.complete();
    if (request is http.Abortable) {
      await request.abortTrigger;
      aborted.complete();
      throw http.RequestAbortedException();
    }
    return Completer<http.StreamedResponse>().future;
  }
}

void main() {
  for (final seconds in [31, 60]) {
    testWidgets('export completes after $seconds seconds', (tester) async {
      final api = ApiClient(
        client: ExportTransport(Duration(seconds: seconds)),
        tokenStorage: MemoryTokenStore(),
      );
      addTearDown(api.dispose);
      Object? failure;
      UserRecord? result;
      UserDataService(apiClient: api).exportData().then<void>(
        (value) {
          result = value;
        },
        onError: (Object error) {
          failure = error;
        },
      );
      await tester.pump();
      await tester.pump(Duration(seconds: seconds));
      expect(failure, isNull);
      expect(result?['exportVersion'], 2);
    });
  }

  testWidgets('ordinary reads still time out at 30 seconds', (tester) async {
    final api = ApiClient(
      client: ExportTransport(const Duration(seconds: 31)),
      tokenStorage: MemoryTokenStore(),
    );
    addTearDown(api.dispose);
    final result = expectLater(
      api.get('/users/profile'),
      throwsA(isA<NetworkException>()),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 31));
    await result;
  });

  testWidgets('export deadline aborts the transport at 65 seconds', (
    tester,
  ) async {
    final transport = PendingTransport();
    final api = ApiClient(client: transport, tokenStorage: MemoryTokenStore());
    addTearDown(api.dispose);
    final result = expectLater(
      UserDataService(apiClient: api).exportData(),
      throwsA(isA<NetworkException>()),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 65));
    await result;
    expect(transport.aborted.isCompleted, isTrue);
  });

  for (final action in ['cancel', 'account', 'state-account', 'dispose']) {
    testWidgets('$action aborts export without saving or sharing JSON', (
      tester,
    ) async {
      final transport = PendingTransport();
      final api = ApiClient(
        client: transport,
        tokenStorage: MemoryTokenStore(),
      );
      final state = AppState(service: ExportService(apiClient: api))
        ..bindAccount('qa', asGuest: false);
      addTearDown(state.dispose);
      addTearDown(api.dispose);
      var files = 0;
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: AccountDataActions(
                  exportFile: (_) async {
                    files++;
                    return const DataExportResult.shared();
                  },
                  saveFile: (_) async {
                    files++;
                    return const DataExportResult.saved('/Documents/qa.json');
                  },
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Xuất dữ liệu cá nhân'));
      await tester.pump();
      expect(transport.started.isCompleted, isTrue);
      if (action == 'cancel') {
        await tester.tap(find.text('Hủy xuất dữ liệu'));
      } else if (action == 'account') {
        api.beginAuthentication();
      } else if (action == 'state-account') {
        state.bindAccount('other', asGuest: false);
      } else {
        await tester.pumpWidget(const SizedBox.shrink());
      }
      await tester.pumpAndSettle();
      expect(transport.aborted.isCompleted, isTrue);
      expect(files, 0);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  for (final failure in ['503', 'truncated', 'disconnect']) {
    testWidgets('$failure is an error and never saves partial JSON', (
      tester,
    ) async {
      final api = ApiClient(
        client: MockClient((request) async {
          if (!request.url.path.endsWith('/users/data/export')) {
            return http.Response('{"data":{"items":[]}}', 200);
          }
          if (failure == 'disconnect') {
            throw http.ClientException('disconnected');
          }
          return http.Response(
            failure == '503'
                ? '{"error":{"code":"EXPORT_UNAVAILABLE","message":"Retry"}}'
                : '{"success":true,"data":{"profile":',
            failure == '503' ? 503 : 200,
          );
        }),
        tokenStorage: MemoryTokenStore(),
      );
      final state = AppState(service: ExportService(apiClient: api))
        ..bindAccount('qa', asGuest: false);
      addTearDown(state.dispose);
      addTearDown(api.dispose);
      var files = 0;
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: AccountDataActions(
                  saveFile: (_) async {
                    files++;
                    return const DataExportResult.saved('/Documents/qa.json');
                  },
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Lưu tệp JSON'));
      await tester.pumpAndSettle();
      expect(find.text('Thử lại'), findsOneWidget);
      expect(files, 0);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  for (final mode in ['cancel', 'disconnect']) {
    test('native $mode rejects a partial loopback HTTP response', () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final received = Completer<void>();
      final closed = Completer<void>();
      Socket? responseSocket;
      server.listen((request) async {
        final socket = await request.response.detachSocket(writeHeaders: false);
        responseSocket = socket;
        const chunk = '{"success":true,"data":{"profile":';
        socket.write(
          'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n'
          'Transfer-Encoding: chunked\r\n\r\n'
          '${chunk.length.toRadixString(16)}\r\n$chunk\r\n',
        );
        await socket.flush();
        socket.listen(
          (_) {},
          onDone: () {
            if (!closed.isCompleted) closed.complete();
          },
        );
        received.complete();
        addTearDown(socket.destroy);
      });
      final transport = HttpOverrides.runWithHttpOverrides(
        () =>
            LocalTransport(Uri.parse('http://127.0.0.1:${server.port}/export')),
        RealHttpOverrides(),
      );
      final api = ApiClient(
        client: transport,
        tokenStorage: MemoryTokenStore(),
      );
      final cancel = Completer<void>();
      final result = expectLater(
        UserDataService(apiClient: api).exportData(abortTrigger: cancel.future),
        throwsA(isA<NetworkException>()),
      );
      await received.future.timeout(const Duration(seconds: 5));
      if (mode == 'cancel') {
        cancel.complete();
      } else {
        responseSocket!.destroy();
      }
      await result;
      if (mode == 'cancel') {
        await closed.future.timeout(const Duration(seconds: 5));
      }
      api.dispose();
      await server.close(force: true);
    });
  }

  test('large fixture records client buffer RSS and produces complete JSON', () async {
    final before = ProcessInfo.currentRss;
    final payload = jsonEncode({
      'success': true,
      'data': {
        'exportVersion': 2,
        'conversations': List.generate(
          20000,
          (i) => {'_id': '$i', 'content': 'x' * 512},
        ),
      },
    });
    final api = ApiClient(
      client: MockClient((_) async => http.Response(payload, 200)),
      tokenStorage: MemoryTokenStore(),
    );
    addTearDown(api.dispose);
    final data = await UserDataService(apiClient: api).exportData();
    final output = const JsonEncoder.withIndent('  ').convert(data);
    expect((jsonDecode(output)['conversations'] as List).length, 20000);
    // Diagnostic numbers are local process RSS, not Android heap certification.
    debugPrint(
      'W8_MEMORY inputBytes=${utf8.encode(payload).length} outputBytes=${utf8.encode(output).length} rssBefore=$before rssAfter=${ProcessInfo.currentRss} peakRss=${ProcessInfo.maxRss}',
    );
  });
}
