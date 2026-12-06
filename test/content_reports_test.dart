import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/screens/admin/content_reports_section.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/widgets/content_report_button.dart';

class ReportsFixture extends AdminWorkspaceService {
  String status = 'OPEN';
  String note = '';
  bool fail = false;
  @override
  Future<AdminRecord> contentReports({
    int page = 1,
    String status = 'OPEN',
    String search = '',
  }) async {
    if (fail) throw StateError('Fixture failure');
    final items = status.isEmpty || status == this.status
        ? [
            <String, dynamic>{
              '_id': 'a' * 24,
              'entryId': 'b' * 24,
              'entryTitle': 'Mục từ đã xóa',
              'entryDeleted': true,
              'status': this.status,
              'reason': 'OTHER',
              'description': 'QA mô tả',
              'reporter': {'displayName': 'QA'},
              'handlerName': null,
              'handledAt': null,
              'resolutionNote': note,
            },
          ]
        : [];
    return {'items': items, 'total': items.length};
  }

  @override
  Future<void> updateContentReport(
    String id,
    String status,
    String expectedStatus,
    String note,
  ) async {
    if (expectedStatus != this.status) throw StateError('Conflict');
    this.status = status;
    this.note = note;
  }
}

void main() {
  testWidgets(
    '390 dark reports: detail, required resolution note, status filter and retry',
    (tester) async {
      tester.view.resetPhysicalSize();
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final service = ReportsFixture();
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: ContentReportsSection(service: service),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Mục từ đã xóa'), findsOneWidget);
      await tester.tap(find.text('Mục từ đã xóa'));
      await tester.pumpAndSettle();
      expect(find.text('Người gửi: QA'), findsWidgets);
      expect(find.text('Xem / sửa mục từ liên quan'), findsNothing);
      final resolve = find.widgetWithText(TextButton, 'Đã xử lý');
      expect(tester.widget<TextButton>(resolve).onPressed, isNull);
      await tester.enterText(find.byType(TextField).last, 'Đã kiểm tra');
      await tester.pump();
      await tester.tap(resolve);
      await tester.pumpAndSettle();
      expect(service.status, 'RESOLVED');
      expect(service.note, 'Đã kiểm tra');
      expect(find.text('Chưa có báo cáo phù hợp.'), findsOneWidget);
      await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'Đã xử lý'));
      await tester.tap(find.widgetWithText(ChoiceChip, 'Đã xử lý'));
      await tester.pumpAndSettle();
      expect(find.text('Mục từ đã xóa'), findsOneWidget);
      service.fail = true;
      await tester.tap(find.byTooltip('Làm mới / Thử lại'));
      await tester.pumpAndSettle();
      expect(
        find.text('Chưa thực hiện được yêu cầu. Vui lòng thử lại.'),
        findsOneWidget,
      );
      service.fail = false;
      await tester.tap(find.byTooltip('Làm mới / Thử lại'));
      await tester.pumpAndSettle();
      expect(
        find.text('Chưa thực hiện được yêu cầu. Vui lòng thử lại.'),
        findsNothing,
      );
      expect(find.text('Mục từ đã xóa'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'learner report form exposes Vietnamese reasons and requires OTHER text',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ContentReportButton(entryId: 'aaaaaaaaaaaaaaaaaaaaaaaa'),
          ),
        ),
      );
      await tester.tap(find.text('Báo cáo nội dung'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Lý do khác').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Gửi báo cáo'));
      await tester.pump();
      expect(find.text('Vui lòng nhập mô tả.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
