import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/notifications/notification_background.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/notifications/push_notice.dart';
import 'package:sign_voice/widgets/notification_bell.dart';

import 'auth_fixtures.dart';
import 'notification_delete_test.dart' show DeleteFixture;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('dexterous.com/flutter/local_notifications');
  const timezone = MethodChannel('flutter_timezone');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  final calls = <MethodCall>[];
  var allowed = true;
  setUp(() {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    SharedPreferences.setMockInitialValues({
      'notification_owner': testUser().id,
    });
    calls.clear();
    allowed = true;
    messenger.setMockMethodCallHandler(
      timezone,
      (_) async => 'Asia/Ho_Chi_Minh',
    );
    messenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      return switch (call.method) {
        'initialize' => true,
        'areNotificationsEnabled' => allowed,
        'requestNotificationsPermission' => allowed = true,
        'canScheduleExactNotifications' => false,
        _ => null,
      };
    });
  });
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    messenger.setMockMethodCallHandler(channel, null);
    messenger.setMockMethodCallHandler(timezone, null);
  });

  test('pushes replace one high-importance system notification with the full unread count', () async {
    final plugin = FlutterLocalNotificationsPlugin();
    await showPushNotice(
      plugin,
      const PushNotice('a', 'Title', 'Body', '/rewards', unreadCount: 125),
    );
    await showPushNotice(
      plugin,
      const PushNotice('b', 'Next', 'Body', '/learn', unreadCount: 126),
    );
    final shown = calls.where((call) => call.method == 'show').toList();
    expect(shown.map((call) => call.arguments['id']).toSet(), {
      PushNotice.systemId,
    });
    final details = shown.last.arguments['platformSpecifics'] as Map;
    expect(details['tag'], PushNotice.systemTag);
    expect(details['number'], 126);
    expect(details['channelId'], PushNotice.channelId);
    expect(details['importance'], Importance.high.value);
    expect(details['priority'], Priority.high.value);
    expect(details['channelShowBadge'], true);
    expect(shown.last.arguments['payload'], '/learn');
    await showPushNotice(
      plugin,
      const PushNotice(
        'b',
        'Reminder',
        'Body',
        '/learn',
        unreadCount: 126,
        silent: true,
      ),
    );
    final sync = calls.last;
    expect(sync.arguments['platformSpecifics']['silent'], true);
    expect(sync.arguments['platformSpecifics']['onlyAlertOnce'], true);
    expect(sync.arguments['payload'], '/notifications');
    await showPushNotice(
      plugin,
      const PushNotice('b', 'Next', 'Body', '/learn', unreadCount: 0),
    );
    expect(calls.last.method, 'cancel');
    expect(calls.last.arguments, {
      'id': PushNotice.systemId,
      'tag': PushNotice.systemTag,
    });
  });

  test('inbox total drives the badge beyond one page and clears when the last notice is read', () async {
    final fixture = DeleteFixture()..unread = 125;
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    final service = NotificationService(state, onOpen: (_) {});
    addTearDown(() {
      service.dispose();
      state.dispose();
      fixture.api.dispose();
      debugDefaultTargetPlatformOverride = null;
    });
    await state.synchronize();
    await service.initialize();
    await service.loadInbox(force: true);
    await Future<void>.delayed(Duration.zero);
    expect(
      calls
          .lastWhere((call) => call.method == 'show')
          .arguments['platformSpecifics']['number'],
      125,
    );
    fixture.unread = 1;
    await service.loadInbox(force: true);
    await Future<void>.delayed(Duration.zero);
    await service.markRead(service.inbox.single);
    await Future<void>.delayed(Duration.zero);
    expect(service.unreadCount, 0);
    expect(calls.last.method, 'cancel');
    expect(calls.last.arguments['tag'], PushNotice.systemTag);
    final created =
        calls
                .singleWhere(
                  (call) => call.method == 'createNotificationChannel',
                )
                .arguments
            as Map;
    expect(created['importance'], Importance.high.value);
    expect(created['showBadge'], true);
  });

  testWidgets(
    'explains Android permission in Vietnamese before requesting it once',
    (tester) async {
      allowed = false;
      final fixture = DeleteFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      final service = NotificationService(state, onOpen: (_) {});
      await state.synchronize();
      await tester.pumpWidget(
        ChangeNotifierProvider<NotificationService>.value(
          value: service,
          child: const MaterialApp(home: Scaffold(body: NotificationBell())),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('kể cả khi đóng ứng dụng'), findsOneWidget);
      expect(
        calls.where((call) => call.method == 'requestNotificationsPermission'),
        isEmpty,
      );
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(TextButton, 'Cho phép thông báo'),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        calls.where((call) => call.method == 'requestNotificationsPermission'),
        hasLength(1),
      );
      expect(
        (await SharedPreferences.getInstance()).getBool(
          'notification_permission_explained',
        ),
        true,
      );
      await tester.pumpWidget(const SizedBox());
      service.dispose();
      state.dispose();
      fixture.api.dispose();
      debugDefaultTargetPlatformOverride = null;
    },
  );
}
