import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/api/user_error.dart';
import 'package:sign_voice/services/user/data_export_native.dart';
import 'package:sign_voice/widgets/load_error_notice.dart';
import 'package:sign_voice/features/profile/session_format.dart';
import 'package:sign_voice/features/profile/account_data_actions.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/user/user_data_service.dart';

class _PrivacyService extends UserDataService {
  bool offline = false;
  bool revoked = false;
  @override
  Future<bool> revokeSession(String id) async {
    expect(id, 'other-session');
    revoked = true;
    return false;
  }

  @override
  Future<UserRecord> exportData({Future<void>? abortTrigger}) async {
    if (offline) throw NetworkException();
    return {
      'profile': {'displayName': 'QA'},
    };
  }

  @override
  Future<List<UserRecord>> sessions() async => [
    {'deviceInfo': 'Android QA', 'current': true, 'ipAddress': '203.0.113.45'},
    if (!revoked)
      {
        '_id': 'other-session',
        'deviceInfo': 'Web QA',
        'current': false,
        'ipAddress': '198.51.100.9, 10.0.0.1',
      },
  ];
}

void main() {
  testWidgets('privacy saves JSON and revokes another own session', (
    tester,
  ) async {
    final service = _PrivacyService();
    final state = AppState(service: service)..bindAccount('qa', asGuest: false);
    addTearDown(state.dispose);
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: AccountDataActions(
                saveFile: (content) async {
                  expect(jsonDecode(content)['profile']['displayName'], 'QA');
                  return 'Đã lưu tệp JSON: /Documents/qa.json';
                },
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Lưu tệp JSON'));
    await tester.pumpAndSettle();
    expect(find.textContaining('/Documents/qa.json'), findsOneWidget);
    await tester.tap(find.text('Phiên đăng nhập'));
    await tester.pumpAndSettle();
    expect(find.text('IP: 198.51.100.xxx'), findsOneWidget);
    await tester.ensureVisible(find.text('Thu hồi').last);
    await tester.tap(find.text('Thu hồi').last);
    // The pending confirmation keeps the busy indicator animated.
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('Xác nhận'));
    await tester.pumpAndSettle();
    expect(service.revoked, true);
    expect(find.text('Web QA'), findsNothing);
    expect(find.text('Android QA'), findsOneWidget);
    expect(find.text('Đã thu hồi phiên đăng nhập.'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  test(
    'save JSON persists readable UTF-8 content and reports its location',
    () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      final directory = await Directory.systemTemp.createTemp('c4-export-');
      const channel = MethodChannel('signvoice/data-export');
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            expect(call.method, 'documentsDirectory');
            return directory.path;
          });
      addTearDown(() async {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null);
        await directory.delete(recursive: true);
      });
      final message = await saveUserData(
        '{"profile":{"displayName":"Người thử"}}',
      );
      final file = directory.listSync().single as File;
      expect(
        jsonDecode(await file.readAsString())['profile']['displayName'],
        'Người thử',
      );
      expect(message, contains(file.path));
      expect(message, contains('Đã lưu'));
    },
  );
  testWidgets(
    'privacy export shares JSON, retries offline and shows masked session IP',
    (tester) async {
      final service = _PrivacyService()..offline = true;
      final state = AppState(service: service)
        ..bindAccount('qa', asGuest: false);
      var shares = 0;
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: AccountDataActions(
                  exportFile: (content) async {
                    shares++;
                    expect(content, contains('QA'));
                    return 'Đã mở bảng chia sẻ file JSON.';
                  },
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Xuất dữ liệu cá nhân'));
      await tester.pumpAndSettle();
      expect(find.textContaining('ApiException'), findsNothing);
      expect(find.text('Thử lại'), findsOneWidget);
      service.offline = false;
      await tester.tap(find.text('Thử lại'));
      await tester.pumpAndSettle();
      expect(shares, 1);
      expect(find.textContaining('Đã mở bảng chia sẻ'), findsOneWidget);
      await tester.tap(find.text('Phiên đăng nhập'));
      await tester.pumpAndSettle();
      expect(find.textContaining('203.0.113.xxx'), findsOneWidget);
      expect(find.text('Android QA'), findsOneWidget);
      expect(find.text('Hiện tại'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      state.dispose();
    },
  );
  test('masks already masked sessions from the API', () {
    expect(maskSessionIp('203.0.113.xxx'), '203.0.113.xxx');
  });
  testWidgets('technical failures use Vietnamese and a working retry', (
    tester,
  ) async {
    for (final error in [
      NetworkException(),
      TimeoutException('http://localhost:8001'),
      ServerException(message: 'Internal server error'),
      ApiException(
        message: 'Chay_AI_Service.bat http://localhost:8080',
        code: 'AI_UNAVAILABLE',
      ),
      StateError('ApiException NETWORK_ERROR status:null'),
    ]) {
      var retries = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: LoadErrorNotice(error: error, onRetry: () => retries++),
          ),
        ),
      );
      expect(find.textContaining('ApiException'), findsNothing);
      expect(find.textContaining('8001'), findsNothing);
      expect(find.textContaining('.bat'), findsNothing);
      expect(find.textContaining('http'), findsNothing);
      await tester.tap(find.text('Thử lại'));
      expect(retries, 1);
    }
    expect(
      userError(
        ApiException(message: 'Danh mục không tồn tại.', statusCode: 400),
      ),
      'Danh mục không tồn tại.',
    );
    expect(
      userError(
        ApiException(
          message: 'Email đã được sử dụng.',
          code: 'EMAIL_IN_USE',
          statusCode: 409,
        ),
      ),
      'Email đã được sử dụng.',
    );
  });
  test(
    'export hands JSON to fake share service under a usable filename',
    () async {
      String? shared;
      final result = await exportUserData(
        '{"profile":{"name":"QA"}}',
        shareFile: (file) async {
          expect(
            file.name,
            matches(r'^signvoice-du-lieu-\d{4}-\d{2}-\d{2}\.json$'),
          );
          shared = await file.readAsString();
          await File(file.path).delete();
        },
      );
      expect(shared, '{"profile":{"name":"QA"}}');
      expect(result, contains('chia sẻ'));
    },
  );
}
