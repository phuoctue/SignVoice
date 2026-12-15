import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/widgets/notification_bell.dart';
import 'package:sign_voice/features/notifications/notification_screens.dart';

import 'auth_fixtures.dart';
import 'user_data_integration_test.dart' show UserDataFixture, ok;

class DeleteFixture extends UserDataFixture {
  bool deleted = false, failDelete = false, read = false;
  int writes = 0, unread = 1, total = 1;
  final paths = <String>[];
  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.url.path.contains('/users/notifications')) {
      if (request.method == 'PATCH') {
        if (!read) unread--;
        read = true;
        return ok({
          '_id': 'notice',
          'title': 'Nhắc ôn tập',
          'body': 'Một từ cần ôn',
          'kind': 'REVIEW',
          'read': true,
        });
      }
      if (request.method == 'DELETE') {
        writes++;
        paths.add(request.url.path);
        if (failDelete) return http.Response('{}', 503);
        deleted = true;
        return ok({'deleted': 1});
      }
      return ok({
        'total': deleted ? 0 : total,
        'unread': deleted ? 0 : unread,
        'items': [
          if (!deleted)
            {
              '_id': 'notice',
              'title': 'Nhắc ôn tập',
              'body': 'Một từ cần ôn',
              'kind': 'REVIEW',
              'read': read,
            },
        ],
      });
    }
    return super.handle(request);
  }
}

Future<void> screenshot(WidgetTester tester, String name) async {
  if (!const bool.fromEnvironment('NOTI1_SCREENSHOTS')) return;
  await expectLater(
    find.byKey(const ValueKey('noti1-capture')),
    matchesGoldenFile(
      Uri.file('E:/WorkSpace/SignVoice/Image/NOTI1-android-$name.png'),
    ),
  );
}

void main() {
  setUpAll(() async {
    if (!const bool.fromEnvironment('NOTI1_SCREENSHOTS')) return;
    const fonts = 'E:/WorkSpace/flutter/bin/cache/artifacts/material_fonts';
    final text = FontLoader('Roboto');
    final fallback = FontLoader('Ahem');
    for (final name in [
      'roboto-regular.ttf',
      'roboto-medium.ttf',
      'roboto-bold.ttf',
    ]) {
      final bytes = File('$fonts/$name')
          .readAsBytes()
          .then(ByteData.sublistView);
      text.addFont(bytes);
      fallback.addFont(bytes);
    }
    await text.load();
    await fallback.load();
    await (FontLoader('MaterialIcons')..addFont(
          File('$fonts/materialicons-regular.otf')
              .readAsBytes()
              .then(ByteData.sublistView),
        ))
        .load();
  });
  Future<(DeleteFixture, NotificationService)> host(
    WidgetTester tester, {
    bool page = false,
    bool accessibleNavigation = false,
  }) async {
    tester.view.physicalSize = const Size(375, 812);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final fixture = DeleteFixture();
    final AuthProvider auth = await authenticatedProvider();
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    await state.synchronize();
    final inbox = NotificationService(state, onOpen: (_) {});
    await inbox.loadInbox(force: true);
    addTearDown(() {
      inbox.dispose();
      state.dispose();
      fixture.api.dispose();
      auth.dispose();
    });
    await tester.pumpWidget(
      RepaintBoundary(
        key: const ValueKey('noti1-capture'),
        child: MultiProvider(
          providers: [
            ChangeNotifierProvider.value(value: inbox),
            ChangeNotifierProvider.value(value: auth),
          ],
          child: AppScope(
            state: state,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(accessibleNavigation: accessibleNavigation),
                child: child!,
              ),
              home: page
                  ? const NotificationsScreen()
                  : const Scaffold(
                      body: Align(
                        alignment: Alignment.topRight,
                        child: NotificationBell(),
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    if (!page) {
      await tester.tap(find.byType(NotificationBell));
      await tester.pumpAndSettle();
    }
    await screenshot(tester, page ? 'page' : 'popover');
    return (fixture, inbox);
  }

  testWidgets(
    'single delete updates badge immediately and undo prevents server deletion',
    (tester) async {
      final (fixture, inbox) = await host(tester);
      await tester.tap(find.byTooltip('Xóa thông báo'));
      await tester.pump();
      expect(inbox.unreadCount, 0);
      expect(find.text('Nhắc ôn tập'), findsNothing);
      await tester.pumpAndSettle();
      expect(find.byType(NotificationInboxDialog), findsNothing);
      await tester.tap(find.text('Hoàn tác'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 6));
      expect(inbox.unreadCount, 1);
      expect(fixture.writes, 0);
    },
  );
  testWidgets('failed hard delete restores the item with error feedback', (
    tester,
  ) async {
    final (fixture, inbox) = await host(tester);
    fixture.failDelete = true;
    await tester.tap(find.byTooltip('Xóa thông báo'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(inbox.unreadCount, 1);
    await tester.tap(find.byType(NotificationBell));
    await tester.pumpAndSettle();
    expect(find.text('Nhắc ôn tập'), findsOneWidget);
    expect(find.text('Chưa xóa được thông báo. Hãy thử lại.'), findsOneWidget);
  });
  testWidgets('server badge totals beyond the visible preview survive undo', (
    tester,
  ) async {
    final (fixture, inbox) = await host(tester);
    fixture.unread = 55;
    fixture.total = 55;
    await inbox.loadInbox(force: true);
    final deletion = inbox.deleteNotification(inbox.inbox.first);
    expect(inbox.unreadCount, 54);
    deletion.undo();
    await deletion.done;
    expect(inbox.unreadCount, 55);
    expect(inbox.inboxTotal, 55);
    expect(fixture.writes, 0);
  });
  testWidgets('undo keeps a read completed during the undo window', (
    tester,
  ) async {
    final (_, inbox) = await host(tester);
    final item = inbox.inbox.first;
    final deletion = inbox.deleteNotification(item);
    expect(await inbox.markRead(item), true);
    deletion.undo();
    await deletion.done;
    expect(inbox.inbox.first['read'], true);
    expect(inbox.unreadCount, 0);
  });
  testWidgets('account change cancels a queued hard delete', (tester) async {
    final (fixture, inbox) = await host(tester);
    final deletion = inbox.deleteNotification(inbox.inbox.first);
    inbox.state.unbindAccount();
    await deletion.done;
    await tester.pump(const Duration(seconds: 6));
    expect(fixture.writes, 0);
  });
  testWidgets('the single-delete deadline calls the matching resource', (
    tester,
  ) async {
    final (fixture, inbox) = await host(tester);
    await tester.tap(find.byTooltip('Xóa thông báo'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(fixture.paths, ['/api/v1/users/notifications/notice']);
    expect(inbox.unreadCount, 0);
    await tester.tap(find.byType(NotificationBell));
    await tester.pumpAndSettle();
    expect(find.text('Chưa có thông báo'), findsOneWidget);
  });
  testWidgets('TalkBack does not retain an expired undo action', (
    tester,
  ) async {
    final (fixture, _) = await host(tester, accessibleNavigation: true);
    await tester.tap(find.byTooltip('Xóa thông báo'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(fixture.deleted, true);
    expect(find.text('Hoàn tác'), findsNothing);
  });
  for (final page in [false, true]) {
    testWidgets(
      'clear all confirms, cancels and reaches empty state on ${page ? 'page' : 'popover'}',
      (tester) async {
        final (fixture, inbox) = await host(tester, page: page);
        final clearTrigger = page
            ? find.text('Xóa tất cả')
            : find.byTooltip('Xóa tất cả');
        await tester.ensureVisible(clearTrigger);
        await tester.tap(clearTrigger);
        await tester.pumpAndSettle();
        expect(
          find.text('Xóa toàn bộ 1 thông báo? Không thể hoàn tác.'),
          findsOneWidget,
        );
        await screenshot(tester, page ? 'page-confirm' : 'popover-confirm');
        await tester.tap(find.text('Hủy'));
        await tester.pumpAndSettle();
        expect(fixture.writes, 0);
        await tester.tap(clearTrigger);
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(TextButton, 'Xóa tất cả').last);
        await tester.pumpAndSettle();
        expect(fixture.deleted, true);
        expect(inbox.unreadCount, 0);
        expect(find.text('Chưa có thông báo'), findsOneWidget);
      },
    );
  }
}
