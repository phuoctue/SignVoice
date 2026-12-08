import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/screens/admin/admin_media_preview.dart';
import 'package:sign_voice/screens/admin/content_reports_section.dart';
import 'package:sign_voice/screens/staff/staff_workspace_screen.dart';
import 'package:sign_voice/widgets/ui.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/services/staff/staff_workspace_service.dart';
import 'auth_fixtures.dart';
import 'admin_workspace_test.dart' show pumpApp, serviceFor, response, basicHandler;

class F6StaffService extends StaffWorkspaceService {
  @override
  Future<Map<String, dynamic>> detail(String resource, String id) async => {'_id': id, 'word': 'F6 QA', 'status': 'DRAFT', 'createdBy': {'displayName': 'F6 Creator'}, 'createdAt': '2026-12-05T00:00:00Z', 'lastModifiedBy': {'displayName': 'F6 Editor'}};
}

void main() {
  testWidgets('native reports keep search, status and page when returning from the reported entry', (tester) async {
    final auth = await authenticatedProvider(role: UserRole.admin);
    final service = serviceFor((request) async {
      if (request.url.path.endsWith('/staff/reports')) {
        return response({'items': [{'_id': 'b' * 24, 'entryId': 'a' * 24, 'entryTitle': 'F6 Report', 'entryDeleted': false, 'status': 'OPEN', 'reason': 'OTHER', 'description': 'QA', 'reporter': {'displayName': 'QA'}, 'resolutionNote': ''}], 'total': 41});
      }
      return basicHandler(request);
    });
    await tester.pumpWidget(SignVoiceApp(initialScreen: 'admin', auth: auth, state: AppState(), adminService: service, staffService: F6StaffService()));
    await tester.pumpAndSettle();
    final reports = find.byType(ContentReportsSection);
    await tester.scrollUntilVisible(reports, 200, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    final all = find.descendant(of: reports, matching: find.widgetWithText(ChoiceChip, 'Tất cả'));
    await tester.ensureVisible(all);
    await tester.tap(all);
    await tester.pumpAndSettle();
    final search = find.widgetWithText(TextField, 'Tìm theo mục từ');
    await tester.enterText(search, 'F6');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    final next = find.descendant(of: reports, matching: find.widgetWithText(TextButton, 'Sau'));
    await tester.ensureVisible(next);
    await tester.tap(next);
    await tester.pumpAndSettle();
    await Scrollable.ensureVisible(tester.element(find.text('F6 Report')), alignment: .5);
    await tester.pumpAndSettle();
    await tester.tap(find.text('F6 Report'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xem / sửa mục từ liên quan'));
    await tester.pumpAndSettle();
    final detail = find.byType(StaffWorkspaceScreen);
    Navigator.of(tester.element(detail)).pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đóng'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(search).controller!.text, 'F6');
    expect(tester.widget<ChoiceChip>(all).selected, isTrue);
    expect(find.text('Trang 2 · 41 báo cáo'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    auth.dispose();
  });
  testWidgets('closed account login route explains retained data', (tester) async {
    final auth = AuthProvider(authService: FakeAuthService());
    await auth.initialize();
    await tester.pumpWidget(SignVoiceApp(initialScreen: 'S05?reason=account-deleted', auth: auth, state: AppState()));
    await tester.pumpAndSettle();
    expect(find.text('Tài khoản đã được đóng. Dữ liệu vẫn được giữ.'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Đăng nhập'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    auth.dispose();
  });
  testWidgets('dictionary editor blocks saving after preview error and resets for a changed URL', (tester) async {
    await pumpApp(tester, screen: '/admin/dictionary');
    await tester.tap(find.byTooltip('Thêm mục từ'));
    await tester.pumpAndSettle();
    final preview = tester.widget<AdminMediaPreview>(find.byType(AdminMediaPreview));
    preview.video.text = 'https://example.com/broken.mp4';
    preview.onVideoError!(preview.video.text, true);
    await tester.pump();
    AppButton save() => tester.widget<AppButton>(find.widgetWithText(AppButton, 'Tạo mới'));
    expect(save().onPressed, isNull);
    await tester.enterText(find.byKey(const ValueKey('admin-field-videoUrl')), 'https://example.com/good.mp4');
    await tester.pump();
    expect(save().onPressed, isNull, reason: 'A changed URL must finish its own preview before saving');
    final current = tester.widget<AdminMediaPreview>(find.byType(AdminMediaPreview));
    current.onVideoError!(current.video.text, false);
    await tester.pump();
    expect(save().onPressed, isNotNull);
    await tester.enterText(find.byKey(const ValueKey('admin-field-videoUrl')), 'https://example.com/broken.mp4');
    await tester.pump();
    preview.onVideoError!('https://example.com/broken.mp4', false);
    current.onVideoError!('https://example.com/good.mp4', false);
    await tester.pump();
    expect(save().onPressed, isNull, reason: 'Stale callbacks cannot validate a later generation, including A-B-A');
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });
  testWidgets('moderation names creator without calling last editor the decision handler', (tester) async {
    final auth = await authenticatedProvider(role: UserRole.admin);
    await tester.pumpWidget(SignVoiceApp(initialScreen: '/staff/content/${'a' * 24}', auth: auth, state: AppState(), staffService: F6StaffService()));
    await tester.pumpAndSettle();
    expect(find.text('Người tạo: F6 Creator'), findsOneWidget);
    expect(find.text('Ngày tạo: 2026-12-05T00:00:00Z'), findsOneWidget);
    expect(find.text('Người xử lý: Chưa có quyết định'), findsOneWidget);
    expect(find.textContaining('Người xử lý: F6 Editor'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
    auth.dispose();
  });
}
