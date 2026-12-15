import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/widgets/notification_bell.dart';

import 'auth_fixtures.dart';
import 'user_data_integration_test.dart' show UserDataFixture, ok;

class InboxFixture extends UserDataFixture {
  bool due = false, read = false;
  int calls = 0;
  Completer<http.Response>? pending;
  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.url.path.endsWith('/users/notifications')) {
      calls++;
      if (pending != null) return pending!.future;
      return ok({
        'items': [
          if (due)
            {
              '_id': 'reminder',
              'kind': 'STUDY_REMINDER',
              'route': '/learn?tab=1',
              'title': 'Đến giờ học rồi!',
              'body': 'Lịch học lúc 19:30',
              'read': read,
            },
        ],
      });
    }
    if (request.url.path.endsWith('/users/notifications/reminder')) {
      read = true;
      return ok({'read': true});
    }
    return super.handle(request);
  }
}

void main() {
  testWidgets(
    'startup and light foreground refresh load badge without opening bell',
    (tester) async {
      final fixture = InboxFixture()..due = true;
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      await tester.runAsync(state.synchronize);
      final service = NotificationService(state, onOpen: (_) {})..start();
      await tester.pump();
      expect(service.unreadCount, 1);
      final initial = fixture.calls;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump(const Duration(minutes: 2));
      expect(fixture.calls, initial);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      service.refreshInbox();
      await tester.pump();
      expect(fixture.calls, initial + 1);
      fixture.due = false;
      // Force advances the snapshot without relying on the wall-clock cache TTL.
      await tester.pump(const Duration(minutes: 1));
      expect(fixture.calls, initial + 2);
      expect(service.unreadCount, 0);
      service.dispose();
      state.dispose();
      fixture.api.dispose();
    },
  );
  test(
    'a push refresh during an inbox request fetches a fresh unread snapshot',
    () async {
      final fixture = InboxFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      await state.synchronize();
      final service = NotificationService(state, onOpen: (_) {});
      final pending = Completer<http.Response>();
      fixture.pending = pending;
      final loading = service.loadInbox(force: true);
      await Future<void>.delayed(Duration.zero);
      expect(fixture.calls, 1);
      service.refreshInbox();
      fixture.pending = null;
      fixture.due = true;
      pending.complete(ok({'items': [], 'unread': 0}));
      await loading;
      await Future<void>.delayed(Duration.zero);
      expect(fixture.calls, 2);
      expect(service.unreadCount, 1);
      service.dispose();
      state.dispose();
      fixture.api.dispose();
    },
  );
  testWidgets(
    'due schedule updates the bell and opens an inbox dialog on the current page',
    (tester) async {
      final fixture = InboxFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      await state.synchronize();
      final service = NotificationService(state, onOpen: (_) {})..start();
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: service,
          child: MaterialApp(
            routes: {
              '/learn?tab=1': (_) =>
                  const Scaffold(body: Text('Learning route')),
            },
            home: const Scaffold(
              body: Column(
                children: [Text('Trang hiện tại'), NotificationBell()],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(service.unreadCount, 0);
      fixture.due = true;
      await service.loadInbox(force: true);
      await tester.pumpAndSettle();
      expect(service.unreadCount, 1);
      await tester.tap(find.byTooltip('Thông báo, 1 chưa đọc'));
      await tester.pumpAndSettle();
      expect(find.byType(NotificationInboxDialog), findsOneWidget);
      final panel = tester.getRect(find.byType(NotificationInboxDialog));
      expect(panel.width, lessThanOrEqualTo(340));
      expect(panel.left, greaterThanOrEqualTo(8));
      expect(
        panel.top,
        greaterThanOrEqualTo(
          tester.getRect(find.byType(NotificationBell)).bottom,
        ),
      );
      await tester.tap(find.byTooltip('Đánh dấu đã đọc'));
      await tester.pumpAndSettle();
      expect(service.unreadCount, 0);
      expect(find.text('Trang hiện tại'), findsOneWidget);
      await tester.tap(find.text('Đến giờ học rồi!'));
      await tester.pumpAndSettle();
      expect(find.byType(NotificationInboxDialog), findsNothing);
      expect(service.unreadCount, 0);
      expect(fixture.read, true);
      expect(find.text('Learning route'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      service.dispose();
      state.dispose();
      fixture.api.dispose();
    },
  );

  test('a late inbox response cannot cross account boundaries', () async {
    final fixture = InboxFixture();
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    await state.synchronize();
    fixture.pending = Completer<http.Response>();
    final service = NotificationService(state, onOpen: (_) {})..start();
    final loading = service.loadInbox(force: true);
    state.unbindAccount();
    fixture.pending!.complete(
      ok({
        'items': [
          {'_id': 'private', 'read': false},
        ],
      }),
    );
    await loading;
    await Future<void>.delayed(Duration.zero);
    expect(service.inbox, isEmpty);
    expect(service.unreadCount, 0);
    service.dispose();
    state.dispose();
    fixture.api.dispose();
  });
}
