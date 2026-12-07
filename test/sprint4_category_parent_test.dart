import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/testing.dart';
import 'package:sign_voice/screens/admin/admin_ui.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/staff/staff_workspace_service.dart';

import 'admin_workspace_test.dart'
    show basicHandler, pumpApp, response, serviceFor;
import 'auth_fixtures.dart' show MemoryTokenStore;

void main() {
  testWidgets('category editor saves the selected parent', (tester) async {
    AdminRecord? saved;
    final service = serviceFor((request) async {
      if (request.method == 'POST') {
        saved = Map<String, dynamic>.from(jsonDecode(request.body));
        return response({
          ...saved!,
          '_id': 'bbbbbbbbbbbbbbbbbbbbbbbb',
        }, code: 201);
      }
      return basicHandler(request);
    });
    await pumpApp(tester, screen: '/admin/categories', service: service);
    await tester.tap(find.byTooltip('Thêm mới'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Tên danh mục'),
      'Danh mục con',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Slug'),
      'danh-muc-con',
    );
    final parent = find.byWidgetPredicate(
      (widget) => widget is AdminSelectField && widget.label == 'Danh mục cha',
    );
    await tester.ensureVisible(parent);
    await tester.tap(parent);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Chào hỏi').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Lưu thay đổi'));
    await tester.tap(find.text('Lưu thay đổi'));
    await tester.pumpAndSettle();
    expect(saved?['parentId'], '123123123123123123123123');
    expect(tester.takeException(), isNull);
  });

  test(
    'hiding a published entry uses the archive update and preserves its reason',
    () async {
      String? method, path;
      Map<String, dynamic>? body;
      final client = ApiClient(
        client: MockClient((request) async {
          method = request.method;
          path = request.url.path;
          body = Map<String, dynamic>.from(jsonDecode(request.body));
          return response({});
        }),
        tokenStorage: MemoryTokenStore(),
      );
      await StaffWorkspaceService(apiClient: client)
          .moderate('a' * 24, reason: 'Nội dung cần ẩn', hide: true);
      expect(method, 'PATCH');
      expect(path, endsWith('/staff/content/${'a' * 24}'));
      expect(body, {
        'status': 'ARCHIVED',
        'rejectionReason': 'Nội dung cần ẩn',
      });
    },
  );
}
