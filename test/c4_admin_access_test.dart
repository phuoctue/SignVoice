import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/models/user_model.dart';

import 'auth_fixtures.dart';
import 'admin_workspace_test.dart' show pumpApp;

void main() {
  testWidgets('custom USER editor opens dictionary without publish permission', (tester) async {
    final user = testUser().copyWith(customRoleId: 'editor', permissions: [
      'dictionary:read', 'dictionary:write', 'categories:read',
    ]);
    expect(user.isStaff, true);
    expect(user.isAdmin, false);
    expect(user.hasPermission('content:publish'), false);
    await pumpApp(tester, user: user, screen: '/admin/dictionary');
    expect(find.byTooltip('Thêm mục từ'), findsOneWidget);
    await tester.tap(find.byTooltip('Thêm mục từ'));
    await tester.pumpAndSettle();
    expect(find.text('Đã xuất bản'), findsNothing);
    expect(find.text('Bản nháp'), findsOneWidget);
  });
  testWidgets('USER can open admin from profile and retry denied route', (
    tester,
  ) async {
    await pumpApp(tester, user: testUser(role: UserRole.user));
    final entry = find.text('Khu vực quản trị');
    await tester.scrollUntilVisible(
      entry,
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(find.textContaining('Bạn không có quyền'), findsOneWidget);
    expect(find.text('403'), findsOneWidget);
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Bạn không có quyền'), findsOneWidget);
    expect(find.text('Quay lại'), findsOneWidget);
  });
}
