import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/screens/admin/admin_ui.dart';
import 'package:sign_voice/screens/admin/admin_media_preview.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/staff/staff_workspace_service.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/models/user_model.dart';

import 'auth_fixtures.dart';

import 'admin_workspace_test.dart'
    show pumpApp, serviceFor, basicHandler, response;
import 'toast_fixtures.dart';

class F3StaffService extends StaffWorkspaceService {
  String? reason;
  @override
  Future<AdminPageData> page(
    String resource, {
    int page = 1,
    String search = '',
    String? status,
  }) async => const AdminPageData(
    [
      {'_id': 'aaaaaaaaaaaaaaaaaaaaaaaa', 'word': 'F3 word', 'status': 'DRAFT'},
    ],
    1,
    1,
    1,
  );
  @override
  Future<AdminRecord> detail(String resource, String id) async => {
    '_id': id,
    'word': 'F3 word',
    'status': 'DRAFT',
    'definition': 'A greeting',
    'instructionText': 'Raise hand',
    if (reason != null) ...{
      'moderationDecision': 'REJECTED',
      'rejectionReason': reason,
      'contentReview': {
        'reviewedBy': {'displayName': 'QA moderator'},
        'reviewedAt': '2026-12-06T00:00:00Z',
      },
    },
  };
  @override
  Future<void> moderate(String id, {String? reason, bool hide = false}) async {
    this.reason = reason;
  }
}

void main() {
  testWidgets(
    'staff list opens safely and rejection requires a reason then shows handler',
    (tester) async {
      final auth = AuthProvider(
        authService: FakeAuthService(
          restoredUser: testUser(role: UserRole.admin),
        ),
      );
      await auth.initialize();
      addTearDown(auth.dispose);
      final staff = F3StaffService();
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: '/staff/content',
          state: AppState(),
          auth: auth,
          staffService: staff,
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('F3 word'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Từ chối / trả về bản nháp'));
      await tester.tap(find.text('Từ chối / trả về bản nháp'));
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(find.byType(TextField)).maxLength, 500);
      await tester.tap(find.text('Xác nhận'));
      await tester.pump();
      expect(staff.reason, isNull);
      await tester.enterText(find.byType(TextField), 'Needs clearer video');
      await tester.tap(find.text('Xác nhận'));
      await tester.pumpAndSettle();
      expect(staff.reason, 'Needs clearer video');
      expect(find.textContaining('QA moderator'), findsOneWidget);
      expect(find.text('Lý do: Needs clearer video'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('account role filter passes custom role to the paginated list', (
    tester,
  ) async {
    final queries = <Map<String, String>>[];
    final service = serviceFor((request) async {
      if (request.url.path.endsWith('/users')) {
        queries.add(request.url.queryParameters);
      }
      return basicHandler(request);
    });
    await pumpApp(tester, screen: '/admin/users', service: service);
    final role = find.widgetWithText(AdminSelectField, 'Vai trò');
    expect(role, findsOneWidget);
    await tester.tap(role);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Biên tập viên').last);
    await tester.pumpAndSettle();
    expect(queries.last['customRoleId'], 'abcabcabcabcabcabcabcabc');
    expect(queries.last['page'], '1');
  });
  testWidgets(
    'dictionary editor saves optional instruction goal and social usage',
    (tester) async {
      Map<String, dynamic>? body;
      final service = serviceFor((request) async {
        if (request.method == 'POST') {
          body = jsonDecode(request.body) as Map<String, dynamic>;
          return response({}, code: 201);
        }
        return basicHandler(request);
      });
      await pumpApp(tester, screen: '/admin/dictionary', service: service);
      await tester.tap(find.byTooltip('Thêm mục từ'));
      await tester.pumpAndSettle();
      for (final entry in {
        'Từ / cụm từ': 'Xin chào',
        'Định nghĩa': 'Lời chào hỏi',
        'URL video ký hiệu': 'https://example.org/a.mp4',
        'Hướng dẫn thực hiện': 'Raise hand',
        'Mục tiêu học tập': 'Greeting',
        'Tình huống sử dụng xã hội': 'With friends',
      }.entries) {
        final field = find.widgetWithText(TextFormField, entry.key);
        await tester.ensureVisible(field);
        await tester.enterText(field, entry.value);
      }
      await tester.ensureVisible(find.text('Lưu và thêm từ khác'));
      final preview = tester.widget<AdminMediaPreview>(find.byType(AdminMediaPreview));
      preview.onVideoError!(preview.video.text, false);
      await tester.pump();
      await tester.tap(find.text('Lưu và thêm từ khác'));
      await tester.pumpAndSettle();
      expect(body?['instructionText'], 'Raise hand');
      expect(body?['learningGoal'], 'Greeting');
      expect(body?['socialUse'], 'With friends');
      for (final label in [
        'Hướng dẫn thực hiện',
        'Mục tiêu học tập',
        'Tình huống sử dụng xã hội',
      ]) {
        final field = tester.widget<TextFormField>(
          find.widgetWithText(TextFormField, label),
        );
        expect(field.controller!.text, isEmpty);
        expect(
          tester
              .widget<TextField>(
                find.descendant(
                  of: find.widgetWithText(TextFormField, label),
                  matching: find.byType(TextField),
                ),
              )
              .maxLength,
          2000,
        );
      }
      await dismissTestToasts(tester);
    },
  );
}
