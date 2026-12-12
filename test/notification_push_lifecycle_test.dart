import 'dart:async';

// ignore: depend_on_referenced_packages
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/notifications/push_notice.dart';

import 'auth_fixtures.dart';
import 'notification_delete_test.dart' show DeleteFixture;
import 'user_data_integration_test.dart' show ok;

class _Fixture extends DeleteFixture {
  bool failLoad = false;
  Completer<http.Response>? pending;
  int loads = 0;
  final registrations = <String>[];
  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.url.path.endsWith('/notification-devices')) {
      registrations.add(request.body);
      return ok({'registered': true});
    }
    if (request.method == 'GET' &&
        request.url.path.endsWith('/users/notifications')) {
      loads++;
      if (pending != null) return pending!.future;
      if (failLoad) return http.Response('{}', 503);
    }
    return super.handle(request);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const local = MethodChannel('dexterous.com/flutter/local_notifications');
  const fcm = MethodChannel('plugins.flutter.io/firebase_messaging');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  final calls = <MethodCall>[];
  Completer<void>? deletingToken;
  bool offline = false;
  var tokenVersion = 0;
  setUp(() {
    setupFirebaseCoreMocks();
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    SharedPreferences.setMockInitialValues({
      'notification_owner': testUser().id,
    });
    calls.clear();
    deletingToken = null;
    offline = false;
    tokenVersion = 0;
    messenger.setMockMethodCallHandler(
      const MethodChannel('flutter_timezone'),
      (_) async => 'Asia/Ho_Chi_Minh',
    );
    messenger.setMockMethodCallHandler(local, (call) async {
      calls.add(call);
      return switch (call.method) {
        'initialize' || 'areNotificationsEnabled' => true,
        'canScheduleExactNotifications' => false,
        'pendingNotificationRequests' => <Map<String, dynamic>>[],
        _ => null,
      };
    });
    messenger.setMockMethodCallHandler(fcm, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'Messaging#getToken':
          return {'token': 'isolated-device-token-$tokenVersion'};
        case 'Messaging#deleteToken':
          if (offline) throw PlatformException(code: 'offline');
          await deletingToken?.future;
          tokenVersion++;
          return null;
        case 'Messaging#setAutoInitEnabled':
          return {'isAutoInitEnabled': call.arguments['enabled']};
        default:
          return null;
      }
    });
  });
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    for (final channel in [
      local,
      fcm,
      const MethodChannel('flutter_timezone'),
    ]) {
      messenger.setMockMethodCallHandler(channel, null);
    }
  });
  Future<void> drain() =>
      Future<void>.delayed(const Duration(milliseconds: 50));
  Future<(NotificationService, AppState, _Fixture)> host({
    void Function(String)? onOpen,
  }) async {
    final fixture = _Fixture();
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    await state.synchronize();
    final service = NotificationService(state, onOpen: onOpen ?? (_) {})
      ..start();
    addTearDown(() {
      service.dispose();
      state.dispose();
      fixture.api.dispose();
    });
    await service.retry(waitForPush: true);
    expect(service.pushReady, true);
    return (service, state, fixture);
  }

  Future<void> native(
    MethodChannel channel,
    String method,
    Map<String, dynamic> arguments,
  ) async {
    final done = Completer<void>();
    // ignore: deprecated_member_use
    messenger.handlePlatformMessage(
      channel.name,
      const StandardMethodCodec().encodeMethodCall(
        MethodCall(method, arguments),
      ),
      (_) => done.complete(),
    );
    await done.future;
    await drain();
  }

  Future<void> push(
    String route, {
    int count = 2,
  }) => native(fcm, 'Messaging#onMessage', {
    'data': {
      'userId': testUser().id,
      'notificationId': 'b' * 24,
      'title': 'New reward',
      'body': 'Keep this content',
      'route': route,
      'unreadCount': '$count',
      'expiresAt':
          '${DateTime.now().add(const Duration(days: 1)).millisecondsSinceEpoch}',
    },
  });
  List<MethodCall> badgeCalls() => calls
      .where(
        (call) =>
            call.method == 'show' ||
            (call.method == 'cancel' &&
                call.arguments['tag'] == PushNotice.systemTag),
      )
      .toList();

  test('foreground listener, successful GET and native tap retain the push content and route', () async {
    final opened = <String>[];
    final (service, _, fixture) = await host(onOpen: opened.add);
    fixture.unread = 3;
    calls.clear();
    await push('/rewards');
    expect(service.unreadCount, 3);
    final shown = badgeCalls().last.arguments as Map;
    expect(shown['payload'], '/rewards');
    expect(shown['title'], 'New reward');
    expect(shown['platformSpecifics']['number'], 3);
    await native(local, 'didReceiveNotificationResponse', {
      'notificationId': PushNotice.systemId,
      'notificationResponseType': 0,
      'payload': shown['payload'],
    });
    expect(opened, ['/rewards']);
  });

  test(
    'failed GET preserves the push count over a cached zero snapshot',
    () async {
      final (service, _, fixture) = await host();
      fixture.unread = 0;
      await service.loadInbox(force: true);
      await drain();
      fixture.failLoad = true;
      calls.clear();
      await push('/learn', count: 1);
      expect(service.inboxError, isNotNull);
      expect(service.unreadCount, 1);
      expect(badgeCalls(), hasLength(1));
      expect(badgeCalls().single.arguments['platformSpecifics']['number'], 1);
      fixture.failLoad = false;
      await service.loadInbox(force: true);
      await drain();
      expect(badgeCalls().last.method, 'cancel');
    },
  );

  test('a GET started before the push cannot overwrite its count', () async {
    final (service, _, fixture) = await host();
    fixture.pending = Completer<http.Response>();
    final loading = service.loadInbox(force: true);
    await drain();
    final loads = fixture.loads;
    await push('/rewards', count: 4);
    expect(service.unreadCount, 4);
    final pending = fixture.pending!;
    fixture.pending = null;
    fixture.failLoad = true;
    pending.complete(ok({'items': [], 'unread': 0}));
    await loading;
    await drain();
    expect(fixture.loads, loads + 1);
    expect(service.unreadCount, 4);
    expect(badgeCalls().last.arguments['platformSpecifics']['number'], 4);
  });

  for (final undo in [true, false]) {
    test(
      'push during delete retains count and reloads after ${undo ? 'undo' : 'commit'}',
      () async {
        final (service, _, fixture) = await host();
        final deletion = service.deleteNotification(service.inbox.single);
        await drain();
        final loads = fixture.loads;
        calls.clear();
        await push('/rewards', count: 2);
        expect(service.unreadCount, 2);
        expect(fixture.loads, loads);
        expect(badgeCalls().last.arguments['platformSpecifics']['number'], 2);
        if (undo) deletion.undo();
        await deletion.done;
        await drain();
        expect(fixture.loads, loads + 1);
        expect(service.unreadCount, undo ? 1 : 0);
      },
    );
  }

  for (final fails in [false, true]) {
    test(
      'logout with ready=false retires the FCM token ${fails ? 'offline and retries' : 'online'}',
      () async {
        final (service, state, _) = await host();
        offline = fails;
        calls.clear();
        state.unbindAccount();
        expect(state.ready, false);
        await service.retry(waitForPush: true);
        expect(
          calls.where((call) => call.method == 'Messaging#deleteToken'),
          isNotEmpty,
        );
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString('notification_owner'), isNull);
        expect(prefs.getBool('notification_token_retired') == true, fails);
        if (fails) {
          offline = false;
          await service.retry(waitForPush: true);
          expect(prefs.getBool('notification_token_retired'), isNull);
        }
      },
    );
  }

  test(
    'late A token deletion completes before B can register a new token',
    () async {
      final (service, state, fixture) = await host();
      fixture.registrations.clear();
      deletingToken = Completer<void>();
      state.unbindAccount();
      await drain();
      expect(
        calls.where((call) => call.method == 'Messaging#deleteToken'),
        isNotEmpty,
      );
      state.bindAccount('c' * 24, asGuest: false);
      await state.synchronize();
      // Exceed the old deletion timeout: timing out does not cancel native work.
      await Future<void>.delayed(const Duration(seconds: 11));
      expect(fixture.registrations, isEmpty);
      deletingToken!.complete();
      await service.retry(waitForPush: true);
      expect(fixture.registrations, isNotEmpty);
      expect(
        fixture.registrations.every(
          (body) => body.contains('isolated-device-token-1'),
        ),
        true,
      );
      final registration = calls.lastIndexWhere(
        (call) => call.method == 'Messaging#getToken',
      );
      expect(
        calls
            .skip(registration + 1)
            .where((call) => call.method == 'Messaging#deleteToken'),
        isEmpty,
      );
    },
  );
}
