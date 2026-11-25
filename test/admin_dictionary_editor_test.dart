import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/screens/admin/admin_dashboard_screen.dart';
import 'package:sign_voice/screens/admin/admin_management_screens.dart';
import 'package:sign_voice/screens/admin/admin_media_preview.dart';
import 'package:sign_voice/screens/admin/admin_ui.dart';

import 'toast_fixtures.dart';
import 'admin_workspace_test.dart'
    show basicHandler, pumpApp, response, serviceFor;

const _entry = {
  '_id': 'aaaaaaaaaaaaaaaaaaaaaaaa',
  'word': 'Xin chào',
  'definition':
      'Lời chào hỏi thông thường dùng khi gặp nhau, mô tả rất dài '
      'để kiểm tra việc cắt bớt còn tối đa hai dòng trên màn hình hẹp của điện thoại.',
  'status': 'PUBLISHED',
  'categoryId': {'_id': '123123123123123123123123', 'name': 'Chào hỏi'},
};

void main() {
  testWidgets('dashboard has no repeated title and shows two stat columns', (
    tester,
  ) async {
    await pumpApp(tester, screen: 'admin');
    expect(find.byType(AdminDashboardScreen), findsOneWidget);
    expect(find.text('Tổng quan'), findsNothing);
    final first = tester.getTopLeft(find.text('Tài khoản').first);
    final second = tester.getTopLeft(find.text('Mục từ điển'));
    expect(second.dx, greaterThan(first.dx), reason: 'cards sit side by side');
    expect(tester.takeException(), isNull);
  });

  testWidgets('dictionary list is compact: one action row, search + filter', (
    tester,
  ) async {
    final service = serviceFor((request) async {
      if (request.url.path.endsWith('/dictionary')) {
        return response({
          'items': [_entry],
          'pagination': {'page': 1, 'pages': 1, 'total': 1},
        });
      }
      return basicHandler(request);
    });
    await pumpApp(tester, screen: '/admin/dictionary', service: service);
    final refresh = tester.getRect(find.byKey(const ValueKey('admin-refresh')));
    final add = tester.getRect(find.text('Thêm mục từ'));
    expect((refresh.center.dy - add.center.dy).abs(), lessThan(4));
    final search = tester.getRect(find.widgetWithText(TextField, 'Tìm mục từ'));
    final status = tester.getRect(find.byType(AdminSelectField));
    expect((search.top - status.top).abs(), lessThan(4));
    // Published entries do not repeat their status; actions are small icons.
    expect(find.textContaining('Đã xuất bản'), findsNothing);
    expect(find.byTooltip('Sửa'), findsOneWidget);
    expect(find.byTooltip('Xóa'), findsOneWidget);
    expect(find.byType(PopupMenuButton<String>), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'save and add another keeps category and difficulty, clears the rest and '
    'focuses the word field',
    (tester) async {
      final bodies = <Map<String, dynamic>>[];
      final service = serviceFor((request) async {
        if (request.method == 'POST') {
          bodies.add(Map<String, dynamic>.from(jsonDecode(request.body)));
          return response({}, code: 201);
        }
        return basicHandler(request);
      });
      await pumpApp(tester, screen: '/admin/dictionary', service: service);
      await tester.tap(find.text('Thêm mục từ'));
      await tester.pumpAndSettle();
      expect(find.byType(AdminEditorScreen), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Từ / cụm từ'),
        'Xin chào',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Định nghĩa'),
        'Dùng để chào hỏi.',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'URL video ký hiệu'),
        'https://example.com/sign.mp4',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Từ khóa'),
        'chào',
      );
      await tester.tap(find.text('Lưu và thêm từ khác'));
      await tester.pumpAndSettle();
      expect(bodies, hasLength(1));
      expect(bodies.single['categoryId'], '123123123123123123123123');
      // Still on the editor with an empty form, no validation noise.
      expect(find.byType(AdminEditorScreen), findsOneWidget);
      TextFormField field(String label) => tester.widget<TextFormField>(
        find.widgetWithText(TextFormField, label),
      );
      expect(field('Từ / cụm từ').controller!.text, isEmpty);
      expect(field('Định nghĩa').controller!.text, isEmpty);
      expect(field('URL video ký hiệu').controller!.text, isEmpty);
      expect(field('Từ khóa').controller!.text, isEmpty);
      expect(find.textContaining('Cần ít nhất'), findsNothing);
      await dismissTestToasts(tester);
      final word = tester.widget<EditableText>(
        find.descendant(
          of: find.widgetWithText(TextFormField, 'Từ / cụm từ'),
          matching: find.byType(EditableText),
        ),
      );
      expect(word.focusNode.hasFocus, isTrue);
      // Category stays selected, so a second entry saves without re-picking.
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Từ / cụm từ'),
        'Cảm ơn',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Định nghĩa'),
        'Dùng để cảm ơn.',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'URL video ký hiệu'),
        'https://example.com/thanks.mp4',
      );
      await tester.tap(find.text('Tạo mới'));
      await tester.pumpAndSettle();
      expect(bodies, hasLength(2));
      expect(bodies.last['word'], 'Cảm ơn');
      expect(bodies.last['categoryId'], bodies.first['categoryId']);
      expect(find.byType(AdminResourceScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('cancel after saving another entry still reloads the list', (
    tester,
  ) async {
    var listLoads = 0;
    final service = serviceFor((request) async {
      if (request.method == 'POST') return response({}, code: 201);
      if (request.url.path.endsWith('/dictionary')) listLoads++;
      return basicHandler(request);
    });
    await pumpApp(tester, screen: '/admin/dictionary', service: service);
    final before = listLoads;
    await tester.tap(find.text('Thêm mục từ'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Từ / cụm từ'),
      'Xin chào',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Định nghĩa'),
      'Dùng để chào hỏi.',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'URL video ký hiệu'),
      'https://example.com/sign.mp4',
    );
    await tester.tap(find.text('Lưu và thêm từ khác'));
    await tester.pumpAndSettle();
    await dismissTestToasts(tester);
    await tester.tap(find.text('Hủy'));
    await tester.pumpAndSettle();
    expect(find.byType(AdminResourceScreen), findsOneWidget);
    expect(listLoads, greaterThan(before));
  });

  testWidgets('field errors appear per field and publishers get no draft '
      'option for new entries', (tester) async {
    await pumpApp(tester, screen: '/admin/dictionary');
    await tester.tap(find.text('Thêm mục từ'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'URL video ký hiệu'),
      'không phải url',
    );
    await tester.pump();
    expect(find.text('Nhập URL http hoặc https hợp lệ.'), findsOneWidget);
    expect(find.text('Cần ít nhất 1 ký tự.'), findsNothing);
    await tester.ensureVisible(
      find.widgetWithText(AdminSelectField, 'Trạng thái'),
    );
    await tester.tap(find.widgetWithText(AdminSelectField, 'Trạng thái'));
    await tester.pumpAndSettle();
    final menu = find.byKey(const ValueKey('admin-choice-menu'));
    expect(
      find.descendant(of: menu, matching: find.text('Bản nháp')),
      findsNothing,
    );
    expect(
      find.descendant(of: menu, matching: find.text('Đã xuất bản')),
      findsOneWidget,
    );
  });

  test('preview only accepts plain http(s) URLs', () {
    expect(adminPreviewUrl('https://example.com/a.mp4'), isNotNull);
    expect(adminPreviewUrl(' http://example.com/a.mp4 '), isNotNull);
    expect(adminPreviewUrl('javascript:alert(1)'), isNull);
    expect(adminPreviewUrl('/sign-media/a.mp4'), isNull);
    expect(adminPreviewUrl('https://a.com/"x'), isNull);
    expect(adminPreviewUrl(''), isNull);
  });

  testWidgets('AdminPhoto falls back to a placeholder for broken sources', (
    tester,
  ) async {
    for (final source in <dynamic>[
      null,
      '',
      42,
      'http://[bad',
      'data:image/png;base64,###',
    ]) {
      await tester.pumpWidget(
        MaterialApp(home: Scaffold(body: AdminPhoto(source, width: 56))),
      );
      await tester.pump();
      expect(tester.takeException(), isNull, reason: '$source');
      expect(find.byType(AdminPhoto), findsOneWidget);
    }
  });
}
