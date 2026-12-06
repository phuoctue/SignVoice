import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/screens/admin/admin_dashboard_screen.dart';
import 'package:sign_voice/screens/admin/admin_ui.dart';
import 'package:sign_voice/screens/admin/content_reports_section.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'admin_workspace_test.dart'
    show pumpApp, serviceFor, response, basicHandler;

void main() {
  setUpAll(() async {
    // Use Android's real font metrics rather than the square Ahem test font.
    final root = Platform.environment['FLUTTER_ROOT']!;
    final bytes = File(
      '$root/bin/cache/artifacts/material_fonts/roboto-regular.ttf',
    ).readAsBytesSync();
    for (final family in ['Roboto', 'Ahem', 'FlutterTest', 'Segoe UI']) {
      await (FontLoader(
        family,
      )..addFont(Future.value(ByteData.sublistView(bytes)))).load();
    }
  });
  for (final entry in {
    'dictionary': 'Từ điển',
    'users': 'Tài khoản',
    'categories': 'Danh mục',
    'roles': 'Vai trò',
    'rewards': 'Phần thưởng',
  }.entries) {
    testWidgets('W7 admin ${entry.key} title fits 360dp at 1.3x', (
      tester,
    ) async {
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pumpApp(
        tester,
        screen: '/admin/${entry.key}',
        service: serviceFor(basicHandler),
      );
      tester.view.physicalSize = const Size(360, 800);
      await tester.pumpAndSettle();
      final title = find.descendant(
        of: find.byType(AppBar),
        matching: find.text(entry.value),
      );
      expect(title, findsOneWidget);
      expect(
        tester.renderObject<RenderParagraph>(title).didExceedMaxLines,
        isFalse,
      );
      expect(tester.takeException(), isNull);
    });
  }

  for (final scale in [1.0, 2.0]) {
    testWidgets('U1 360dp dashboard fits at text scale $scale', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pumpApp(
        tester,
        screen: 'admin',
        service: serviceFor((request) async {
          if (request.url.path.endsWith('/stats')) {
            return response({
              'users': {'total': 53},
              'content': {'total': 3428, 'published': 3400, 'pending': 28},
              'sessions': {'active': 12},
              'learning': {
                'activeLearners7Days': 32,
                'rememberedWords': 123456,
                'cameraAttempts7Days': 70,
              },
            });
          }
          return basicHandler(request);
        }),
      );
      tester.view.physicalSize = const Size(360, 800);
      await tester.pumpAndSettle();
      final cards =
          [
            'Tài khoản',
            'Phiên hoạt động',
            'Mục từ điển',
            'Đã xuất bản',
            'Chờ duyệt',
          ].map(
            (label) => find
                .ancestor(
                  of: find.text(label).first,
                  matching: find.byType(AppCard),
                )
                .first,
          );
      final heights = cards.map((card) => tester.getSize(card).height).toList();
      expect(
        heights.every((height) => (height - heights.first).abs() < 1),
        isTrue,
      );
      final scroll = find
          .descendant(
            of: find.byType(AdminDashboardScreen),
            matching: find.byType(Scrollable),
          )
          .first;
      await tester.scrollUntilVisible(
        find.text('Quản lý'),
        180,
        scrollable: scroll,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('U1 account filters, avatar, badges and actions fit 360dp', (
    tester,
  ) async {
    final service = serviceFor((request) async {
      if (request.url.path.endsWith('/users')) {
        return response({
          'users': [
            {
              '_id': 'a' * 24,
              'displayName': 'Nguyễn Thị Minh Anh',
              'email': 'minhanh@example.com',
              'role': 'ADMIN',
              'status': 'ACTIVE',
            },
          ],
          'pagination': {'page': 1, 'pages': 1, 'total': 1},
        });
      }
      return basicHandler(request);
    });
    await pumpApp(tester, screen: '/admin/users', service: service);
    tester.view.physicalSize = const Size(360, 800);
    await tester.pumpAndSettle();
    expect(find.byType(CircleAvatar), findsOneWidget);
    expect(find.text('NT'), findsOneWidget);
    expect(find.text('Quản trị viên'), findsOneWidget);
    expect(find.text('Hoạt động'), findsOneWidget);
    final search = tester.getRect(
      find.widgetWithText(TextField, 'Tìm tên hoặc email'),
    );
    expect(search.width, greaterThan(300));
    final status = tester.getRect(
      find.widgetWithText(AdminSelectField, 'Trạng thái'),
    );
    final role = tester.getRect(
      find.widgetWithText(AdminSelectField, 'Vai trò'),
    );
    expect(status.top, role.top);
    expect(status.height, greaterThanOrEqualTo(48));
    await tester.tap(find.widgetWithText(AdminSelectField, 'Trạng thái'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('admin-choice-menu')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  for (final scale in [1.0, 2.0]) {
    testWidgets('U1 report badges stay in one scrollable row at scale $scale', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: MediaQuery(
            data: MediaQueryData(
              size: const Size(360, 800),
              textScaler: TextScaler.linear(scale),
            ),
            child: Scaffold(
              body: SingleChildScrollView(
                child: ContentReportsSection(
                  service: serviceFor(basicHandler),
                  counts: const {
                    'open': 12,
                    'inReview': 3,
                    'resolved': 42,
                    'rejected': 2,
                  },
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(Badge), findsNWidgets(4));
      final chips = tester.getRect(find.widgetWithText(ChoiceChip, 'Tất cả'));
      final last = tester.getRect(find.widgetWithText(ChoiceChip, 'Bỏ qua'));
      expect(chips.top, last.top);
      expect(chips.height, greaterThanOrEqualTo(48));
      await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'Bỏ qua'));
      await tester.tap(find.widgetWithText(ChoiceChip, 'Bỏ qua'));
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Bỏ qua'))
            .selected,
        isTrue,
      );
      expect(tester.takeException(), isNull);
    });
  }
}
